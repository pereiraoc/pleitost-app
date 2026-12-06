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
// "Recurso de combate" = só existe durante o combate: começa no valor de
// iniciativa e zera no fim do combate (Comandos de Batalha: "Você perde todos
// seus dados de comando no fim de um combate"). Sem nada gravado vale o de
// iniciativa (o combate começa com ele). Funções puras — a UI aplica os
// writes via model.setVolatile.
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
      fontes: g.fontes,
    })
  }
  return out
}

/** Path do valor corrente no FM. */
export function pathRecursoCombate(def: Pick<RecursoCombateDef, 'chave'>): string {
  return `Interativa.Recursos_Restantes.${def.chave}`
}

/** Valor corrente: o gravado; nada gravado = o de iniciativa (o combate começa
 *  com ele — pedido do dono: "por padrão ficar com um"). */
export function valorRecursoCombate(fm: Record<string, unknown>, def: RecursoCombateDef): number {
  const raw = fmPath(fm, 'Interativa', 'Recursos_Restantes', def.chave)
  if (raw === undefined || raw === null || raw === '') return def.iniciativa
  return Math.max(0, Math.trunc(num(raw)))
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

/** ROLAR INICIATIVA / novo combate: cada recurso vai ao valor de iniciativa. */
export function inicioCombateWrites(defs: readonly RecursoCombateDef[]): RecursoWrite[] {
  return defs.map((d) => [pathRecursoCombate(d), d.iniciativa])
}

/** FIM DO COMBATE: perde todos. */
export function fimCombateWrites(defs: readonly RecursoCombateDef[]): RecursoWrite[] {
  return defs.map((d) => [pathRecursoCombate(d), 0])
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
