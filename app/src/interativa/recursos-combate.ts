// RECURSOS DE COMBATE declarados nas notas (dados de comando do Comandante…).
// Vocabulário INLINE do corpo da nota (bloco `%%`, mesmo estilo de
// `usos_nome::`/`usos_freq::`/`recupera::`), lido das habilidades e técnicas
// do herói — o app não conhece nenhuma classe:
//
//   recurso_combate:: <Chave>        a nota contribui pro recurso <Chave>.
//                                     Valor corrente em
//                                     `Interativa.Recursos_Restantes.<Chave>`;
//                                     efeitos condicionam com o guard que já
//                                     existe: `quando: [{ recurso: "<CHAVE>>=1" }]`
//                                     (nome case/acento-insensitive, como EM).
//   recurso_combate_nome:: "<Nome>"  DECLARA o recurso (rótulo exibido). Sem
//                                     nota declarante não há recurso nem monitor.
//   recurso_combate_limite:: N       no FIM DO TURNO descarta até ficar com N
//                                     (vale o MAIOR entre as notas — Estrategista
//                                     mantém 4 onde Comandos de Batalha diz 2).
//   recurso_combate_iniciativa:: N   recebe N ao ROLAR INICIATIVA (soma das notas).
//
// TAMANHO DO DADO (mostrado no monitor; o contador só guarda QUANTOS dados):
//   recurso_combate_dado:: d6            tamanho base (vale o MAIOR entre as notas).
//   recurso_combate_dado_decisivo:: d8   tamanho quando o teste que o concede é
//                                         sucesso decisivo (base; MAIOR entre as notas).
//   recurso_combate_dado_passo:: N       a nota move o tamanho N passos na escada
//                                         d4-d6-d8-d10-d12 (negativo reduz — Treinamento
//                                         de Comandante: -1 → d4, decisivo d6). Vale
//                                         pro normal e pro decisivo. As notas SOMAM,
//                                         exceto as do MESMO GRUPO (abaixo): aí vale a
//                                         de maior passo (Supremo +2 já inclui o +1 do
//                                         Superior).
//   recurso_combate_dado_passo_grupo:: X notas com o mesmo X não acumulam ("maior vence").
//
// O QUE CADA AÇÃO/HABILIDADE/TÉCNICA FAZ COM O CONTADOR (declarado na nota da
// própria ação — Acoes.Lista, Habilidades.Lista ou Tecnicas.Lista do herói; vem
// junto com `recurso_combate:: <Chave>` pra dizer de qual recurso fala):
//   recurso_combate_concede:: N          CONCEDE N dados quando acontece a condição.
//   recurso_combate_concede_quando:: "texto curto"   a condição (hover do botão).
//   recurso_combate_consome:: N          CONSOME N dados — e EXIGE ao menos N
//                                         (botão desabilitado com menos). "Ataque
//                                         Combinado: precisa de ao menos 1 dado" =
//                                         consome 1 (o Abater embutido gasta 1).
//   recurso_combate_consome_quando:: "texto curto"
//   Quando o ganho depende da rolagem (sucesso decisivo) o que muda é o TAMANHO
//   do dado — já declarado em `_dado`/`_dado_decisivo` e mostrado no hover —,
//   não a quantidade; por isso há um botão só, sem adivinhar o resultado.
//   Regra que depende do contexto da mesa (limite de 1 vez por turno, "no último
//   turno", "dado adicional") fica em prosa/`_quando`: o app não rastreia turno.
//
// "Recurso de combate" = só existe durante o combate: o INICIAR da sessão leva
// ao valor de iniciativa; fim do combate, descansar e dormir zeram (Comandos de
// Batalha: "Você perde todos seus dados de comando no fim de um combate"). Sem
// nada gravado vale 0. No meio é manual. Cada dado pode estar AUMENTADO (o
// tamanho decisivo), marcado um a um. Funções puras — a UI aplica os writes via
// model.setVolatile.
import type { VaultDoc } from '../data/types'
import { docField, fmPath, listaEntries, num, str } from '../components/ficha/hero-model'
import type { EffectDescriptor } from './descriptor'
import { parseRecursoGuard, compararRecurso, wikilinkLabel } from './guard-evaluator'

