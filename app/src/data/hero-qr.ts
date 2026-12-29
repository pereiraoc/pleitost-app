// HERÓI EM QR CODE — a mesma BUILD em outro personagem.
//
// Diferente do arquivo (hero-transfer.ts, cópia sem perda da entidade), o QR
// leva só as ESCOLHAS da ficha. O que o personagem viveu fica com ele:
// vida/EM gastas, condições e usos (Interativa), grupos, marcas,
// reconhecimentos e legados, anotações, pessoas e o espólio avulso. Quem
// importa ganha um herói NOVO, com id próprio, sem vínculo com o original.
//
// Uma ficha passa de 2 KB comprimida: num QR só, os pontos ficam pequenos
// demais pra câmera de um celular. Por isso o texto é dividido em PARTES que a
// tela alterna; quem lê junta em qualquer ordem. As partes usam só o alfabeto
// alfanumérico do QR (base45), que os leitores devolvem intacto — bytes crus
// voltam corrompidos em leitores que supõem UTF-8.
import { createLocalEntity, emptyHeroFrontmatter } from './local-entities'
import { nomeSemColisao } from './local-vault-dupes'
import type { WorldId } from './world'

export interface HeroiDoQr {
  nome: string
  mundo: WorldId
  frontmatter: Record<string, unknown>
}

const PREFIXO = 'PLEITOST1'
const POR_PARTE = 520
const MAX_PARTES = 99
const MAX_BYTES = 1_000_000

/** Seções que são história do personagem, não escolha da ficha. `Wizard` é o
 *  passo da criação guiada (e aponta o companheiro do original). */
const SECOES_VIVIDAS = [
  'Interativa',
  'aliases',
  'dg-publish',
  'grupo',
  'Pessoas',
  'PessoasRemovidas',
  'Wizard',
  'Experiencia',
  'Sessao',
]

function semCampo(secao: unknown, campo: string): unknown {
  if (!secao || typeof secao !== 'object' || Array.isArray(secao)) return secao
  const out = { ...(secao as Record<string, unknown>) }
  delete out[campo]
  return out
}

/** Só as escolhas da ficha, sobre um herói em branco: o que foi vivido volta
 *  ao estado de ficha nova (vida cheia, sem marcas nem grupo). */
export function escolhasDaFicha(fm: Record<string, unknown>): Record<string, unknown> {
  const branco = emptyHeroFrontmatter()
  const out: Record<string, unknown> = { ...branco, ...structuredClone(fm) }
  for (const secao of SECOES_VIVIDAS) {
    if (secao in branco) out[secao] = branco[secao]
    else delete out[secao]
  }
  for (const campo of ['Anotacoes', 'Objetivos', 'ObjetivosRemovidos']) out['Biografia'] = semCampo(out['Biografia'], campo)
  out['Inventario'] = semCampo(out['Inventario'], 'Tesouros_Especiais')
  // retrato embutido não cabe em QR; o nome do arquivo da base cabe
  if (typeof out['Imagem'] === 'string' && out['Imagem'].length > 120) out['Imagem'] = ''
  return out
}

/* ===================== texto do QR ===================== */

const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'

export function base45(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 2) {
    const par = i + 1 < bytes.length
    let v = par ? bytes[i]! * 256 + bytes[i + 1]! : bytes[i]!
    for (let k = 0; k < (par ? 3 : 2); k++) {
      out += B45[v % 45]
      v = Math.floor(v / 45)
    }
  }
  return out
}

export function deBase45(texto: string): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < texto.length; i += 3) {
    const d = [...texto.slice(i, i + 3)].map((c) => B45.indexOf(c))
    if (d.length < 2 || d.includes(-1)) throw new Error('QR code ilegível. Tente ler de novo.')
    const v = d[0]! + d[1]! * 45 + (d[2] ?? 0) * 2025
    if (v > (d.length === 3 ? 0xffff : 0xff)) throw new Error('QR code ilegível. Tente ler de novo.')
    if (d.length === 3) out.push(v >> 8)
    out.push(v & 255)
  }
  return Uint8Array.from(out)
}

