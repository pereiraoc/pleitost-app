// AÇÕES DO DIÁRIO da mesa: gravar/remover UMA entrada — escrita atômica por
// entrada no repo (RPC), sala viva OTIMISTA com rollback no erro. Erros sobem
// (a UI mostra); nada é descartado em silêncio.
import { type DiarioEntrada, type SessionRepo } from './contract'
import { dataLocalHoje, upsertEntrada, validarDiarioEntrada } from './diario'
import { getLiveSession, setLiveSession, type LiveSession } from './live-session'

function aplicar(live: LiveSession, f: (lista: DiarioEntrada[]) => DiarioEntrada[]): void {
  const base = getLiveSession()?.sessionId === live.sessionId ? getLiveSession()! : live
  setLiveSession({ ...base, state: { ...(base.state ?? {}), diario: f(base.state?.diario ?? []) } })
}

/** Nova entrada: data = hoje (LOCAL), título/descrição vazios. Já gravada. */
export async function criarDiario(repo: SessionRepo, live: LiveSession, data: string = dataLocalHoje()): Promise<DiarioEntrada> {
  const entrada: DiarioEntrada = { id: crypto.randomUUID(), data, titulo: '', descricao: '', criadoEm: new Date().toISOString() }
  await salvarDiario(repo, live, entrada)
  return entrada
}

/** Grava (upsert) a entrada. Otimista; no erro volta a entrada anterior (ou
 *  tira a nova) e relança. `false` da RPC também vira erro. */
export async function salvarDiario(repo: SessionRepo, live: LiveSession, entrada: DiarioEntrada): Promise<void> {
  const problema = validarDiarioEntrada(entrada)
  if (problema) throw new Error(problema)
  const antes = (getLiveSession()?.sessionId === live.sessionId ? getLiveSession() : live)?.state?.diario?.find((e) => e.id === entrada.id)
  aplicar(live, (l) => upsertEntrada(l, antes ? { ...entrada, criadoEm: antes.criadoEm } : entrada))
  try {
    const ok = await repo.diarioUpsert(live.sessionId, entrada)
    if (!ok) throw new Error('o servidor recusou a entrada do diário (sem permissão ou dados inválidos)')
  } catch (err) {
    aplicar(live, (l) => (antes ? upsertEntrada(l, antes) : l.filter((e) => e.id !== entrada.id)))
    throw err
  }
}

/** Remove a entrada (só o mestre). Otimista; rollback no erro. */
export async function removerDiario(repo: SessionRepo, live: LiveSession, id: string): Promise<void> {
  const antes = (getLiveSession()?.sessionId === live.sessionId ? getLiveSession() : live)?.state?.diario?.find((e) => e.id === id)
  aplicar(live, (l) => l.filter((e) => e.id !== id))
  try {
    const ok = await repo.diarioRemove(live.sessionId, id)
    if (!ok) throw new Error('sem permissão pra remover do diário (só o mestre)')
  } catch (err) {
    if (antes) aplicar(live, (l) => upsertEntrada(l, antes))
    throw err
  }
}