export interface FonteRecursoCombate {
  /** Id (path) da nota que contribui. */
  nota: string
  declara: boolean
  limite?: number
  iniciativa?: number
  /** Tamanho base / decisivo (faces) e passos que ESTA nota declara. */
  dado?: number
  decisivo?: number
  passo?: number
  grupo?: string
}

/** Tamanho do dado do herói: base + passos das notas (ver cabeçalho). */
export interface DadoRecurso {
  faces: number
  /** Tamanho em sucesso decisivo; null = nenhuma nota declara. */
  decisivo: number | null
  /** Passos líquidos aplicados (soma entre grupos, maior dentro do grupo). */
  passo: number
  /** Origem, nota a nota (hover do monitor). `ativo` false = superada no grupo. */
  fontes: Array<{ nota: string; texto: string; ativo: boolean }>
}

const ESCADA_DADO = [4, 6, 8, 10, 12] as const

/** Move `faces` n passos na escada d4–d12 (trava nas pontas). */
export function aplicarPassosDado(faces: number, n: number): number {
  const i = ESCADA_DADO.indexOf(faces as (typeof ESCADA_DADO)[number])
  if (i < 0) return faces
  return ESCADA_DADO[Math.max(0, Math.min(ESCADA_DADO.length - 1, i + n))]!
}

function facesDe(v: unknown): number | undefined {
  const m = /d?\s*(\d+)/i.exec(texto(v))
  return m ? Number(m[1]) : undefined
}

export interface RecursoCombateDef {
  /** Chave como a nota escreve — segmento do path no FM. */
  chave: string
  /** Chave normalizada — o nome no guard `recurso:`. */
  guarda: string
  nome: string
  /** Id da nota que declara o recurso (recurso_combate_nome). */
  notaDeclarante: string
  /** Limite do fim do turno; null = a nota não limita. */
  limite: number | null
  /** Quanto recebe ao rolar iniciativa. */
  iniciativa: number
  /** Tamanho do dado; null = nenhuma nota declara `recurso_combate_dado`. */
  dado: DadoRecurso | null
  fontes: FonteRecursoCombate[]
}

