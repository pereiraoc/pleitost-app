import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { activeContextoDef, reskinName, reskinText } from '../../data/reskin'
// MapaLocal saiu daqui pra map/MapaLocal.tsx (2026-09-09) quando ganhou as
// ÁREAS DE BAIRRO; segue re-exportado porque a Aventura o importa deste módulo.
import { MapaLocal } from '../../map/MapaLocal'
export { MapaLocal }
import type { IndexDocEntry, LocationBody, VaultDoc } from '../../data/types'
import { regionMapForDoc, dentroDeRegiaoComHexcrawl } from '../../data/region-maps'
import { getHexMapState } from '../../data/hexmap-store'
import { InlineFieldValue } from './InlineFieldValue'
import { MarkdownBody } from '../../markdown/MarkdownBody'
import { VaultImage } from './VaultImage'
import { FiguraZoom } from '../FiguraZoom'
import { HexMapEditor } from './HexMapEditor'
import { useWheelScrollX } from '../ficha/bits'
import { DocRuleElements } from './RuleElements'
import { useAtlasRelations, AtlasBreadcrumb, AtlasChildren } from './AtlasNav'
import { TransporteNoMapa } from '../../transporte/TransporteNoMapa'
import { arvoreDeLugares } from '../../data/atlas-nav'
import { pluralPt } from '../../data/plural-pt'
import { ServicosTab } from './ServicosTab'
import { BestiarioTab } from './BestiarioTab'
import { criaturasEm, escoposDoLugar } from '../../mestre/bestiario-local'
import { compendioKicker } from '../layout/design-nav'
import { useCatalog } from '../../data/CatalogContext'
import { loadDoc, useDocs } from '../../data/useDoc'
import {
  getLocalDoc,
  localEntriesOfKind,
  useLocalStoreVersion,
} from '../../data/local-entities'
import { armaEhMercadoria } from '../ficha/registry'
import { useSettings } from '../../settings'
import { COMERCIO_DISABLED_NOTE, useComercioLiberado } from '../../data/comercio-gate'
import {
  matrizDoContexto,
  TIER_COLUNA,
  DEFAULT_ENCOMENDA_MATRIX,
  localTypeOfDoc,
  rollShop2,
  type LocalType,
  type ProntaEntry,
  type EncomendaEntry,
  type Tier,
} from '../../data/commerce'
import { buildShopCandidates } from '../../data/commerce-candidates'
import { setShopRoll, useAcoesLoja, useLoja } from '../../data/commerce-store'
import { buyConsumivel, buyImplemento, buyTreasure, buyWeapon, heroOuro, type PurchaseResult } from '../../data/purchase'
import { tipoImplementoPeloId } from '../../data/implementos'
import { docField } from '../ficha/hero-model'
import { useSelectedCreature } from '../../data/selected-creature-store'
import { TipProvider, TipHover } from '../ficha/tooltips'
import { ItemFigura, useItemFigura, ITEM_CARD_CSS, esc, ItemHover, docTier, docImageUrl } from '../item-card'
import { useAssetIndex, resolveAsset, assetUrl } from '../../data/assets'
import { emblemasDoLugar } from '../../data/emblemas'
import { EmblemaImg } from './Emblema'
import { formatMoeda } from '../../data/moeda'
import { BotaoMural } from '../sessao/BotaoMural'

// Ficha de Localização do compêndio (issue #66). Substitui o markdown genérico
// (DocView) por uma ficha com abas Detalhes/Comércio/Hexploração na linguagem
// visual do design (mono kicker, borda/clip cortado, aba ativa com underline
// accent — mesmo padrão dos grupoTabs/npcTabs). Comércio e Hexploração são
// fundação das próximas issues de hexcrawl (#72 loja, #67 mapa), aqui só
// scaffolding.

/** Categoria que dispara esta ficha. `doc.type` espelha `frontmatter.categoria`
 *  (extractor/parse-doc.mjs:57), então checar `type` é checar a categoria. */
export const LOCATION_CATEGORY = 'Localização'

export function isLocation(doc: VaultDoc): boolean {
  return doc.type === LOCATION_CATEGORY
}

/** clip-path de canto cortado do design (mesmo polígono de .type-card/.doc-hero). */
function clip(n: number): NonNullable<CSSProperties['clipPath']> {
  return `polygon(0 0,calc(100% - ${n}px) 0,100% ${n}px,100% 100%,${n}px 100%,0 calc(100% - ${n}px))`
}

// ─────────────────────────── Aba Detalhes ───────────────────────────

/** Campos da aba Detalhes, na ordem de exibição (fonte de verdade do schema
 *  da ficha — os rótulos são declarados aqui, nunca inventados no render).
 *  `text` lê frontmatter[key] com fallback para `locationBody[fallback]`
 *  (o template da vault escreve a prosa dentro de um callout do body — o
 *  FM tem placeholder vazio, o parser popula `locationBody`). Campos
 *  ausentes/vazios são omitidos. */
type DetailField = { kind: 'text'; label: string; key: string; fallback?: Exclude<keyof LocationBody, 'leaflet'> }

// Feedback do mestre: Tipo e Geolocalização NÃO entram nos detalhes (já aparecem
// no topo). Recursos viraram uma grade de mini-cards com imagem + tooltip
// (RecursosGrid), abaixo. Descrição/Aparência/População foram pedidos do mestre
// pra aparecerem no compêndio; hoje moram no body em callout e chegam por
// `locationBody`. Ordem: População (contexto rápido do lugar) → Descrição
// (o que é) → Aparência (como é visualmente) → resto.
const DETAIL_FIELDS: DetailField[] = [
  { kind: 'text', label: 'População', key: 'População', fallback: 'populacao' },
  { kind: 'text', label: 'Descrição', key: 'Descrição', fallback: 'descricao' },
  { kind: 'text', label: 'Aparência do Local', key: 'Aparência_do_Local', fallback: 'aparencia' },
  // #519: a prosa destes três também vive nos callouts (template POA 1987)
  { kind: 'text', label: 'Contexto', key: 'Contexto', fallback: 'contexto' },
  { kind: 'text', label: 'Organizações Influentes', key: 'Organizações_Influentes', fallback: 'organizacoesInfluentes' },
  { kind: 'text', label: 'Acontecimento Recente', key: 'Acontecimento_Recente', fallback: 'acontecimentoRecente' },
]

/** Valor escalar exibível de um FM (string/número/boolean não-vazio) ou null. */
function fieldText(value: unknown): string | null {
  if (value == null) return null
  if (typeof value === 'string') return value.trim() === '' ? null : value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

/** Itens não-vazios da lista Recursos (wikilinks ou strings simples). */
function locationRecursos(doc: VaultDoc): string[] {
  const raw = doc.frontmatter['Recursos']
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is string => typeof r === 'string' && r.trim() !== '')
}

const HERO_STYLE: CSSProperties = {
  width: '100%',
  maxHeight: 340,
  objectFit: 'cover',
  display: 'block',
  border: '1px solid var(--line2)',
  clipPath: clip(14),
}

/** Bloco stacked: label em mono kicker em cima, prosa embaixo — usa toda a
 *  largura disponível em vez da tabela 2-colunas (a coluna de label reservava
 *  1/3 da tela do celular pra dizer "DESCRIÇÃO"). */
function DetailBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="local-field local-field-col">
      <span className="local-field-label">{label.toUpperCase()}</span>
      <div style={{ fontSize: 14, lineHeight: 1.6 }}>{children}</div>
    </section>
  )
}

/** Recurso sem nota no sistema (ex.: "Rubi", "Agricultura (Grãos)") — ícone
 *  genérico, já que não há carta pra mostrar. */
