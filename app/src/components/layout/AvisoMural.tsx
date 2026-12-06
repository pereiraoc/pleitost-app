// AVISO DO MURAL (2026-12): quando o MESTRE manda uma imagem (ou uma loja) pro mural da
// sessão, o JOGADOR vê um aviso discreto logo abaixo da topbar ("o mestre
// mostrou algo no mural") com a legenda do item mais novo e a ação VER, que
// abre a sidebar direita em SESSÃO › MURAL. Não bloqueia nada (faixa estreita,
// abaixo da topbar — nunca cobre os controles dela), some ao tocar em VER, ao
// dispensar (×) ou quando o item vira VISTO em qualquer lugar (a fonte única é
// mural-vistos). Só dispara pro que chega DEPOIS de conectado: o que já estava
// no mural ao entrar na sala é histórico (o selo do botão SESSÃO cobre isso).
import { useRef, useState } from 'react'
import { useIsSessionMestre } from '../../data/session-mestre'
import { useLiveSelector } from '../../data/session-repo/live-session'
import { useMuralItensNovos } from '../../data/mural-vistos'
import { pedirAbaMural } from '../../data/painel-sessao'

export function AvisoMural({ onVer }: { onVer?: () => void }) {
  const sessionId = useLiveSelector((l) => l?.sessionId ?? null)
  const mural = useLiveSelector((l) => l?.state?.mural)
  const { roleMestre } = useIsSessionMestre()
  const novos = useMuralItensNovos(sessionId, mural, false)
  // ids que JÁ estavam no mural quando esta sala conectou (por sessão)
  const base = useRef<{ sessionId: string | null; ids: Set<string> }>({ sessionId: null, ids: new Set() })
  if (base.current.sessionId !== sessionId) base.current = { sessionId, ids: new Set((mural ?? []).map((m) => m.id)) }
  const [dispensados, setDispensados] = useState<ReadonlySet<string>>(new Set())

  if (!sessionId || roleMestre) return null
  const chegaram = novos.filter((m) => !base.current.ids.has(m.id) && !dispensados.has(m.id))
  if (chegaram.length === 0) return null
  const novo = chegaram.reduce((a, b) => (b.em >= a.em ? b : a))
  const legenda = novo.legenda?.trim()
  const ver = () => {
    pedirAbaMural()
    onVer?.()
  }
  return (
    <div className="aviso-mural" role="status" data-aviso-mural="">
      <span className="aviso-mural-ic" aria-hidden>
        📌
      </span>
      <span className="aviso-mural-txt">
        {chegaram.length > 1 ? `O mestre mostrou ${chegaram.length} novidades no mural` : 'O mestre mostrou algo no mural'}
        {legenda ? <b>{`: ${legenda}`}</b> : null}
      </span>
      <button type="button" className="aviso-mural-ver" onClick={ver}>
        VER
      </button>
      <button
        type="button"
        className="aviso-mural-x"
        aria-label="Dispensar aviso do mural"
        onClick={() => setDispensados((d) => new Set([...d, ...chegaram.map((m) => m.id)]))}
      >
        ×
      </button>
    </div>
  )
}