/** Normaliza o nome do recurso como o guard `recurso:` (guard-evaluator). */
export function normalizarRecurso(nome: string): string {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

const CHAVE_VALIDA = /^[A-Za-z][A-Za-z0-9_]*$/

function texto(v: unknown): string {
  return str(v).trim().replace(/^["']|["']$/g, '').trim()
}

function inteiro(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : Number.parseInt(texto(v), 10)
  return Number.isFinite(n) ? Math.trunc(n) : undefined
}

/** Recursos de combate do herói, a partir das notas das habilidades e técnicas
 *  (FM DERIVADO — concessões de regra incluídas). Ordem: a das notas. */
export function recursosCombateDoHeroi(
  fm: Record<string, unknown>,
  refDoc: (value: unknown) => VaultDoc | undefined,
): RecursoCombateDef[] {
  const porGuarda = new Map<string, { chave: string; fontes: FonteRecursoCombate[]; nome?: string; declarante?: string }>()
  const vistos = new Set<string>()
  for (const lista of [fmPath(fm, 'Habilidades', 'Lista'), fmPath(fm, 'Tecnicas', 'Lista')]) {
    for (const entry of listaEntries(lista)) {
      const doc = refDoc(entry.raw)
      if (!doc || vistos.has(doc.id)) continue
      vistos.add(doc.id)
      const chave = texto(docField(doc, 'recurso_combate'))
      if (!CHAVE_VALIDA.test(chave)) continue
      const guarda = normalizarRecurso(chave)
      const grupo = porGuarda.get(guarda) ?? { chave, fontes: [] }
      const nome = texto(docField(doc, 'recurso_combate_nome'))
      const fonte: FonteRecursoCombate = { nota: doc.id, declara: !!nome }
      const limite = inteiro(docField(doc, 'recurso_combate_limite'))
      const iniciativa = inteiro(docField(doc, 'recurso_combate_iniciativa'))
      if (limite !== undefined) fonte.limite = limite
      if (iniciativa !== undefined) fonte.iniciativa = iniciativa
      const dado = facesDe(docField(doc, 'recurso_combate_dado'))
      const decisivo = facesDe(docField(doc, 'recurso_combate_dado_decisivo'))
      const passo = inteiro(docField(doc, 'recurso_combate_dado_passo'))
      const grupoPasso = texto(docField(doc, 'recurso_combate_dado_passo_grupo'))
      if (dado !== undefined) fonte.dado = dado
      if (decisivo !== undefined) fonte.decisivo = decisivo
      if (passo !== undefined) {
        fonte.passo = passo
        if (grupoPasso) fonte.grupo = grupoPasso
      }
      if (nome && !grupo.nome) {
        grupo.nome = nome
        grupo.declarante = doc.id
        grupo.chave = chave
      }
      grupo.fontes.push(fonte)
      porGuarda.set(guarda, grupo)
    }
  }
  const out: RecursoCombateDef[] = []
  for (const [guarda, g] of porGuarda) {
    if (!g.nome || !g.declarante) continue
    const limites = g.fontes.map((f) => f.limite).filter((n): n is number => n !== undefined)
    out.push({
      chave: g.chave,
      guarda,
      nome: g.nome,
      notaDeclarante: g.declarante,
      limite: limites.length ? Math.max(...limites) : null,
      iniciativa: Math.max(0, g.fontes.reduce((s, f) => s + (f.iniciativa ?? 0), 0)),
      dado: dadoDoRecurso(g.fontes),
      fontes: g.fontes,
    })
  }
  return out
}

/** Tamanho do dado a partir das fontes (maior base; passos somados entre
 *  grupos e "maior vence" dentro do grupo). null = ninguém declara a base. */
function dadoDoRecurso(fontes: readonly FonteRecursoCombate[]): DadoRecurso | null {
  const bases = fontes.map((f) => f.dado).filter((n): n is number => n !== undefined)
  if (!bases.length) return null
  const decis = fontes.map((f) => f.decisivo).filter((n): n is number => n !== undefined)
  const comPasso = fontes.filter((f) => f.passo !== undefined)
  // Cada nota sem grupo é o próprio grupo; dentro do grupo vale o maior passo.
  const venc = new Map<string, number>()
  for (const f of comPasso) {
    const k = f.grupo ? `g:${f.grupo.toLowerCase()}` : `n:${f.nota}`
    venc.set(k, Math.max(venc.get(k) ?? -Infinity, f.passo!))
  }
  const passo = [...venc.values()].reduce((s, n) => s + n, 0)
  const base = Math.max(...bases)
  const fm = (n: number) => `d${n}`
  const out: DadoRecurso['fontes'] = []
  for (const f of fontes) {
    if (f.dado !== undefined) out.push({ nota: f.nota, texto: `${fm(f.dado)} base`, ativo: true })
    if (f.decisivo !== undefined) out.push({ nota: f.nota, texto: `${fm(f.decisivo)} em sucesso decisivo`, ativo: true })
    if (f.passo !== undefined) {
      const k = f.grupo ? `g:${f.grupo.toLowerCase()}` : `n:${f.nota}`
      const ativo = f.passo === venc.get(k)
      const n = Math.abs(f.passo)
      out.push({
        nota: f.nota,
        texto: `${f.passo > 0 ? '+' : '−'}${n} passo${n === 1 ? '' : 's'}${ativo ? '' : ' (superado)'}`,
        ativo,
      })
    }
  }
  return {
    faces: aplicarPassosDado(base, passo),
    decisivo: decis.length ? aplicarPassosDado(Math.max(...decis), passo) : null,
    passo,
    fontes: out,
  }
}

export interface AcaoRecursoCombate {
  /** Id (path) da nota da ação/habilidade/técnica. */
  nota: string
  chave: string
  guarda: string
  concede?: { qtd: number; quando?: string }
  consome?: { qtd: number; quando?: string }
}

/** Ações, habilidades e técnicas do herói que CONCEDEM/CONSOMEM o recurso
 *  (`recurso_combate_concede`/`_consome`), por id da nota. Só entram as que
 *  declaram quantidade — o resto do que a prosa diz fica em prosa. */
export function acoesDoRecurso(
  fm: Record<string, unknown>,
  refDoc: (value: unknown) => VaultDoc | undefined,
): Map<string, AcaoRecursoCombate> {
  const out = new Map<string, AcaoRecursoCombate>()
  for (const lista of [fmPath(fm, 'Acoes', 'Lista'), fmPath(fm, 'Habilidades', 'Lista'), fmPath(fm, 'Tecnicas', 'Lista')]) {
    for (const entry of listaEntries(lista)) {
      const doc = refDoc(entry.raw)
      if (!doc || out.has(doc.id)) continue
      const chave = texto(docField(doc, 'recurso_combate'))
      if (!CHAVE_VALIDA.test(chave)) continue
      const qtd = (campo: string) => {
        const n = inteiro(docField(doc, campo))
        return n !== undefined && n > 0 ? n : undefined
      }
      const quando = (campo: string) => texto(docField(doc, campo)) || undefined
      const c = qtd('recurso_combate_concede')
      const s = qtd('recurso_combate_consome')
      if (c === undefined && s === undefined) continue
      const a: AcaoRecursoCombate = { nota: doc.id, chave, guarda: normalizarRecurso(chave) }
      if (c !== undefined) a.concede = { qtd: c, quando: quando('recurso_combate_concede_quando') }
      if (s !== undefined) a.consome = { qtd: s, quando: quando('recurso_combate_consome_quando') }
      out.set(doc.id, a)
    }
  }
  return out
}

/** A ação exige/consome `qtd` dados: só dá pra usar com ao menos isso. */
export function podeConsumir(valor: number, qtd: number): boolean {
  return valor >= qtd
}

/** Path do valor corrente no FM. */
export function pathRecursoCombate(def: Pick<RecursoCombateDef, 'chave'>): string {
  return `Interativa.Recursos_Restantes.${def.chave}`
}

/** Quais dados estão AUMENTADOS (buff): um bit por espaço, num número — viaja
 *  pra mesa junto com os demais contadores de Recursos_Restantes. */
export function pathBuffRecurso(def: Pick<RecursoCombateDef, 'chave'>): string {
  return `${pathRecursoCombate(def)}_Buff`
}

/** Valor corrente: o gravado; nada gravado = 0 (quem dá o primeiro dado é o
 *  início do combate, ou o jogador à mão). */
export function valorRecursoCombate(fm: Record<string, unknown>, def: Pick<RecursoCombateDef, 'chave'>): number {
  const raw = fmPath(fm, 'Interativa', 'Recursos_Restantes', def.chave)
  return Math.max(0, Math.trunc(num(raw)))
}

/** Os dados que o herói tem, na ordem dos espaços; true = aumentado. */
export function dadosDoRecurso(fm: Record<string, unknown>, def: Pick<RecursoCombateDef, 'chave'>): boolean[] {
  const mask = num(fmPath(fm, 'Interativa', 'Recursos_Restantes', `${def.chave}_Buff`))
  return Array.from({ length: valorRecursoCombate(fm, def) }, (_, i) => Math.floor(mask / 2 ** i) % 2 === 1)
}

const maskDe = (dados: readonly boolean[]) => dados.reduce((m, on, i) => (on ? m + 2 ** i : m), 0)

/** Ganho (+) / gasto (−): dados novos entram normais; o gasto leva primeiro os
 *  normais. Sem teto no ganho (o descarte acima do limite é no fim do turno —
 *  `excedeLimite`); nunca abaixo de 0. */
export function ajusteRecursoWrites(
  fm: Record<string, unknown>,
  def: Pick<RecursoCombateDef, 'chave'>,
  delta: number,
): RecursoWrite[] {
  const dados = dadosDoRecurso(fm, def)
  for (let i = 0; i < delta; i++) dados.push(false)
  for (let i = 0; i < -delta && dados.length; i++) {
    const normal = dados.lastIndexOf(false)
    dados.splice(normal < 0 ? dados.length - 1 : normal, 1)
  }
  return [
    [pathRecursoCombate(def), dados.length],
    [pathBuffRecurso(def), maskDe(dados)],
  ]
}

/** Aumenta (ou volta ao normal) o dado do espaço `i`. */
export function alternarBuffWrite(
  fm: Record<string, unknown>,
  def: Pick<RecursoCombateDef, 'chave'>,
  i: number,
): RecursoWrite {
  const dados = dadosDoRecurso(fm, def)
  if (i < dados.length) dados[i] = !dados[i]
  return [pathBuffRecurso(def), maskDe(dados)]
}

/** Valores correntes por nome de guard — alimentam `recurso: "<CHAVE>>=N"`. */
export function valoresParaGuardas(
  fm: Record<string, unknown>,
  defs: readonly RecursoCombateDef[],
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const d of defs) out[d.guarda] = valorRecursoCombate(fm, d)
  return out
}

export type RecursoWrite = [path: string, value: number]

const reporWrites = (def: RecursoCombateDef, n: number): RecursoWrite[] => [
  [pathRecursoCombate(def), n],
  [pathBuffRecurso(def), 0],
]

/** ROLAR INICIATIVA: cada recurso vai ao valor de iniciativa, sem buff. */
export function inicioCombateWrites(defs: readonly RecursoCombateDef[]): RecursoWrite[] {
  return defs.flatMap((d) => reporWrites(d, d.iniciativa))
}

/** FIM DO COMBATE / descansar / dormir: perde todos. */
export function fimCombateWrites(defs: readonly RecursoCombateDef[]): RecursoWrite[] {
  return defs.flatMap((d) => reporWrites(d, 0))
}

/** Passou do limite do fim do turno (a regra manda descartar até o limite). */
export function excedeLimite(def: RecursoCombateDef, valor: number): boolean {
  return def.limite !== null && valor > def.limite
}

/** Efeitos (blocos Efeitos_Interativos) cujos modifiers dependem DESTE recurso
 *  — guard `recurso:` com o nome dele. `ativo` = algum modifier tem os guards
 *  do recurso satisfeitos com `valor`. Dedup por label (Entravar soma um
 *  modifier ao "Domínio Marcial"; é o mesmo efeito pra quem lê). */
export function efeitosDoRecurso(
  descriptors: readonly EffectDescriptor[],
  def: RecursoCombateDef,
  valor: number,
): Array<{ label: string; sourceNote: string; ativo: boolean }> {
  const out = new Map<string, { label: string; sourceNote: string; ativo: boolean }>()
  for (const d of descriptors) {
    if (d.sharedFrom) continue
    for (const m of d.modifiers) {
      const guards = m.guards
        .filter((g) => g.kind === 'Recurso')
        .map((g) => parseRecursoGuard(wikilinkLabel(g.value)))
        .filter((g): g is NonNullable<typeof g> => !!g && normalizarRecurso(g.nome) === def.guarda)
      if (!guards.length) continue
      const ativo = guards.every((g) => compararRecurso(valor, g.op, g.limiar))
      const cur = out.get(d.label)
      if (cur) cur.ativo = cur.ativo || ativo
      else out.set(d.label, { label: d.label, sourceNote: d.sourceNote, ativo })
    }
  }
  return [...out.values()]
}

/** Gancho da SESSÃO: o herói publicado na sala ENTROU num combate (INICIAR do
 *  mestre — SessionCharacter.encounterId) que esta ficha ainda não aplicou →
 *  início (rolou iniciativa); voltou pra Mesa depois de um combate → fim.
 *  `marcador` = combate já aplicado (persistido na ficha). Fora da sessão o
 *  monitor é manual (null). */
export type GanchoCombate = { tipo: 'inicio'; combate: string } | { tipo: 'fim' } | null

export function ganchoCombateDaSessao(
  naSessao: boolean,
  combateAtual: string | null,
  marcador: string | null,
): GanchoCombate {
  if (!naSessao) return null
  if (combateAtual) return combateAtual === marcador ? null : { tipo: 'inicio', combate: combateAtual }
  return marcador ? { tipo: 'fim' } : null
}