const RECURSO_ICON = '📦'

/** Mini-card de um recurso do lugar (feedback do mestre): quadrado com a imagem
 *  da coisa (arma/imbuição/tesouro), tooltip da carta como as armas mostram
 *  (ItemHover); recurso sem nota cai no ícone genérico + tooltip com o nome. */
function RecursoCard({ name, doc }: { name: string; doc: VaultDoc | undefined }) {
  const assets = useAssetIndex()
  const byName = doc && assets ? resolveAsset(assets, doc.basename) : null
  const img =
    doc && assets ? (docImageUrl(doc, docTier(doc), assets) ?? (byName ? assetUrl(byName) : null)) : null
  const square = (
    <FiguraZoom
      src={img}
      nome={reskinName(doc?.basename ?? name)}
      style={{
        width: 54,
        height: 54,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        background: 'var(--card)',
        border: '1px solid var(--line2)',
        clipPath: clip(9),
        fontSize: 24,
      }}
    >
      {img ? (
        <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        RECURSO_ICON
      )}
    </FiguraZoom>
  )
  const cell = (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, width: 72, cursor: 'default' }}>
      {square}
      <span
        style={{
          fontSize: 9.5,
          lineHeight: 1.15,
          textAlign: 'center',
          color: 'var(--muted)',
          overflow: 'hidden',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
        }}
      >
        {reskinName(name)}
      </span>
    </span>
  )
  // Card COMPACTO no hover (sem fullBody): mostra os campos do item (dano/mãos/
  // valor/propriedades) + a descrição curta. fullBody trazia também a PROSA do
  // corpo com uma tabela (shc-tbl) que REPETIA mãos/valor já mostrados em cima —
  // redundante no contexto de recurso da Localização. Feedback do mestre.
  return doc ? <ItemHover doc={doc}>{cell}</ItemHover> : <TipHover html={esc(reskinName(name))}>{cell}</TipHover>
}

/** Grade de recursos: resolve os wikilinks (arma/imbuição/foco/tesouro) pros
 *  docs e carrega as cartas; texto puro fica como recurso sem nota. */
function RecursosGrid({ recursos }: { recursos: string[] }) {
  const catalog = useCatalog()
  const items = useMemo(
    () =>
      recursos.map((raw) => {
        const inner = /\[\[([^\]]+)\]\]/.exec(raw)?.[1] ?? null
        if (inner) {
          const [target, alias] = inner.split('|')
          const res = catalog.resolve((target ?? '').trim())
          return { id: res.kind === 'doc' ? res.id : null, name: (alias ?? target ?? raw).trim() }
        }
        return { id: null as string | null, name: raw.trim() }
      }),
    [recursos, catalog],
  )
  const ids = useMemo(() => items.map((i) => i.id).filter((x): x is string => !!x), [items])
  const docs = useDocs(ids)
  if (!items.length) return null
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.12em', color: 'var(--muted)' }}>
        {`// RECURSOS · ${items.length}`}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {items.map((it, i) => (
          <RecursoCard key={i} name={it.name} doc={it.id ? docs?.get(it.id) : undefined} />
        ))}
      </div>
    </section>
  )
}

function DetalhesTab({ doc }: { doc: VaultDoc }) {
  const recursos = locationRecursos(doc)
  const blocks: ReactNode[] = []
  for (const field of DETAIL_FIELDS) {
    // FM primeiro (permite override manual); se vazio, cai no locationBody
    // parseado do callout do template. Nunca inventa — se as duas fontes
    // são vazias, o campo é omitido.
    const fmText = fieldText(doc.frontmatter[field.key])
    const bodyText = field.fallback ? doc.locationBody?.[field.fallback] ?? null : null
    const text = fmText ?? bodyText
    if (text != null && text !== '') {
      // Valor MULTILINHA (ex.: Influências como bullets `- [[Org]] …` do
      // template, report 2026-08-29) renderiza como markdown — mesma via do
      // LocaisInteresseTab (lista de verdade, wikilinks navegáveis); valor de
      // uma linha segue inline.
      blocks.push(
        <DetailBlock key={field.key} label={field.label}>
          {text.includes('\n') ? (
            <MarkdownBody doc={{ ...doc, body: text }} />
          ) : (
            <InlineFieldValue value={text} />
          )}
        </DetailBlock>,
      )
    }
  }
  const vazio = !blocks.length && !recursos.length
  return (
    <TipProvider>
      <style>{ITEM_CARD_CSS}</style>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {blocks.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>{blocks}</div>
        ) : null}
        {recursos.length ? <RecursosGrid recursos={recursos} /> : null}
        {vazio ? <EmptyPanel>{'// SEM DETALHES REGISTRADOS'}</EmptyPanel> : null}
      </div>
    </TipProvider>
  )
}

// ───────────────────── Comércio / Hexploração (scaffold) ─────────────────────

/** Empty state sóbrio na linguagem do design (mono, borda tracejada, muted). */
function EmptyPanel({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div
      style={{
        padding: 50,
        textAlign: 'center',
        background: 'var(--panel)',
        border: '1px dashed var(--line2)',
        fontFamily: 'var(--mono)',
        fontSize: 12,
        letterSpacing: '.12em',
        color: 'var(--muted)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        clipPath: clip(14),
      }}
    >
      <div>{children}</div>
      {note ? <div style={{ fontSize: 11, letterSpacing: '.06em', opacity: 0.8 }}>{note}</div> : null}
    </div>
  )
}

// ─────────────────────────── Aba Comércio (loja) ───────────────────────────

const HEROIS_FOLDER = 'Sistema/Criaturas/Heróis'

/** Herói disponível pro seletor de compra: entry (vault/local) + doc carregado
 *  (para ler/escrever o Inventario). */
export interface HeroOption {
  entry: IndexDocEntry
  doc: VaultDoc | undefined
}

/** Carrega os heróis disponíveis (pasta de Heróis da vault + heróis locais)
 *  para o seletor de compra. Espelha o useFolderDocs das telas de criatura,
 *  reduzido ao que a loja precisa (id/nome/doc). */
