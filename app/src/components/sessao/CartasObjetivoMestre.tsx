// CARTAS DE OBJETIVO do lado do MESTRE: a chave que habilita a parte pros
// jogadores e, na nota da aventura, a entrega de cada carta a um personagem.
import { useState } from 'react'
import type { CartaObjetivo as Carta } from '../../aventura/objetivos-aventura'
import { useIsSessionMestre } from '../../data/session-mestre'
import { getLiveSession, useLiveSelector, useLiveSession } from '../../data/session-repo/live-session'
import { donoDaCarta, entregarCarta, entregasDe, habilitarCartas } from '../../data/session-repo/objetivo-actions'
import { useSessionRepo } from '../../data/session-repo/provider'
import { CartaObjetivo } from '../ficha/CartaObjetivo'

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function ChaveCartasObjetivo() {
  const { roleMestre } = useIsSessionMestre()
  const repo = useSessionRepo()
  const ligado = useLiveSelector((l) => !!l?.state?.cartasObjetivo)
  const [erro, setErro] = useState('')
  if (!roleMestre || !repo) return null
  return (
    <label className="cartas-obj-chave">
      <input
        type="checkbox"
        checked={ligado}
        onChange={(e) => {
          const live = getLiveSession()
          if (!live) return
          setErro('')
          habilitarCartas(repo, live, e.target.checked).catch((err) => setErro(mensagem(err)))
        }}
      />
      🎯 Cartas de objetivo pros jogadores
      {erro ? <span role="alert">{erro}</span> : null}
    </label>
  )
}

export function CartasDaAventura({ cartas }: { cartas: Carta[] }) {
  const { roleMestre } = useIsSessionMestre()
  const repo = useSessionRepo()
  const live = useLiveSession()
  const [enviando, setEnviando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const herois = (live?.characters ?? []).filter((c) => c.kind === 'heroi')
  const entrega = roleMestre && !!repo && !!live
  const entregar = async (carta: Carta, charId: string) => {
    const atual = getLiveSession()
    if (!repo || !atual) return
    setErro('')
    setEnviando(carta.id)
    try {
      const { dupla: _dupla, ...texto } = carta
      await entregarCarta(repo, atual, texto, charId)
    } catch (err) {
      setErro(`Não deu pra entregar ${carta.nome}: ${mensagem(err)}`)
    } finally {
      setEnviando(null)
    }
  }
  return (
    <>
      <ChaveCartasObjetivo />
      {!entrega ? <p className="cartas-obj-vazio">Conecte a sessão como Mestre pra entregar as cartas aos personagens.</p> : null}
      {entrega && !herois.length ? <p className="cartas-obj-vazio">Nenhum personagem entrou na sessão ainda.</p> : null}
      {erro ? <p role="alert">{erro}</p> : null}
      <div className="cartas-obj">
        {cartas.map((c) => {
          const dono = donoDaCarta(herois, c.id)
          const recebida = !!dono && entregasDe(dono).some((e) => e.id === c.id && e.recebida)
          return (
            <CartaObjetivo key={c.id} nome={c.nome} icone={c.icone} publico={c.publico} privado={c.privado}>
              {c.dupla ? <span className="carta-obj-dupla">👥 {c.dupla}</span> : null}
              {entrega && herois.length ? (
                <div className="carta-obj-entrega">
                  <select
                    aria-label={`Entregar ${c.nome} a`}
                    value={dono?.id ?? ''}
                    disabled={enviando === c.id}
                    onChange={(e) => void entregar(c, e.target.value)}
                  >
                    <option value="">Com ninguém</option>
                    {herois.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.summary.nome}
                      </option>
                    ))}
                  </select>
                  {dono ? <span className="carta-obj-estado">{recebida ? '✓ na ficha' : '⏳ a caminho'}</span> : null}
                </div>
              ) : null}
            </CartaObjetivo>
          )
        })}
      </div>
    </>
  )
}
