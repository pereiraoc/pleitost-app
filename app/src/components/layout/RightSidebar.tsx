// SIDEBAR DIREITA (#87) — duas faces: SESSÃO (personagem selecionado, persistido
// via #86) e DETALHES (conteúdo empurrado pelo DetailContext — doc do compêndio
// já; local/comércio em #89). Fixa no desktop; drawer no mobile.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDoc } from '../../data/useDoc'
import { useDetail } from '../../data/detail-context'
import type { FormulaCtx } from '../../interativa/formulas'
import { DocView } from '../compendium/DocPage'
import { LiveSessionBridge, SessaoPage } from '../sessao/SessaoPage'
import { useIsSessionMestre } from '../../data/session-mestre'
import { useLiveSelector } from '../../data/session-repo/live-session'
import { useMuralNovos } from '../../data/mural-vistos'
import { consumirFocarSessao, setPainelVisivel, useFocarSessao } from '../../data/painel-sessao'
import { LocalDetail } from '../detail/LocalDetail'
import { ResumoDetail, ResumoSessaoDetail } from '../detail/ResumoDetail'
import { CommerceDetail } from '../detail/CommerceDetail'
import { ItemDetail } from '../detail/ItemDetail'

function DocDetail({ id, formulaCtx }: { id: string; formulaCtx?: FormulaCtx }) {
  const { doc } = useDoc(id)
  if (!doc) return <div className="loading">Carregando…</div>
  return <DocView doc={doc} sidebar formulaCtx={formulaCtx} />
}

/** Face DETALHES: renderiza o alvo atual do DetailContext. */
function DetailPanel({ onNavigate }: { onNavigate: () => void }) {
  const detail = useDetail()
  const target = detail?.target
  if (!target) {
    return <div className="detail-empty">Clique num link, item ou local pra ver os detalhes aqui.</div>
  }
  return (
    <div className="detail-panel" data-detail-kind={target.kind}>
      <div className="detail-panel-bar">
        {detail?.canBack ? (
          <button className="detail-back" onClick={() => detail.back()}>
            ‹ voltar
          </button>
        ) : (
          <span />
        )}
        {target.kind === 'doc' || target.kind === 'item' ? (
          <Link className="detail-fullscreen" to={`/doc/${target.id.split('/').map(encodeURIComponent).join('/')}`} onClick={onNavigate}>
            tela cheia ↗
          </Link>
        ) : null}
        {/* Feedback do mestre: sem botão × no bar de DETALHES (não faz sentido). */}
      </div>
      {target.kind === 'doc' ? (
        <DocDetail id={target.id} formulaCtx={target.formulaCtx} />
      ) : target.kind === 'item' ? (
        <ItemDetail id={target.id} propId={target.propId} tier={target.tier} formulaCtx={target.formulaCtx} />
      ) : target.kind === 'local' ? (
        <LocalDetail id={target.id} />
      ) : target.kind === 'resumo' ? (
        <ResumoDetail id={target.id} />
      ) : target.kind === 'resumo-sessao' ? (
        <ResumoSessaoDetail charId={target.id} />
      ) : (
        <CommerceDetail id={target.id} />
      )}
    </div>
  )
}

export function RightSidebar({
  drawerOpen,
  onCloseDrawer,
  collapsed = false,
  onToggleCollapse,
  soDetalhes = false,
}: {
  drawerOpen: boolean
  onCloseDrawer: () => void
  /** Colapso no DESKTOP (#feedback): o painel vira um trilho fino. */
  collapsed?: boolean
  onToggleCollapse?: () => void
  /** #452 (wizard de criação): só a face DETALHES — a aba SESSÃO some da UI
   *  (a LiveSessionBridge segue montada; esconder não desconecta a mesa). */
  soDetalhes?: boolean
}) {
  const detail = useDetail()
  const [tabState, setTab] = useState<'sessao' | 'detalhes'>('sessao')
  const tab = soDetalhes ? 'detalhes' : tabState
  // pedido de fora (aviso do mural → "VER"): foca a face SESSÃO; a SessaoPage
  // consome o pedido de aba (MURAL) quando monta/atualiza.
  const focarSessao = useFocarSessao()
  useEffect(() => {
    if (!focarSessao) return
    setTab('sessao')
    consumirFocarSessao()
  }, [focarSessao])
  // o painel só conta como "olhando" se visível: desktop = não colapsado;
  // mobile (<820) = drawer aberto. O mural só vira VISTO nesse caso.
  useEffect(() => {
    const calc = () => setPainelVisivel(window.innerWidth >= 820 ? !collapsed : drawerOpen)
    calc()
    window.addEventListener('resize', calc)
    return () => window.removeEventListener('resize', calc)
  }, [collapsed, drawerOpen])
  // selo de NÃO-VISTOS no botão SESSÃO (só pra quem recebe; mesma fonte da aba MURAL)
  const muralSessao = useLiveSelector((l) => l?.sessionId ?? null)
  const muralItens = useLiveSelector((l) => l?.state?.mural)
  const { roleMestre } = useIsSessionMestre()
  const muralNovos = useMuralNovos(muralSessao, muralItens, false)
  const seloMural = !roleMestre && muralSessao ? muralNovos : 0
  const targetKey = detail?.target ? `${detail.target.kind}:${detail.target.id}` : null
  // algo abriu nos detalhes → foca a face DETALHES (e abre o drawer no mobile)
  useEffect(() => {
    if (targetKey) setTab('detalhes')
  }, [targetKey])

  return (
    <aside
      data-right-sidebar=""
      className={['sidebar-right', drawerOpen ? 'drawer-open' : '', collapsed ? 'collapsed' : '']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="sidebar-right-tabs">
        {/* Feedback do mestre: o antigo "×" virou o botão de COLAPSAR/EXPANDAR
            (ícone claro do estado). No mobile some (o painel abre/fecha por
            swipe + scrim). Fica ANTES das abas pra sobrar visível no trilho. */}
        <button
          className="srt-collapse"
          aria-label={collapsed ? 'Expandir painel' : 'Colapsar painel'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expandir painel' : 'Colapsar painel'}
          onClick={onToggleCollapse}
        >
          {collapsed ? '⟨' : '⟩'}
        </button>
        {soDetalhes ? null : (
          <button
            className={tab === 'sessao' ? 'srt active' : 'srt'}
            aria-pressed={tab === 'sessao'}
            onClick={() => setTab('sessao')}
          >
            SESSÃO
            {seloMural > 0 ? (
              <span className="srt-novo" data-srt-novo="" title={`${seloMural} imagem(ns) nova(s) no mural`}>
                {seloMural}
              </span>
            ) : null}
          </button>
        )}
        <button
          className={tab === 'detalhes' ? 'srt active' : 'srt'}
          aria-pressed={tab === 'detalhes'}
          onClick={() => setTab('detalhes')}
        >
          DETALHES
        </button>
      </div>
      <LiveSessionBridge />
      <div className="sidebar-right-body">
        {/* SESSÃO inteira vive AQUI (decisão do usuário): lista/criar/entrar,
            iniciativa e detalhes — o nav esquerdo não tem mais SESSÃO. */}
        {tab === 'sessao' ? <SessaoPage /> : <DetailPanel onNavigate={onCloseDrawer} />}
      </div>
    </aside>
  )
}