export function useHeroOptions(): HeroOption[] {
  const catalog = useCatalog()
  const version = useLocalStoreVersion()
  const node = catalog.folderByPath.get(HEROIS_FOLDER)
  const vaultEntries = useMemo(
    () => (node ? node.docs.filter((d) => d.basename !== node.name) : []),
    [node],
  )
  const localEntries = useMemo(() => localEntriesOfKind('Heroi'), [version])
  const [vaultDocs, setVaultDocs] = useState<Map<string, VaultDoc>>()

  useEffect(() => {
    if (!vaultEntries.length) return
    let alive = true
    Promise.all(vaultEntries.map((e) => loadDoc(e.id).catch(() => null))).then((loaded) => {
      if (!alive) return
      const byId = new Map<string, VaultDoc>()
      for (const d of loaded) if (d) byId.set(d.id, d)
      setVaultDocs(byId)
    })
    return () => {
      alive = false
    }
  }, [vaultEntries])

  return useMemo(() => {
    const out: HeroOption[] = []
    for (const e of vaultEntries) out.push({ entry: e, doc: vaultDocs?.get(e.id) })
    for (const e of localEntries) out.push({ entry: e, doc: getLocalDoc(e.id) })
    return out
    // vaultDocs muda quando os docs chegam; version cobre os locais.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultEntries, vaultDocs, localEntries, version])
}

/** Sufixo do tier no nome do item — "(A)"/"(E)"/"(M)". */
const tierLabel = (tier: Tier): string => `(${TIER_MEDAL_LETTER[tier]})`
const TIER_MEDAL_LETTER: Record<Tier, string> = { A: 'A', E: 'E', M: 'M' }


/** Ícone de COMPRAR com tooltip (formato do app). */
function BuyButton({ label, preco, canBuy, onBuy }: { label: string; preco: number; canBuy: boolean; onBuy: () => void }) {
  const html = canBuy
    ? `<div class="dv-tooltip-head-row">Comprar</div>${esc(reskinName(label))} · ${esc(formatMoeda(preco))}`
    : 'Ouro insuficiente ou nenhum herói selecionado'
  return (
    <TipHover html={html}>
      <button
        onClick={canBuy ? onBuy : undefined}
        disabled={!canBuy}
        aria-label={`Comprar ${label}`}
        style={{
          flex: 'none',
          width: 34,
          height: 30,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          background: canBuy ? 'color-mix(in srgb,var(--accent) 14%,transparent)' : 'transparent',
          border: `1px solid ${canBuy ? 'color-mix(in srgb,var(--accent) 45%,transparent)' : 'var(--line2)'}`,
          color: canBuy ? 'var(--accent)' : 'var(--muted)',
          clipPath: clip(5),
          cursor: canBuy ? 'pointer' : 'not-allowed',
          opacity: canBuy ? 1 : 0.5,
        }}
      >
        🛒
      </button>
    </TipHover>
  )
}

/** Linha da PRONTA ENTREGA em 2 linhas: figura à esquerda; linha 1 nome+categoria,
 *  linha 2 qtd/preço + comprar. Hover na figura mostra a(s) carta(s) do item. */
function ProntaRow({
  entry,
  docsById,
  canBuy,
  onBuy,
}: {
  entry: ProntaEntry
  docsById: Map<string, VaultDoc>
  canBuy: boolean
  onBuy: () => void
}) {
  const { img, seloImg, cardHtml } = useItemFigura(entry, docsById)
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 4px', borderBottom: '1px solid var(--line)' }}>
      <TipHover html={cardHtml}>
        <ItemFigura img={img} seloImg={seloImg} tier={entry.tier} nome={reskinName(entry.label)} />
      </TipHover>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontWeight: 600, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {reskinName(entry.label)} <span style={{ color: 'var(--muted)', fontWeight: 700 }}>{tierLabel(entry.tier)}</span>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--muted)' }}>×{entry.quantidade}</span>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}>{formatMoeda(entry.preco)}</span>
        </div>
      </div>
      <BuyButton label={entry.label} preco={entry.preco} canBuy={canBuy} onBuy={onBuy} />
    </div>
  )
}

/** Linha da ENCOMENDA (GM), 2 linhas sem comprar; hover mostra a carta. */
function EncomendaRow({ entry, docsById }: { entry: EncomendaEntry; docsById: Map<string, VaultDoc> }) {
  const { img, seloImg, cardHtml } = useItemFigura(entry, docsById)
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 4px', borderBottom: '1px solid var(--line)' }}>
      <TipHover html={cardHtml}>
        <ItemFigura img={img} seloImg={seloImg} tier={entry.tier} nome={reskinName(entry.label)} />
      </TipHover>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {reskinName(entry.label)} <span style={{ color: 'var(--muted)', fontWeight: 700 }}>{tierLabel(entry.tier)}</span>
        </span>
        <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--muted)' }}>{formatMoeda(entry.preco)}</span>
      </div>
    </div>
  )
}


/** Caixa (painel cortado) que envolve uma lista da loja. */
const LIST_BOX: CSSProperties = {
  padding: '10px 16px',
  background: 'var(--panel)',
  border: '1px solid var(--line2)',
  clipPath: clip(14),
}

/** Categoria da entrada p/ as abas: poção (consumível), arma (combo/obra-prima de
 *  arma) ou equipamento (o resto). Usa `isPocao` OU o path /Consumíveis/ (robusto
 *  contra rolagens antigas sem a flag). */
type ShopCat = 'armas' | 'equip' | 'pocoes'
function entryCat(e: { key: string; armaTarget?: string; isPocao?: boolean }): ShopCat {
  if (e.isPocao || e.key.includes('/Consumíveis/')) return 'pocoes'
  if (e.armaTarget) return 'armas'
  return 'equip'
}

/** Toggle pequeno do modo (Pronta / Encomenda) — SÓ o GM vê/alterna. */
function ModeBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      style={{
        fontFamily: 'var(--mono)',
        fontSize: 8.5,
        letterSpacing: '.04em',
        padding: '3px 7px',
        borderRadius: 4,
        cursor: 'pointer',
        color: active ? 'var(--panel)' : 'var(--muted)',
        background: active ? 'var(--accent)' : 'transparent',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--line2)'}`,
      }}
    >
      {children}
    </button>
  )
}

/** Loja fora do alcance (gate do comércio) — pra quem abre a loja por fora da
 *  ficha (sidebar DETALHES). O motivo é o mesmo title da aba desabilitada. */
export function ComercioFechado() {
  return (
    <div data-comercio-fechado="">
      <EmptyPanel note={COMERCIO_DISABLED_NOTE}>{'// COMÉRCIO FECHADO'}</EmptyPanel>
    </div>
  )
}

/** Botão de ação do GM na loja (RE-ROLAR / TRAVAR / ABRIR PROS JOGADORES) —
 *  o estilo accent pequeno que era do RE-ROLAR. */
