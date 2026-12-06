// BOTÃO 📌 MURAL (2026-10-04): o MESTRE da sessão viva põe a imagem que está
// vendo no mural da sessão. Mora em cada figura da aventura (FiguraStrip) e no
// Lightbox do VaultImage. Imagem PÚBLICA (está no manifesto) vai só como alvo;
// imagem CIFRADA (aventura trancada — jogador não tem a chave) é comprimida
// (~1600px JPEG) e sobe pro bucket `mural`. Fora de sessão, sem servidor ou
// pra jogador: não renderiza nada.
// LOJA (2026-12): origem `loja` (id do lugar) põe a LOJA no mural — mesmo
// botão/estados; `antes` publica a loja na mesa se ainda era prévia.
import { useState } from 'react'
import { resolveAsset, useAssetIndex } from '../../data/assets'
import { useIsSessionMestre } from '../../data/session-mestre'
import { useSessionRepo } from '../../data/session-repo/provider'
import { getLiveSession, useLiveSelector } from '../../data/session-repo/live-session'
import { MuralBucketAusenteError } from '../../data/session-repo/contract'
import { adicionarAoMural, noMural } from '../../data/session-repo/mural-actions'
import { comprimirImagemBlob } from '../../data/comprimir-imagem'
import { useUrlCheia } from '../compendium/VaultImage'

/** Lado maior da figura cifrada que sobe pro mural. */
const MURAL_MAX_PX = 1600

/** Origem da imagem: `target` da vault (público → só o alvo; cifrado → sobe) OU
 *  `src` (URL já resolvida/blob local: retrato enviado, figura decifrada) — aí
 *  a imagem sempre sobe comprimida. `chave` = identidade ESTÁVEL pra dedupe
 *  (ex.: nome do herói); sem ela, uma `src` http(s) é a própria chave e um
 *  blob:/data: só dedupa nesta montagem. `legenda` = nome REAL da entidade. */
export interface OrigemMural {
  target?: string
  src?: string
  chave?: string
  legenda?: string
  /** id do doc de Localização: o item do mural é a LOJA desse lugar. */
  loja?: string
  /** Passo antes de pôr no mural (loja: publicar a prévia na mesa). Falha
   *  aborta e aparece no erro do botão. */
  antes?: () => Promise<void>
}

export function BotaoMural(props: OrigemMural) {
  const { roleMestre } = useIsSessionMestre()
  const repo = useSessionRepo()
  const temSala = useLiveSelector((l) => !!l?.sessionId)
  if (!roleMestre || !repo || !temSala || (!props.target && !props.src && !props.loja)) return null
  return <BotaoMuralAtivo {...props} />
}

function BotaoMuralAtivo({ target, src, chave, legenda, loja, antes }: OrigemMural) {
  const repo = useSessionRepo()!
  const index = useAssetIndex()
  const urlCheia = useUrlCheia(src ? null : (target ?? null))
  const mural = useLiveSelector((l) => l?.state?.mural)
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  // chave de dedupe: alvo da vault, ou a identidade da `src`
  const chaveSrc = src ? (chave ?? (/^(blob|data):/.test(src) ? undefined : src)) : undefined
  const alvo = src ? chaveSrc : target
  const ja = enviado || (loja ? noMural(mural, { tipo: 'loja', docId: loja }) : !!alvo && noMural(mural, { target: alvo }))
  const publica = !src && !!target && !!index && !!resolveAsset(index, target)

  const por = async () => {
    const live = getLiveSession()
    if (!live) return
    setErro(null)
    setEnviando(true)
    try {
      let r: 'adicionado' | 'ja-estava'
      if (antes) await antes()
      if (loja) {
        r = await adicionarAoMural(repo, getLiveSession() ?? live, { loja, legenda })
      } else if (publica) {
        r = await adicionarAoMural(repo, live, { target, legenda })
      } else {
        const fonte = src ?? urlCheia
        if (!fonte) throw new Error('a imagem ainda não carregou')
        const imagem = await comprimirImagemBlob(fonte, MURAL_MAX_PX)
        r = await adicionarAoMural(repo, live, { target: alvo, legenda, imagem })
      }
      if (r) setEnviado(true)
    } catch (err) {
      setErro(err instanceof MuralBucketAusenteError ? err.message : `não deu pra pôr no mural: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setEnviando(false)
    }
  }

  // imagem cifrada sem bytes ainda (ou índice carregando) → espera
  const pronto = !!loja || publica || !!src || !!urlCheia
  const oQue = loja ? 'Esta loja' : 'Esta imagem'

  return (
    <span className="mural-botao-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="mural-botao"
        data-mural-botao={ja ? 'no-mural' : 'por'}
        disabled={ja || enviando || !pronto}
        title={ja ? `${oQue} já está no mural da sessão` : `Mostrar ${oQue.toLowerCase()} no mural da sessão`}
        onClick={(e) => {
          e.stopPropagation()
          void por()
        }}
      >
        {ja ? '✓ NO MURAL' : enviando ? '📌 …' : '📌 MURAL'}
      </button>
      {erro ? (
        <span className="mural-botao-erro" role="alert">
          {erro}
        </span>
      ) : null}
    </span>
  )
}