/** Digital do conteúdo (FNV-1a): separa as partes de dois heróis lidos em
 *  seguida e confere a junção. */
function digital(texto: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).toUpperCase().padStart(8, '0')
}

async function passar(
  bytes: Uint8Array,
  via: ReadableWritablePair<Uint8Array, BufferSource>,
  teto = Infinity,
): Promise<Uint8Array> {
  const escrita = via.writable.getWriter()
  // o erro de um conteúdo corrompido chega pela leitura; aqui só não vaza
  void escrita.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {})
  void escrita.close().catch(() => {})
  const leitor = via.readable.getReader()
  const pedacos: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await leitor.read()
    if (done) break
    total += value.length
    if (total > teto) {
      void leitor.cancel().catch(() => {})
      throw new Error('grande demais')
    }
    pedacos.push(value)
  }
  const out = new Uint8Array(total)
  let em = 0
  for (const p of pedacos) {
    out.set(p, em)
    em += p.length
  }
  return out
}

/** As partes a mostrar, cada uma o texto de um QR. */
export async function partesDoHeroi(heroi: HeroiDoQr): Promise<string[]> {
  const json = JSON.stringify([heroi.nome, heroi.mundo, escolhasDaFicha(heroi.frontmatter)])
  const texto = base45(await passar(new TextEncoder().encode(json), new CompressionStream('deflate-raw')))
  const total = Math.ceil(texto.length / POR_PARTE)
  if (total > MAX_PARTES) throw new Error('Esta ficha é grande demais para QR code. Use Exportar herói.')
  const marca = digital(texto)
  return Array.from(
    { length: total },
    (_, i) => `${PREFIXO}:${marca}:${i + 1}:${total}:${texto.slice(i * POR_PARTE, (i + 1) * POR_PARTE)}`,
  )
}

const PARTE = new RegExp(`^${PREFIXO}:([0-9A-F]{8}):(\\d{1,2}):(\\d{1,2}):([0-9A-Z $%*+\\-./:]+)$`)

export interface Leitura {
  marca: string
  total: number
  partes: Map<number, string>
}

/** Soma a parte lida; `null` = o QR não é de um herói do Pleitost. Parte de
 *  OUTRO herói recomeça a leitura com ele. */
export function somarParte(antes: Leitura | null, lido: string): Leitura | null {
  const m = PARTE.exec(lido)
  if (!m) return null
  const [marca, n, total, dados] = [m[1]!, Number(m[2]), Number(m[3]), m[4]!]
  if (n < 1 || n > total) return null
  const mesma = antes && antes.marca === marca && antes.total === total
  if (mesma && antes.partes.has(n)) return antes
  return { marca, total, partes: new Map(mesma ? antes.partes : []).set(n, dados) }
}

export async function heroiDaLeitura(l: Leitura): Promise<HeroiDoQr> {
  const texto = Array.from({ length: l.total }, (_, i) => l.partes.get(i + 1) ?? '').join('')
  if (l.partes.size !== l.total || digital(texto) !== l.marca) {
    throw new Error('A leitura do QR code falhou. Tente de novo.')
  }
  let doc: unknown
  try {
    const bytes = await passar(deBase45(texto), new DecompressionStream('deflate-raw'), MAX_BYTES)
    doc = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('A leitura do QR code falhou. Tente de novo.')
  }
  const [nome, mundo, fm] = Array.isArray(doc) ? (doc as unknown[]) : []
  if (typeof nome !== 'string' || !nome.trim() || typeof mundo !== 'string' || !fm || typeof fm !== 'object' || Array.isArray(fm)) {
    throw new Error('Este QR code não traz um herói completo.')
  }
  return { nome: nome.trim().slice(0, 120), mundo: mundo as WorldId, frontmatter: escolhasDaFicha(fm as Record<string, unknown>) }
}

/** Cria o herói NOVO e devolve o id. Nome já usado ganha "(cópia)". */
export function criarHeroiDoQr(h: HeroiDoQr, nomesEmUso: Iterable<string>): string {
  return createLocalEntity('Heroi', nomeSemColisao(h.nome, nomesEmUso), h.frontmatter)
}
