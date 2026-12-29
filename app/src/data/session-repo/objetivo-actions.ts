// CARTAS DE OBJETIVO na mesa: o MESTRE habilita a parte pros jogadores e
// entrega cartas da aventura; o aparelho do dono recebe e guarda na ficha.
//
// A entrega viaja no state da LINHA DO PERSONAGEM (chave própria, como a vida),
// que a mesa inteira pode ler no servidor. Por isso o texto fica lá só até o
// dono receber: ao guardar na ficha, o aparelho dele troca a entrega por um
// recibo sem texto (id, nome e ícone), que é o que o mestre vê.
import type { EntregaObjetivo, SessionCharacter, SessionRepo } from './contract'
import { getLiveSession, setLiveSession, type LiveSession } from './live-session'
import { comObjetivo, semObjetivo } from '../objetivos'

export function entregasDe(c: SessionCharacter): EntregaObjetivo[] {
  return Array.isArray(c.state?.objetivos) ? c.state.objetivos : []
}

/** Quem está com a carta (entregue ou a caminho). */
export function donoDaCarta(chars: readonly SessionCharacter[], id: string): SessionCharacter | null {
  return chars.find((c) => entregasDe(c).some((e) => e.id === id && !e.retirar)) ?? null
}

export async function habilitarCartas(repo: SessionRepo, live: LiveSession, ligar: boolean): Promise<void> {
  await repo.updateSessionState(live.sessionId, { cartasObjetivo: ligar })
  const base = getLiveSession()?.sessionId === live.sessionId ? getLiveSession()! : live
  setLiveSession({ ...base, state: { ...(base.state ?? {}), cartasObjetivo: ligar } })
}

/** Relê a linha no servidor e grava a lista mudada: o recibo do jogador e a
 *  entrega do mestre mexem na mesma chave. */
async function mudar(
  repo: SessionRepo,
  sessionId: string,
  charId: string,
  f: (l: EntregaObjetivo[]) => EntregaObjetivo[],
): Promise<void> {
  const c = (await repo.findCharactersBySession(sessionId)).find((x) => x.id === charId)
  if (!c) return
  const objetivos = f(entregasDe(c))
  await repo.updateCharacterState(charId, { objetivos })
  const base = getLiveSession()
  if (base?.sessionId !== sessionId) return
  setLiveSession({
    ...base,
    characters: base.characters.map((x) => (x.id === charId ? { ...x, state: { ...x.state, objetivos } } : x)),
  })
}

export interface CartaDaAventura {
  id: string
  nome: string
  icone: string
  publico: string
  privado: string
}

/** Entrega a carta a `charId` ('' = recolhe). Só um personagem fica com ela:
 *  quem a tinha a perde. Entregar também habilita a parte. */
export async function entregarCarta(repo: SessionRepo, live: LiveSession, carta: CartaDaAventura, charId: string): Promise<void> {
  const chars = await repo.findCharactersBySession(live.sessionId)
  if (charId && !live.state?.cartasObjetivo) await habilitarCartas(repo, live, true)
  if (charId) {
    await mudar(repo, live.sessionId, charId, (l) => [...l.filter((e) => e.id !== carta.id), { ...carta, em: new Date().toISOString() }])
  }
  for (const c of chars) {
    if (c.id === charId || !entregasDe(c).some((e) => e.id === carta.id && !e.retirar)) continue
    await mudar(repo, live.sessionId, c.id, (l) =>
      l.flatMap((e) => (e.id !== carta.id ? [e] : e.recebida ? [{ id: e.id, nome: e.nome, icone: e.icone, em: e.em, retirar: true }] : [])),
    )
  }
}

const pendente = (e: EntregaObjetivo) => !!e.retirar || !e.recebida

export function temPendencia(c: SessionCharacter | null): boolean {
  return !!c && entregasDe(c).some(pendente)
}

/** Aparelho do DONO: guarda na ficha o que chegou, tira o que o mestre
 *  recolheu e deixa só o recibo na mesa. Devolve os nomes das cartas novas. */
export async function receberCartas(
  repo: SessionRepo,
  sessionId: string,
  charId: string,
  lerFm: () => Record<string, unknown> | null,
  gravar: (edicao: [string, unknown][]) => void,
): Promise<string[]> {
  const novas: string[] = []
  const c = (await repo.findCharactersBySession(sessionId)).find((x) => x.id === charId)
  if (!c || !lerFm()) return novas
  const vistas = entregasDe(c).filter(pendente)
  for (const e of vistas) {
    const fm = lerFm()!
    if (e.retirar) gravar(semObjetivo(fm, e.id))
    else {
      gravar(comObjetivo(fm, { id: e.id, nome: e.nome, icone: e.icone, publico: e.publico ?? '', privado: e.privado ?? '' }))
      novas.push(e.nome)
    }
  }
  if (!vistas.length) return novas
  await mudar(repo, sessionId, charId, (l) =>
    l.flatMap((e) => {
      const vista = vistas.find((v) => v.id === e.id && v.em === e.em && !!v.retirar === !!e.retirar)
      if (!vista) return [e]
      return e.retirar ? [] : [{ id: e.id, nome: e.nome, icone: e.icone, em: e.em, recebida: true }]
    }),
  )
  return novas
}
