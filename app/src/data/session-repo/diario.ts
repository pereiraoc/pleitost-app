// DIÁRIO da mesa — regras PURAS compartilhadas por UI, ações e o fake do repo
// (a RPC session_diario_upsert repete a mesma validação no servidor).
import { DIARIO_DESCRICAO_MAX, DIARIO_TITULO_MAX, type DiarioEntrada } from './contract'

export const DIARIO_MAX_ENTRADAS = 500
const RE_DATA = /^\d{4}-\d{2}-\d{2}$/

/** Data LOCAL do aparelho (não UTC) em YYYY-MM-DD. */
export function dataLocalHoje(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dataValida(s: string): boolean {
  if (!RE_DATA.test(s)) return false
  const [a, m, d] = s.split('-').map(Number) as [number, number, number]
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Mensagem do 1º problema da entrada, ou null se está ok. */
export function validarDiarioEntrada(e: unknown): string | null {
  if (!e || typeof e !== 'object') return 'entrada inválida'
  const o = e as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id.trim()) return 'entrada sem id'
  if (typeof o.data !== 'string' || !dataValida(o.data)) return 'data inválida (use AAAA-MM-DD)'
  if (typeof o.titulo !== 'string') return 'título inválido'
  if (o.titulo.length > DIARIO_TITULO_MAX) return `título longo demais (máx. ${DIARIO_TITULO_MAX} caracteres)`
  if (typeof o.descricao !== 'string') return 'descrição inválida'
  if (o.descricao.length > DIARIO_DESCRICAO_MAX) return `descrição longa demais (máx. ${DIARIO_DESCRICAO_MAX} caracteres)`
  if (typeof o.criadoEm !== 'string' || !o.criadoEm) return 'entrada sem criadoEm'
  return null
}

/** Só os campos que o servidor aceita (o resto é descartado). */
export function entradaParaGravar(e: DiarioEntrada): Pick<DiarioEntrada, 'id' | 'data' | 'titulo' | 'descricao' | 'criadoEm'> {
  return { id: e.id, data: e.data, titulo: e.titulo, descricao: e.descricao, criadoEm: e.criadoEm }
}

export type DiarioNumerada = DiarioEntrada & { numero: number }

/** Numera 1..N por data asc (desempate criadoEm asc, depois id). O número é
 *  DERIVADO — mudar a data de uma entrada renumera. Devolve em ordem
 *  cronológica ascendente. */
export function numerarDiario(entradas: readonly DiarioEntrada[] | null | undefined): DiarioNumerada[] {
  return [...(entradas ?? [])]
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm) || a.id.localeCompare(b.id))
    .map((e, i) => ({ ...e, numero: i + 1 }))
}

/** Upsert por id numa lista (puro). */
export function upsertEntrada(lista: readonly DiarioEntrada[] | undefined, e: DiarioEntrada): DiarioEntrada[] {
  const base = lista ?? []
  return base.some((x) => x.id === e.id) ? base.map((x) => (x.id === e.id ? e : x)) : [...base, e]
}