function GmBtn({
  onClick,
  disabled,
  pressed,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      style={{
        fontFamily: 'var(--mono)',
        fontSize: 8.5,
        letterSpacing: '.04em',
        padding: '3px 8px',
        borderRadius: 4,
        cursor: disabled ? 'not-allowed' : 'pointer',
        color: pressed ? 'var(--panel)' : 'var(--accent)',
        background: pressed ? 'var(--accent)' : 'color-mix(in srgb,var(--accent) 14%,transparent)',
        border: '1px solid color-mix(in srgb,var(--accent) 45%,transparent)',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  )
}

/** Botão de sub-aba da loja (EQUIPAMENTOS / POÇÕES). */
function SubTabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      style={{
        padding: '8px 10px',
        background: active ? 'color-mix(in srgb,var(--accent) 7%,transparent)' : 'transparent',
        border: 'none',
        borderBottom: `2px solid ${active ? 'var(--accent)' : 'transparent'}`,
        fontFamily: 'var(--mono)',
        fontSize: 10.5,
        letterSpacing: '.04em',
        color: active ? 'var(--accent)' : 'var(--muted)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  )
}

export function ComercioTab({ doc, defaultHeroId }: { doc: VaultDoc; defaultHeroId?: string }) {
  const catalog = useCatalog()
  const { mestre, disponibilidade } = useSettings()
  // Loja da MESA × do aparelho: o store decide (commerce-store.useLoja) — na
  // sala viva todos veem o estoque que o mestre publicou.
  const loja = useLoja(doc.id)
  const shop = loja.shop
  const acoes = useAcoesLoja(doc.id)
  const heroes = useHeroOptions()
  // Pedido do mestre (2026-09-07b): ver o comércio "o tempo todo", mesmo sem
  // estar lá — um ponto de interesse mostra a LOJA DO BAIRRO que o contém; a
  // cidade (Modo Mestre) empilha as lojas de todos os bairros.
  const rel = useAtlasRelations(doc)
  const docsRel = useDocs(useMemo(() => [...rel.children, ...rel.crumbs.map((c) => c.id)], [rel]))
  // #89: na sidebar, o comprador default = herói selecionado (se for opção).
  const selectedCreatureId = useSelectedCreature()
  // Comprador = herói selecionado globalmente (topo direito). Sem seletor aqui.
  const buyerId = selectedCreatureId ?? defaultHeroId ?? ''
  const [aviso, setAviso] = useState<string | null>(null)
  const [subTab, setSubTab] = useState<ShopCat>('armas')
  const [mode, setMode] = useState<'pronta' | 'encomenda'>('pronta')

  // Tipo de local efetivo = o do lugar AGORA (tag `Comércio:` ou subcategoria).
  // Não o guardado na rolagem: a Iluminada salva como Capital seguiria rolando
  // como Capital no RE-ROLAR mesmo depois da tag (2026-11-23).
  const localType: LocalType | null = localTypeOfDoc(doc)
  // PREÇO POR BAIRRO (2026-09-07): a linha da régua do mundo pode multiplicar o
  // preço (POA: 0,7 periferia · 1,5 nobre); a fantasia não declara → 1.
  const precoMult = localType ? (matrizDoContexto(activeContextoDef())?.precos[localType] ?? 1) : 1

  // Candidatos da loja (#93): TODOS os tesouros simples + combos das ARMAS
  // TÍPICAS × imbuições + obra-primas + poções, montados do catálogo. Carrega os
  // docs necessários uma vez; guarda os das armas p/ a miniatura.
  const recursos = useMemo(() => locationRecursos(doc), [doc])
  const [built, setBuilt] = useState<ReturnType<typeof buildShopCandidates> | null>(null)
  const [docsById, setDocsById] = useState<Map<string, VaultDoc>>(new Map())
  useEffect(() => {
    const tesIds: string[] = []
    const imbIds: string[] = []
    const qualIds: string[] = []
    const pocIds: string[] = []
    // Bases de armadura/escudo → "<base> Obra-prima" em qualquer cidade (#341).
    // "Sem Armadura"/"Sem Escudo" ficam de fora (não há obra-prima do nada).
    const armaduraIds: string[] = []
    const escudoIds: string[] = []
    for (const e of catalog.content) {
      const id = e.id
      if (id.includes('/Tesouros/Equipamentos/') || id.includes('/Tesouros/Implementos/')) tesIds.push(id)
      else if (id.includes('/Imbuições e Qualidade/Imbuições/')) imbIds.push(id)
      else if (id.includes('/Imbuições e Qualidade/Qualidade/')) qualIds.push(id)
      else if (id.includes('/Tesouros/Consumíveis/')) pocIds.push(id)
      else if (id.includes('/Equipamento/Armaduras/') && e.subtype === 'Armadura' && e.basename && !/^Sem /.test(e.basename))
        armaduraIds.push(id)
      else if (id.includes('/Equipamento/Escudos/') && e.subtype === 'Escudo' && e.basename && !/^Sem /.test(e.basename))
        escudoIds.push(id)
    }
    // #341: TODAS as armas vendáveis (fora especiais/naturais, que só vêm por
    // habilidade). A nota "Disponibilidade de Tesouros" prevê armas INCOMUNS com %
    // reduzido — então não são mais gateadas pelos Recursos; a tipicidade (∈
    // Recursos) é decidida dentro do buildShopCandidates.
    const armaIds: string[] = []
    for (const e of catalog.content) {
      if (!e.id.startsWith('Sistema/Equipamento/Armas/') || e.subtype !== 'Arma') continue
      // Quem é mercadoria mora no registro (grupos sem loja + "Ataque
      // Desarmado", mãos 0, do report 2026-09-07).
      if (armaEhMercadoria(e.grupo, e.maos)) armaIds.push(e.id)
    }
    const load = (arr: string[]) =>
      Promise.all(arr.map((id) => loadDoc(id).catch(() => null))).then((ds) =>
        ds.filter((d): d is VaultDoc => d != null),
      )
    let alive = true
    Promise.all([
      load(tesIds),
      load(imbIds),
      load(qualIds),
      load(pocIds),
      load(armaIds),
      load(armaduraIds),
      load(escudoIds),
    ]).then(([tesourosSimples, imbuicoes, qualidades, pocoes, armas, armaduras, escudos]) => {
      if (!alive) return
      const all = [...tesourosSimples, ...imbuicoes, ...qualidades, ...pocoes, ...armas, ...armaduras, ...escudos]
      setDocsById(new Map(all.map((d) => [d.id, d])))
      setBuilt(
        buildShopCandidates({ recursos, tesourosSimples, imbuicoes, qualidades, pocoes, armas, armaduras, escudos }),
      )
    })
    return () => {
      alive = false
    }
  }, [recursos, catalog])

  const selectedHero = heroes.find((h) => h.entry.id === buyerId)
  const ouro = selectedHero ? heroOuro(selectedHero.entry.id, selectedHero.doc) : null

  // AUTO-ABRE a loja na 1ª visita (sem depender do Modo Mestre). Roda uma vez:
  // quando `shop` passa a existir o efeito vira no-op. O GM re-rola/trava. Na
  // MESA só o mestre rola (a prévia dele); o jogador espera o mestre abrir.
  const autoRolar = loja.autoRolar
  useEffect(() => {
    if (shop || !autoRolar || !localType || !built) return
    setShopRoll(
      doc.id,
      rollShop2(built.candidates, built.pocoes, localType, disponibilidade, DEFAULT_ENCOMENDA_MATRIX, Math.random, precoMult),
      localType,
    )
  }, [shop, autoRolar, localType, built, disponibilidade, doc.id, precoMult])
  const [gravando, setGravando] = useState(false)
  /** Ação da loja que pode ir ao servidor: trava os botões e mostra o erro. */
  const executar = (acao: () => Promise<void>, falha: string) => {
    setAviso(null)
    setGravando(true)
    acao()
      .catch((err: unknown) => setAviso(`${falha}: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => setGravando(false))
  }

  // Locais sem regra de disponibilidade (Ponto de Interesse/Região/Nação) não
  // têm loja de tesouros — mostra o empty state honesto, com os RÓTULOS do
  // mundo ativo quando o Contexto define a régua (Boca de Bairro etc.).
  if (!localType) {
    const rotulos = matrizDoContexto(activeContextoDef())?.rotulos
    const tipos = rotulos
      ? [rotulos['Pequena Cidade'], rotulos['Grande Cidade'], rotulos['Capital']].join(', ')
      : 'Pequena Cidade, Grande Cidade, Capital'
    if (docsRel) {
      // cidade/região: lojas dos filhos com régua, empilhadas (só o mestre — é
      // a visão "tudo que a cidade vende"; o jogador compra onde está)
      const filhos = rel.children.map((id) => docsRel.get(id)).filter((d): d is VaultDoc => !!d && !!localTypeOfDoc(d))
      if (mestre && filhos.length) {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.12em', color: 'var(--muted)' }}>
              {`// LOJAS DOS ${filhos.length} LUGARES COM COMÉRCIO ABAIXO DE ${reskinName(doc.basename).toUpperCase()}`}
            </div>
            {filhos.map((f) => (
              <details key={f.id} style={{ border: '1px solid var(--line2)', padding: '6px 12px' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
                  {reskinName(f.basename)}{' '}
                  <span style={{ color: 'var(--muted)', fontFamily: 'var(--mono)', fontSize: 10.5 }}>
                    {rotulos?.[localTypeOfDoc(f)!] ?? localTypeOfDoc(f)}
                  </span>
                </summary>
                <div style={{ marginTop: 8 }}>
                  <ComercioTab doc={f} defaultHeroId={defaultHeroId} />
                </div>
              </details>
            ))}
          </div>
        )
      }
      // ponto de interesse: a loja do bairro que o contém (o comércio da rua)
      for (let i = rel.crumbs.length - 1; i >= 0; i--) {
        const anc = docsRel.get(rel.crumbs[i]!.id)
        if (anc && localTypeOfDoc(anc)) {
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.12em', color: 'var(--muted)' }}>
                {`// LOJA DO BAIRRO — ${reskinName(anc.basename).toUpperCase()}`}
              </div>
              <ComercioTab doc={anc} defaultHeroId={defaultHeroId} />
            </div>
          )
        }
      }
    }
    return (
      <EmptyPanel note={`Só locais com comércio marcado (${tipos}) têm disponibilidade de tesouros na régua do mundo.`}>
        {'// SEM COMÉRCIO DE TESOUROS'}
      </EmptyPanel>
    )
  }

  const doRoll = () => {
    if (!built) return
    const rolled = rollShop2(built.candidates, built.pocoes, localType, disponibilidade, DEFAULT_ENCOMENDA_MATRIX, Math.random, precoMult)
    executar(() => acoes.rolar(rolled, localType), 'não deu pra rolar a loja')
  }

  const comprar = (entry: ProntaEntry) => {
    if (!selectedHero) {
      setAviso('Escolha um herói para comprar.')
      return
    }
    const hid = selectedHero.entry.id
    const hdoc = selectedHero.doc
    // O lado do HERÓI (ouro + item, no aparelho). O lado do ESTOQUE (local ou
    // da mesa) é do store: acoes.comprar só chama isto depois que a loja
    // aceitou a unidade.
    const efetuar = (): PurchaseResult => {
      const pb = entry.propriedadeBase ?? ''
      // Poção → Consumíveis (soma quantidade), não Tesouros.
      if (entry.isPocao) return buyConsumivel(hid, hdoc, entry.nome, entry.tier, entry.preco)
      // Implemento com foco (Broche Artístico da Repetição) → linha própria em
      // Inventario.Implementos (como arma com imbuição).
      if (entry.implTarget) {
        const nomeDe = (id: string | undefined) =>
          id ? (catalog.entryById.get(id)?.basename ?? id.split('/').pop() ?? id) : null
        return buyImplemento(
          hid,
          hdoc,
          { nome: nomeDe(entry.implTarget)!, foco: nomeDe(entry.imbTarget), tier: entry.tier },
          entry.preco,
        )
      }
      // #299: combo arma×imbuição/obra-prima é ARMA → Armas.Lista.
      if (entry.armaTarget) {
        const armaId = entry.armaTarget
        const idxEntry = catalog.entryById.get(armaId)
        const armaBasename = idxEntry?.basename ?? armaId.split('/').pop() ?? armaId
        return buyWeapon(
          hid,
          hdoc,
          {
            armaBasename,
            grupo: idxEntry?.grupo,
            propriedades: docField(docsById.get(armaId), 'propriedades'),
            tier: entry.tier,
            propriedadeBase: entry.propriedadeBase,
          },
          entry.preco,
        )
      }
      // Armadura/Escudo/Broquel obra-prima → vão pros TESOUROS como peça NÃO
      // EQUIPADA (o herói equipa depois pelo botão "Equipar" no inventário). O
      // nome do tesouro é a BASE (thumbBasename, ex. "Armadura Leve"), que resolve
      // pro doc da peça — o inventário reconhece que é equipável.
      if (
        (pb === 'Armadura Obra-prima' || pb === 'Escudo Obra-prima' || pb === 'Broquel Obra-prima') &&
        entry.thumbBasename
      ) {
        return buyTreasure(hid, hdoc, entry.thumbBasename, entry.tier, entry.preco)
      }
      // Implemento fundamental SEM foco → também linha de Inventario.Implementos.
      if (tipoImplementoPeloId(entry.key) === 'fundamental') {
        return buyImplemento(hid, hdoc, { nome: entry.nome, foco: null, tier: entry.tier }, entry.preco)
      }
      // Demais tesouros (equipamentos/ferramenta obra-prima). Rótulo diferente da
      // nota = o item leva uma escolha (Ferramenta Obra-prima de <Perícia>).
      return buyTreasure(hid, hdoc, entry.nome, entry.tier, entry.preco, entry.label !== entry.nome ? entry.label : undefined)
    }
    setAviso(null)
    setGravando(true)
    acoes
      .comprar(entry, hid, efetuar, () => heroOuro(hid, hdoc))
      .then(
        (r) =>
          setAviso(
            r.ok
              ? `Comprado: ${reskinName(entry.label)} (${TIER_COLUNA[entry.tier]}). Saldo: ${formatMoeda(r.ouroRestante)}.`
              : 'Saldo insuficiente.',
          ),
        (err: unknown) => setAviso(`não deu pra comprar: ${err instanceof Error ? err.message : String(err)}`),
      )
      .finally(() => setGravando(false))
  }

  // Report 2026-09-08: lojas ROLADAS antes do filtro de armas sem mão
  // ("Ataque Desarmado", mãos 0) ficaram salvas por local — o filtro também
  // vale na LEITURA, senão o combo velho segue na vitrine até re-rolar.
  // Rolagens ANTIGAS ainda podem ter o Foco avulso (antes de virar
  // implemento+foco, vault 2026-10-21) — some na leitura até re-rolar.
  const vendavel = (e: { key: string; armaTarget?: string; implTarget?: string }) =>
    (!e.armaTarget || catalog.entryById.get(e.armaTarget)?.maos !== 0) &&
    (!!e.implTarget || !/\/Tesouros\/Implementos\/Focos\//.test(e.key))
  const pronta = (shop?.pronta ?? []).filter(vendavel)
  const encomenda = (shop?.encomenda ?? []).filter(vendavel)
  // Jogador fica travado em pronta entrega; só o GM alterna p/ encomenda. Poção
  // é sempre pronta entrega (sem encomenda).
  const effMode: 'pronta' | 'encomenda' = mestre && subTab !== 'pocoes' ? mode : 'pronta'
  const byPreco = (a: { preco: number }, b: { preco: number }) => a.preco - b.preco
  const prontaDe = (cat: ShopCat) => pronta.filter((e) => entryCat(e) === cat).sort(byPreco)
  const encomendaDe = (cat: ShopCat) => encomenda.filter((e) => entryCat(e) === cat).sort(byPreco)
  const prontaTab = prontaDe(subTab)
  const encomendaTab = encomendaDe(subTab)

  // roda do mouse rola as sub-abas de lado (pedido 2026-08-15)
  const shopTabsRef = useRef<HTMLDivElement>(null)
  useWheelScrollX(shopTabsRef)
  return (
    <TipProvider>
      <style>{ITEM_CARD_CSS}</style>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Controles do GM (Modo Mestre) em UMA linha acima das abas: RE-ROLAR à
          esquerda; PRONTA/ENCOMENDA à direita. Sem cabeçalho de loja/herói/saldo
          (o tipo já está no topo; as moedas ficam na topbar). Jogador não vê nada. */}
      {mestre ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <GmBtn onClick={doRoll} disabled={!built || gravando || !!shop?.travada}>
            {shop ? 'RE-ROLAR' : 'ROLAR'}
          </GmBtn>
          {/* TRAVAR (E): fixa a rolagem — RE-ROLAR fica bloqueado até destravar. */}
          {shop ? (
            <GmBtn
              onClick={() => executar(() => acoes.travar(!shop.travada), 'não deu pra travar a loja')}
              disabled={gravando}
              pressed={shop.travada}
            >
              {shop.travada ? 'DESTRAVAR' : 'TRAVAR'}
            </GmBtn>
          ) : null}
          {/* MESA: a prévia do mestre só vira a loja dos jogadores quando ele abre. */}
          {loja.previa ? (
            <GmBtn onClick={() => executar(() => acoes.abrirNaMesa(), 'não deu pra abrir a loja na mesa')} disabled={!shop || gravando}>
              ABRIR PROS JOGADORES
            </GmBtn>
          ) : null}
          {/* 📌 MURAL (2026-12): mostra ESTA loja pros jogadores no mural da
              sessão (abre a prévia antes, se precisar). O botão some fora da
              sala / pra quem não é o mestre — a regra é do BotaoMural. */}
          {shop ? <BotaoMural loja={doc.id} legenda={reskinName(doc.basename)} antes={acoes.garantirNaMesa} /> : null}
          <span style={{ flex: 1 }} />
          {shop && subTab !== 'pocoes' ? (
            <>
              <ModeBtn active={effMode === 'pronta'} onClick={() => setMode('pronta')}>PRONTA</ModeBtn>
              <ModeBtn active={effMode === 'encomenda'} onClick={() => setMode('encomenda')}>ENCOMENDA</ModeBtn>
            </>
          ) : null}
        </div>
      ) : null}
      {mestre && loja.fonte === 'mesa' ? (
        <div data-loja-mesa={loja.publicada ? 'aberta' : 'previa'} style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.1em', color: 'var(--muted)' }}>
          {loja.publicada ? '// ABERTA PROS JOGADORES DA MESA' : '// PRÉVIA — OS JOGADORES AINDA NÃO VEEM ESTA LOJA'}
        </div>
      ) : null}

      {/* PREÇO POR BAIRRO (2026-09-07): a régua do mundo pode multiplicar o
          preço nesta linha — mostra o fator com o rótulo do mundo. */}
      {shop && precoMult !== 1 ? (
        <div
          data-preco-bairro={precoMult}
          style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--muted)', padding: '4px 0' }}
        >
          {`// PREÇOS DO BAIRRO ×${precoMult.toLocaleString('pt-BR')} (${matrizDoContexto(activeContextoDef())?.rotulos[localType] ?? localType})`}
        </div>
      ) : null}

      {/* Sub-abas ARMAS | EQUIPAMENTOS | POÇÕES. */}
      {shop ? (
        <div ref={shopTabsRef} role="tablist" className="tabs-scroll" style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--line)' }}>
          <SubTabBtn active={subTab === 'armas'} onClick={() => setSubTab('armas')}>ARMAS</SubTabBtn>
          <SubTabBtn active={subTab === 'equip'} onClick={() => setSubTab('equip')}>EQUIPAMENTOS</SubTabBtn>
          <SubTabBtn active={subTab === 'pocoes'} onClick={() => setSubTab('pocoes')}>{reskinText('Poções').toUpperCase()}</SubTabBtn>
        </div>
      ) : null}

      {!shop ? (
        <EmptyPanel
          note={
            mestre
              ? 'Role a disponibilidade para montar a loja.'
              : 'O mestre ainda não abriu a loja deste lugar.'
          }
        >
          {'// LOJA FECHADA'}
        </EmptyPanel>
      ) : effMode === 'encomenda' ? (
        // ENCOMENDA (GM): disponível sob pedido — só referência, sem compra.
        <div style={{ ...LIST_BOX, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span
            style={{
              fontFamily: 'var(--mono)',
              fontSize: 10,
              letterSpacing: '.1em',
              color: 'var(--muted)',
              paddingBottom: 4,
            }}
          >
            DISPONÍVEL POR ENCOMENDA · {encomendaTab.length}
          </span>
          {encomendaTab.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              Nada disponível por encomenda desta vez.
            </span>
          ) : (
            encomendaTab.map((e) => <EncomendaRow key={e.key + e.tier} entry={e} docsById={docsById} />)
          )}
          {subTab === 'armas' ? (
            <span style={{ fontSize: 11, color: 'var(--muted)', paddingTop: 6, lineHeight: 1.4 }}>
              Armas fora da região podem ser encomendadas sob consulta (não listadas).
            </span>
          ) : null}
        </div>
      ) : prontaTab.length === 0 ? (
        <EmptyPanel note="A rolagem não trouxe nada pronto desta vez.">{'// SEM ESTOQUE'}</EmptyPanel>
      ) : (
        <div style={LIST_BOX}>
          {prontaTab.map((e) => (
            <ProntaRow
              key={e.key + e.tier}
              entry={e}
              docsById={docsById}
              canBuy={!!selectedHero && (ouro ?? 0) >= e.preco && !gravando}
              onBuy={() => comprar(e)}
            />
          ))}
        </div>
      )}

      {aviso ? (
        <div
          role="status"
          style={{
            fontFamily: 'var(--mono)',
            fontSize: 11,
            letterSpacing: '.04em',
            color: 'var(--muted)',
          }}
        >
          {aviso}
        </div>
      ) : null}
      </div>
    </TipProvider>
  )
}

// ─────────────────────── Aba Locais de Interesse ───────────────────────

/** Aba de LOCAIS DE INTERESSE: renderiza o markdown do callout
 *  `[!info] Distritos e Locais de Interesse` (parseado no extractor e
 *  guardado em `doc.locationBody.locaisInteresse`). Reusa o pipeline
 *  markdown do compêndio via doc sintético — mantém wikilinks navegáveis,
 *  ícones supercharged e o estilo do resto do app. */
function LocaisInteresseTab({ doc }: { doc: VaultDoc }) {
  const raw = doc.locationBody?.locaisInteresse ?? null
  if (!raw) return <EmptyPanel>{'// SEM DISTRITOS OU LOCAIS DE INTERESSE'}</EmptyPanel>
  const synthetic: VaultDoc = { ...doc, body: raw }
  return <MarkdownBody doc={synthetic} />
}

/** Aba HEXPLORAÇÃO (issue #67) — autoria do mapa de hexcrawl da região. Quando
 *  a região tem um mapa configurado (region-maps.ts) mas ainda não há hex
 *  mapeado, mostra o CTA "Adicionar Hexploração" (que abre o editor); com
 *  mapeamentos, abre o editor direto. O editor gere o próprio estado
 *  (hexmap-store) — aqui só o gate do onboarding. */
function HexploracaoTab({ doc }: { doc: VaultDoc }) {
  const region = regionMapForDoc(doc)
  const [aberto, setAberto] = useState(false)
  // region é garantido não-nulo (a aba só habilita se locationHasHexMap(doc)),
  // mas o guard mantém o componente honesto sobre a fonte de verdade.
  if (!region) return <EmptyPanel>{'// SEM MAPA DE HEXCRAWL'}</EmptyPanel>

  const jaTemMapa = getHexMapState(region.regionId).cells.length > 0
  if (jaTemMapa || aberto) return <HexMapEditor region={region} />

  return (
    <EmptyPanel note="Marque os hexes do mapa desta região com as Localizações do Atlas.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
        <div>{'// HEXPLORAÇÃO'}</div>
        <button
          onClick={() => setAberto(true)}
          style={{
            fontFamily: 'var(--mono)',
            fontSize: 11,
            letterSpacing: '.16em',
            color: 'var(--accent)',
            background: 'color-mix(in srgb,var(--accent) 12%,transparent)',
            border: '1px solid color-mix(in srgb,var(--accent) 40%,transparent)',
            padding: '9px 18px',
            clipPath: clip(6),
            cursor: 'pointer',
          }}
        >
          ADICIONAR HEXPLORAÇÃO
        </button>
      </div>
    </EmptyPanel>
  )
}

// ───────────────────────────── Abas ─────────────────────────────

interface LocTab {
  id: 'detalhes' | 'dentro' | 'mapa' | 'transporte' | 'comercio' | 'servicos' | 'bestiario' | 'locais-interesse' | 'hexploracao'
  label: string
  /** Predicado de habilitação; ausente = sempre habilitada. */
  enabled?: (doc: VaultDoc) => boolean
}

/** O lugar tem mapa próprio (bloco ```leaflet``` na nota). */
function temMapa(doc: VaultDoc): boolean {
  return !!doc.locationBody?.leaflet
}

/** Os DETALHES têm o que mostrar? Porto Alegre traz o template da vault com
 *  todos os campos vazios: a aba abria em "// SEM DETALHES REGISTRADOS" e era
 *  a primeira da fila (report 2026-09-10). Sem conteúdo, sem aba. */
export function temDetalhes(doc: VaultDoc): boolean {
  const campo = (f: DetailField) =>
    fieldText(doc.frontmatter[f.key]) ?? (f.fallback ? doc.locationBody?.[f.fallback] ?? null : null)
  return DETAIL_FIELDS.some((f) => {
    const v = campo(f)
    return v != null && v !== ''
  }) || locationRecursos(doc).length > 0
}

/** Este lugar é a CIDADE da malha de transportes do contexto (`transporte.cidade`)
 *  — é nele que a malha faz sentido sobre o mapa real. */
export function ehCidadeDaMalha(doc: VaultDoc): boolean {
  const cfg = activeContextoDef()?.transporte
  return !!cfg?.cidade && cfg.cidade === doc.basename && temMapa(doc)
}

/** A aba "Locais de Interesse" só faz sentido quando o doc TEM o callout
 *  `[!info] Distritos e Locais de Interesse` no body (parseado no extractor
 *  para `locationBody.locaisInteresse`). Regiões/Nações sem esse callout
 *  ficam com a aba desabilitada — não inventar conteúdo vazio. */
function hasLocaisInteresse(doc: VaultDoc): boolean {
  return !!doc.locationBody?.locaisInteresse
}

/** Issue #67: a Hexploração habilita numa Localização que ANCORA um mapa de
 *  hexcrawl — a nota-raiz de uma região com mapa configurado (region-maps.ts).
 *  Por ora só o Mundo Livre (a nota `Atlas/Mundo Livre/Mundo Livre` embute o
 *  asset real do mapa e a grade de exploracao.ts é calibrada sobre ele). A
 *  detecção é por id do doc (fonte de verdade única), sem heurística de string. */
export function locationHasHexMap(doc: VaultDoc): boolean {
  return regionMapForDoc(doc) != null
}

const HEX_DISABLED_NOTE =
  'Hexploração só é habilitada na nota-raiz de uma região com mapa de hexcrawl configurado (por ora, Mundo Livre).'

const LOCAIS_INTERESSE_DISABLED_NOTE =
  'Este lugar não tem distritos ou locais de interesse registrados no callout do body.'

// A ORDEM é a da fila de abas. O MAPA e o TRANSPORTE vêm primeiro (report
// 2026-09-10: na cidade, o mapa é a página — os Detalhes dela são um template
// vazio); nos outros lugares essas duas não existem e a fila começa nos
// Detalhes, como sempre. O rótulo de `dentro` vem do SUBTIPO dos filhos no
// plural — "Bairros" em Porto Alegre, "Pontos de Interesse" num bairro.
const LOCATION_TABS: LocTab[] = [
  { id: 'mapa', label: 'Mapa' },
  { id: 'transporte', label: 'Transporte' },
  { id: 'detalhes', label: 'Detalhes' },
  { id: 'dentro', label: 'Lugares' },
  { id: 'comercio', label: 'Comércio' },
  // SERVIÇOS (2026-09-07b): vitrine dos estabelecimentos (recursos do mundo);
  // rótulo vem do contexto (`recursos.ofertas.aba`); só existe em mundo com recursos.
  { id: 'servicos', label: 'Serviços' },
  // BESTIÁRIO (2026-09-12): o que se encontra aqui — só no Modo Mestre, e só
  // onde alguma criatura declara o lugar (ou um ancestral dele) no FM `Bairros`.
  { id: 'bestiario', label: 'Bestiário' },
  { id: 'locais-interesse', label: 'Locais de Interesse' },
  { id: 'hexploracao', label: 'Hexploração', enabled: locationHasHexMap },
]

const EMBLEMA_CABECALHO = 72

export function LocationSheet({
  doc,
  sidebar,
  embedded,
}: {
  doc: VaultDoc
  sidebar?: boolean
  embedded?: boolean
}) {
  // Aba escolhida; null = ainda a padrão. A PADRÃO é a primeira da fila que
  // este lugar tem — não uma fixa: a cidade não tem Detalhes (report
  // 2026-09-10) e abria em aba nenhuma.
  const [tab, setTab] = useState<LocTab['id'] | null>(null)
  const rel = useAtlasRelations(doc)
  // F7 (#347): gate do comércio pela parada atual — fonte única no
  // comercio-gate (mestre; grupo parado aqui pela trilha do aparelho OU da sala
  // viva; ponto de interesse pela loja do bairro; loja mostrada no mural).
  const { mestre } = useSettings()
  const catalogBestiario = useCatalog()
  const podeComerciarAqui = useComercioLiberado(doc.id)
  // Na sidebar de DETALHES (aberta do modo Exploração), a aba Hexploração não
  // faz sentido — já estamos na hexploração e o editor não cabe ali.
  const recursosCfg = activeContextoDef()?.recursos
  // Rótulo da aba dos lugares-filhos: o SUBTIPO PREDOMINANTE deles, no plural
  // (Porto Alegre tem 15 bairros e o Lago Guaíba → "Bairros"; um bairro tem só
  // pontos de interesse → "Pontos de Interesse"). Sem predominância clara fica
  // o "Lugares" do registro — nunca um rótulo inventado.
  // A régua olha TUDO que a lista mostra (a árvore inteira abaixo): na cidade
  // são 15 bairros e centenas de pontos de interesse dentro deles → "Pontos
  // de Interesse" (report 2026-09-10).
  const subtipoFilhos = useMemo(() => {
    const conta = new Map<string, number>()
    const todos = arvoreDeLugares(rel.children, rel.filhosDe)
    for (const { id } of todos) {
      const t = rel.subtypeOf(id)
      if (t !== '') conta.set(t, (conta.get(t) ?? 0) + 1)
    }
    const [maior] = [...conta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
    return maior && maior[1] > todos.length / 2 ? maior[0] : null
  }, [rel])
  // Criaturas que o FM `Bairros` põe aqui (ou num ancestral) — a aba só
  // aparece quando existe alguma, como as outras: nada de aba vazia.
  const temBestiario = useMemo(() => {
    const nome = doc.basename ?? doc.id.split('/').pop() ?? doc.id
    const escopos = escoposDoLugar(nome, rel.crumbs.map((c) => c.basename))
    return criaturasEm(catalogBestiario.docsByType.get('Criatura') ?? [], escopos).length > 0
  }, [doc, rel.crumbs, catalogBestiario])
  const tabs = LOCATION_TABS.filter(
    (t) =>
      (sidebar ? t.id !== 'hexploracao' : true) &&
      (t.id !== 'servicos' || !!recursosCfg) &&
      // sem filho, sem aba (não inventar lista vazia)
      (t.id !== 'dentro' || rel.children.length > 0) &&
      // MAPA e TRANSPORTE existem em pouquíssimos lugares do mundo (quem tem
      // bloco leaflet; a malha, só a cidade): nos outros 200 e tantos não
      // ficam nem desabilitados, somem — "este lugar não tem mapa" não é
      // informação que valha uma aba. Mesma régua pros DETALHES vazios e pros
      // LOCAIS DE INTERESSE sem callout; a HEXPLORAÇÃO só existe em mundo que
      // faz hexcrawl (report 2026-09-10).
      (t.id !== 'mapa' || temMapa(doc)) &&
      (t.id !== 'transporte' || ehCidadeDaMalha(doc)) &&
      (t.id !== 'detalhes' || temDetalhes(doc)) &&
      (t.id !== 'bestiario' || (mestre && temBestiario)) &&
      (t.id !== 'locais-interesse' || hasLocaisInteresse(doc)) &&
      (t.id !== 'hexploracao' || dentroDeRegiaoComHexcrawl(doc)),
  ).map((t) => {
    // F7 (#347): Comércio/Serviços gateados pela PARADA ATUAL do grupo — só a
    // posição libera a compra; mestre sempre pode. Informação do compêndio
    // segue aberta (só a AÇÃO é gateada). O `habilitada` sai aqui porque a aba
    // PADRÃO tem que ser a primeira ABERTA: com a fila começando numa
    // desabilitada, o conteúdo dela apareceria sem passar pelo gate.
    const habilitada =
      (t.enabled ? t.enabled(doc) : true) &&
      !((t.id === 'comercio' || t.id === 'servicos') && !podeComerciarAqui)
    if (t.id === 'servicos' && recursosCfg) return { ...t, habilitada, label: recursosCfg.ofertas.aba }
    if (t.id === 'dentro' && subtipoFilhos)
      return { ...t, habilitada, label: pluralPt(reskinText(subtipoFilhos)) }
    return { ...t, habilitada }
  })
  // Report 2026-08-29 (Porto Alegre): se a imagem-hero é a MESMA do bloco
  // leaflet, ela some — o MapaLocal logo abaixo já a mostra (com os pins);
  // duas cópias da mesma imagem só empurravam o conteúdo. Retrato próprio
  // (imagem distinta do mapa) continua aparecendo.
  const heroCandidate = doc.images.find((i) => i.from === 'body') ?? doc.images[0]
  const img =
    heroCandidate && heroCandidate.target === doc.locationBody?.leaflet?.image
      ? undefined
      : heroCandidate

  // A padrão é a primeira aba ABERTA que este lugar tem (não uma fixa, e nunca
  // uma desabilitada); sem aberta nenhuma, a primeira mesmo.
  const abaAtiva =
    (tab && tabs.some((t) => t.id === tab && t.habilitada) ? tab : undefined) ??
    tabs.find((t) => t.habilitada)?.id ??
    tabs[0]?.id ??
    'detalhes'

  const indiceAssets = useAssetIndex()
  const emblemas = useMemo(
    () =>
      emblemasDoLugar(
        indiceAssets,
        doc.basename,
        doc.subtype ?? undefined,
        rel.crumbs.map((c) => ({ basename: c.basename, subtipo: rel.subtypeOf(c.id) })),
      ),
    [indiceAssets, doc.basename, doc.subtype, rel],
  )

  // roda do mouse rola a fila de abas de lado (pedido 2026-08-15)
  const locTabsRef = useRef<HTMLDivElement>(null)
  useWheelScrollX(locTabsRef)
  return (
    <article className={embedded ? 'doc-page' : 'doc-page page'}>
      {/* Na sidebar/embutido o kicker "Compêndio do Sistema" só polui — some. */}
      {sidebar || embedded ? null : <div className="kicker">{compendioKicker(LOCATION_CATEGORY)}</div>}
      <header className="doc-header">
        {/* E17 (p6-177): o desenho do lugar e, se ele é de uma nação, a bandeira dela. */}
        {emblemas.proprio || emblemas.nacao ? (
          <div data-emblemas-lugar="" style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
            {emblemas.nacao ? (
              <EmblemaImg entry={emblemas.nacao.entry} nome={emblemas.nacao.nome} tamanho={EMBLEMA_CABECALHO} cor="var(--text-dim, var(--accent))" />
            ) : null}
            {emblemas.proprio ? <EmblemaImg entry={emblemas.proprio} nome={doc.basename} tamanho={EMBLEMA_CABECALHO} /> : null}
          </div>
        ) : null}
        <h1>{reskinName(doc.basename)}</h1>
        {/* Feedback do mestre: só o subtype ("Nação"), sem "Localização · " (a
            categoria já vai no kicker). */}
        <span className="doc-type">{doc.subtype || LOCATION_CATEGORY}</span>
      </header>

      {/* F6 (#250) → feedback do mestre: SÓ o breadcrumb (o caminho) no topo;
          os lugares-filhos viram lista "Lugares dentro de X" na aba Detalhes. */}
      <AtlasBreadcrumb crumbs={rel.crumbs} />

      {/* Imagem do local FIXA — abaixo do tipo e acima das abas, visível em
          qualquer aba (fica muito melhor de ver). Clicar amplia (lightbox). */}
      {img ? <VaultImage target={img.target} style={HERO_STYLE} zoom /> : null}

      {/* Fila de abas — mesmo padrão dos grupoTabs (mono/underline accent) com a
          convenção :disabled existente (opacity .38, cursor default). */}
      <div ref={locTabsRef} role="tablist" className="tabs-scroll" style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--line)' }}>
        {tabs.map((t) => {
          const gateComercio = (t.id === 'comercio' || t.id === 'servicos') && !podeComerciarAqui
          const enabled = t.habilitada
          const on = t.id === abaAtiva
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              disabled={!enabled}
              title={
                !enabled && t.id === 'hexploracao'
                  ? HEX_DISABLED_NOTE
                  : !enabled && t.id === 'locais-interesse'
                    ? LOCAIS_INTERESSE_DISABLED_NOTE
                    : gateComercio
                      ? COMERCIO_DISABLED_NOTE
                      : undefined
              }
              onClick={() => enabled && setTab(t.id)}
              style={{
                padding: '11px 16px',
                background: on ? 'color-mix(in srgb,var(--accent) 7%,transparent)' : 'transparent',
                border: 'none',
                borderBottom: `2px solid ${on ? 'var(--accent)' : 'transparent'}`,
                fontFamily: 'var(--body)',
                fontWeight: 600,
                letterSpacing: '.07em',
                fontSize: 12,
                color: on ? 'var(--accent)' : 'var(--muted)',
                cursor: enabled ? 'pointer' : 'default',
                opacity: enabled ? 1 : 0.38,
                whiteSpace: 'nowrap',
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      <div style={{ marginTop: 4 }}>
        {abaAtiva === 'detalhes' ? <DetalhesTab doc={doc} /> : null}
        {abaAtiva === 'dentro' ? (
          <AtlasChildren doc={doc} children={rel.children} nameOf={rel.nameOf} subtypeOf={rel.subtypeOf} filhosDe={rel.filhosDe} />
        ) : null}
        {abaAtiva === 'mapa' && doc.locationBody?.leaflet ? (
          // na aba própria o mapa é o conteúdo: vale a altura toda (a imagem é
          // retrato, então altura é o que virou largura de mapa)
          <MapaLocal leaflet={doc.locationBody.leaflet} altura="min(82vh, 900px)" />
        ) : null}
        {abaAtiva === 'transporte' && doc.locationBody?.leaflet ? (
          <TransporteNoMapa leaflet={doc.locationBody.leaflet} />
        ) : null}
        {abaAtiva === 'comercio' ? <ComercioTab doc={doc} /> : null}
        {abaAtiva === 'servicos' ? <ServicosTab doc={doc} /> : null}
        {abaAtiva === 'bestiario' ? <BestiarioTab doc={doc} /> : null}
        {abaAtiva === 'locais-interesse' ? <LocaisInteresseTab doc={doc} /> : null}
        {abaAtiva === 'hexploracao' ? <HexploracaoTab doc={doc} /> : null}
      </div>
      <DocRuleElements doc={doc} />
    </article>
  )
}
