// ÁGUA NO MAPA DA CIDADE — onde a enchente ficou. A nota da cidade declara no FM
// `Alagamento` cada área com o nível e a forma, em "lat long" do bloco
// ```leaflet```:
//   Contorno: [..]        um polígono ("/" separa um pedaço do outro)
//   Curso: [..] + Largura um arroio, do começo ao fim
//   Cor_de: "[[Marcador]]" tudo o que a imagem pinta com a cor sob o marcador
//                         (o lago, que no mapa é uma cor só)
// Os pontos são os cantos: a curva sai arredondada. Nível "Seco" abre uma ilha
// dentro do que foi declarado antes. Nada de lugar fixo no código.

export type NivelDaAgua = 'rio' | 'submerso' | 'pantano' | 'alagavel' | 'seco'
export interface Ponto {
  lat: number
  long: number
}

export interface AreaDeAgua {
  nome: string
  nivel: NivelDaAgua
  /** Rótulo do nível como a nota escreveu (legenda). */
  rotulo: string
  contornos: Ponto[][]
  curso: Ponto[]
  /** Largura do curso, em unidades do mapa. */
  largura: number
  corDe: string | null
}

type RGBA = readonly [number, number, number, number]
/** Fundo e traço (onda ou listra) de cada nível, [r, g, b, 0..1]. */
export const CORES_DA_AGUA: Record<Exclude<NivelDaAgua, 'seco'>, { fundo: RGBA; traco: RGBA | null }> = {
  rio: { fundo: [120, 178, 214, 0.85], traco: null },
  submerso: { fundo: [30, 98, 164, 0.8], traco: [205, 230, 247, 0.75] },
  pantano: { fundo: [70, 128, 74, 0.62], traco: [206, 226, 120, 0.75] },
  alagavel: { fundo: [36, 104, 168, 0.12], traco: [30, 98, 164, 0.5] },
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function nivelDe(rotulo: string): NivelDaAgua {
  const n = rotulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  for (const [inicio, nivel] of [['alagavel', 'alagavel'], ['pantano', 'pantano'], ['seco', 'seco'], ['submerso', 'submerso']] as const) {
    if (n.startsWith(inicio)) return nivel
  }
  return 'rio'
}

function pontos(v: unknown): Ponto[][] {
  const out: Ponto[][] = [[]]
  for (const p of Array.isArray(v) ? v : []) {
    if (p === '/') {
      out.push([])
      continue
    }
    const [lat, long] = String(p).trim().split(/\s+/).map(Number)
    if (Number.isFinite(lat) && Number.isFinite(long)) out.at(-1)!.push({ lat: lat!, long: long! })
  }
  return out
}

export function areasDeAgua(fm: Record<string, unknown> | undefined): AreaDeAgua[] {
  const raw = fm?.['Alagamento']
  if (!Array.isArray(raw)) return []
  const out: AreaDeAgua[] = []
  for (const a of raw as Record<string, unknown>[]) {
    const area: AreaDeAgua = {
      nome: texto(a?.['Área']),
      rotulo: texto(a?.['Nível']),
      nivel: nivelDe(texto(a?.['Nível'])),
      contornos: pontos(a?.['Contorno']).filter((c) => c.length > 2),
      curso: pontos(a?.['Curso'])[0]!,
      largura: Number(a?.['Largura']) || 2,
      corDe: texto(a?.['Cor_de']).replace(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/, '$1') || null,
    }
    if (area.nome && area.rotulo && (area.contornos.length || area.curso.length > 1 || area.corDe)) out.push(area)
  }
  return out
}

/** Arredonda os cantos (Chaikin). A linha aberta mantém as duas pontas. */
export function suavizar(p: readonly Ponto[], fechada: boolean, vezes = 2): Ponto[] {
  let atual = [...p]
  for (let v = 0; v < vezes && atual.length > 2; v++) {
    const novo: Ponto[] = fechada ? [] : [atual[0]!]
    const n = fechada ? atual.length : atual.length - 1
    for (let i = 0; i < n; i++) {
      const a = atual[i]!
      const b = atual[(i + 1) % atual.length]!
      novo.push({ lat: a.lat * 0.75 + b.lat * 0.25, long: a.long * 0.75 + b.long * 0.25 })
      novo.push({ lat: a.lat * 0.25 + b.lat * 0.75, long: a.long * 0.25 + b.long * 0.75 })
    }
    if (!fechada) novo.push(atual.at(-1)!)
    atual = novo
  }
  return atual
}

function dentro(p: Ponto, pts: readonly Ponto[]): boolean {
  let d = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!
    const b = pts[j]!
    if (a.lat > p.lat !== b.lat > p.lat && p.long < ((b.long - a.long) * (p.lat - a.lat)) / (b.lat - a.lat) + a.long) d = !d
  }
  return d
}

function distancia(p: Ponto, a: Ponto, b: Ponto): number {
  const dx = b.long - a.long
  const dy = b.lat - a.lat
  const t = Math.max(0, Math.min(1, ((p.long - a.long) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.long - a.long - t * dx, p.lat - a.lat - t * dy)
}

const ORDEM: readonly NivelDaAgua[] = ['alagavel', 'pantano', 'submerso', 'seco', 'rio']
/** Áreas na ordem em que se pintam: a de cima vence. */
export function emOrdem(areas: readonly AreaDeAgua[]): AreaDeAgua[] {
  return [...areas].sort((a, b) => ORDEM.indexOf(a.nivel) - ORDEM.indexOf(b.nivel))
}

/** O nível num ponto do mapa (sem as áreas por cor, que dependem da imagem). */
export function nivelNoPonto(areas: readonly AreaDeAgua[], p: Ponto): NivelDaAgua {
  let nivel: NivelDaAgua = 'seco'
  for (const a of emOrdem(areas)) {
    const curso = suavizar(a.curso, false)
    if (
      a.contornos.some((c) => dentro(p, suavizar(c, true))) ||
      curso.some((q, i) => i > 0 && distancia(p, curso[i - 1]!, q) <= a.largura / 2)
    )
      nivel = a.nivel
  }
  return nivel
}
