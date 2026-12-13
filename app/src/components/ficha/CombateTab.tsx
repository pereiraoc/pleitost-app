// Aba COMBATE da ficha — markup/estilos verbatim do design puxado
// (design/pulled/Companion App.dc.html §COMBATE, linhas 297-511; lógica da
// barra de vida portada do vidaModel() do script do design). Dados: modelo
// salvo LOCAL (useHeroModel = FM extraído + overlay) — Vida/Defesas/Sentidos/
// Ataques/Inventario/Magias + correntes da Interativa (Recursos_Restantes/
// Usos_Recursos/Condicoes_Ativas/Imunidades). Interações são AUTOCONTIDAS
// nesta aba e persistem em `Interativa.*` com autosave (setVolatile —
// semântica do autoSaveInterativa do plugin).
//
// MODELO DA INTERATIVA (issue #15): os valores exibidos passam pelo
// ConditionContext espelhado do plugin (src/interativa/ ≡ runtime/condicoes
// do pleitost-autosheet) — condições ativas + efeitos ligados alteram
// defesas/sentidos/ataques/dano/AdO/manobras/perícias, pintados nas cores
// canônicas do plugin (cond-bonus verde / cond-penalty vermelho) com o
// breakdown das fontes no title. Toggles do design agora escrevem o estado
// REAL: Vantagem de Combate → Condicoes_Ativas; Acerto Decisivo e escudo
// ERGUIDO ("Escudo Erguido") → Efeitos_Ativos.
import { formulaCtxDeMagia, rolagensDaMagia, type FormulaCtx } from '../../interativa/formula-ctx'
import { execucaoDe } from '../../interativa/execucao'
import { efeitoServeNaArma } from '../../interativa/build-effect-context'
import { penalidadeDeForca } from '../../interativa/forca-arma'
import {
  defesaNaForma,
  dependeDeForma,
  ehAspecto,
  elementosDoCirculo,
  fmNaForma,
  formasDoHeroi,
  periciaNaForma,
  type FormaFeral,
} from '../../interativa/forma-feral'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { custoIcone } from '../AcaoIcone'
import { reskinExecucao, reskinName, reskinText, reskinUpper } from '../../data/reskin'
import type { VaultDoc } from '../../data/types'
import { linkLabel, unquote, linkLabelDisplay } from '../../markdown/dataview-value'
import { useCatalog } from '../../data/CatalogContext'
import { useDetail } from '../../data/detail-context'
import { useAssetIndex } from '../../data/assets'
import { weaponImageUrl } from '../../data/creature-image'
import { propriedadeImageUrl, tesouroImageUrl } from '../../data/equipment-image'
import { ItemHover, ITEM_CARD_CSS } from '../item-card'
import { useNamedDocs } from './useNamedDocs'
import { HabilidadesArvorePanel, TecnicasPanel, AcoesPanel } from './HabilidadesTab'
import { useDocs } from '../../data/useDoc'
import { useHeroModel } from '../../data/useHeroModel'
import { familiaOf, familiaTemPericia, fichaFamiliaOf } from '../../data/familia'
import { useHeroRules } from '../../rules/useHeroRules'
import { efeitosAtivaveisEmUso, ROTULO as ROTULO_MAGICO } from '../../rules/equipamentos-magicos'
import { SeloDoFoco, clip, TabStrip, PanelTrack, TrackPanel, ModBox, UsoDots, GoldDots } from './bits'
import { wikiStrip } from './local-tip'
import {
  TipProvider,
  TipHover,
  renderBreakdownHtml,
  resistenciaBreakdown,
  sentidoBreakdown,
  periciaBreakdown,
  movimentoBreakdown,
  manobraBreakdown,
  oficioBreakdown,
  ataqueBreakdown,
  danoArmaBreakdown,
  entriesBreakdown,
  adoTipHtml,
  modAppendixHtml,
  sourceTipHtml,
} from './tooltips'
import { MOVIMENTO_BASE } from '../../grupo/stats'
import { StarChip } from './HabilidadesTab'
import { useVidaLocal, VidaAdjustRows } from './pop-panels'
import { ConsumiveisPanel } from './InventarioTab'
import {
  buildDescansoUsoItems,
  descansarWrites,
  dormirWrites,
  type DescansoState,
} from './descanso'
import type { HeroRefs } from './useHeroRefs'
import {
  ADO_GRUPOS,
  ATTR_EMOJI,
  COMB_CHIPS,
  COND_ACUMULAVEIS,
  COND_GRUPOS,
  MAGIA_GRUPO_TITULO,
  MANOBRAS,
  RANK_EM_CUSTO,
  RANK_GROUP_ORDER,
  defesaEmoji,
  displayName,
  ESPECIALIDADE_EMOJI,
  grupoArmaEmoji,
  MAESTRIA_EMOJI,
  magiaEmoji,
  rankGroupLabel,
  slugify,
  tipoDanoEmoji,
  tokens,
  ITEM_TIER_BTN,
} from './registry'
import {
  cargasPorTier,
  atributoDeAtaqueDaArma,
  danoArmaDisplay,
  exigenciaIntDaArma,
  profArmaEfetiva,
  wikiLabels,
  fmOf,
  fmPath,
  heroAtributos,
  interativa,
  listaEntries,
  num,
  parseDanoArma,
  parseItemAlias,
  profLetter,
  PROF_DICE,
  resistenciaRow,
  rowMod,
  signed,
  str,
  tierLetter,
  usosPorTier,
  wikiTarget,
  docField,
  type ProfRow,
  ordemPorModDesc,
  adjetivoDaPropriedade,
} from './hero-model'
import {
  applyTarget,
  entriesTitle,
  stripSharedFrom,
  toneColor,
  valueTone,
  type AppliedDelta,
} from '../../interativa/apply'
import { applyDanoCtx, computeDanoAdO } from '../../interativa/dano'
import { propagateAutoStates } from '../../interativa/hero-context'
import { composeStateKey, isCondicaoOn, isEfeitoOn, toMultiplier } from '../../interativa/state'
import type { AtributoId, ConditionNumberKey } from '../../interativa/condition-context'
import type { EffectDescriptor } from '../../interativa/descriptor'
import { collectCustomAtaques, type CustomAtaque } from '../../interativa/arma-custom'
import {
  buildDanoTitle,
  computeEvMax,
  genId,
  invocacoesAtivas,
  invocStatEmoji,
  isEvKey,
  computeMagiaAtaque,
  listInvocacoesDisponiveis,
  lookupRota,
  matchStatKey,
  resolveAttackBonus,
  resolveInvocacao,
  formatStatValue,
  INVOC_STATS_ROWS,
  type InvocacaoCtx,
  type InvocacaoInstance,
  type InvocacoesAtivasMap,
} from '../../interativa/invocacao'
import {
  chipDefsSplit,
  type CondChipDef,
  defaultCondState,
  defaultNumericSelector,
  isPotenciaLabel,
  seedSelectores,
  useInterativaCtx,
  type InterativaCtxState,
} from '../../interativa/useInterativaCtx'
import { aliasDoImplemento, implementosDe, type ImplementoLinha } from '../../data/implementos'
import { recuperacaoDaAcao, useAcoesPorPericia } from './acoes-pericia'
import { RecursosCombateRow } from './RecursosCombate'

const COMB_TABS = [
  { id: 'ataques', label: 'ATAQUES' },
  { id: 'habilidades', label: 'HABILIDADES' },
  { id: 'pericias', label: 'PERÍCIAS' },
  { id: 'tesouros', label: 'TESOUROS' },
  { id: 'magias', label: 'MAGIAS' },
  { id: 'consumiveis', label: 'CONSUMÍVEIS' }, // N2 (depois de Magias)
]

export { wikiLabels }

const popStyle: CSSProperties = {
  position: 'absolute',
  top: 'calc(100% + 8px)',
  zIndex: 60,
  background: 'var(--panel2)',
  border: '1px solid var(--line2)',
  clipPath: clip(12),
  boxShadow: '0 14px 44px rgba(0,0,0,.5)',
  // #262 (1.5): no celular os popovers de vida/EM/condições ficavam CORTADOS —
  // travam na largura/altura da viewport e rolam se o conteúdo for maior, em vez
  // de sangrar pra fora da tela. box-sizing pra o padding não estourar o cap.
  maxWidth: 'calc(100vw - 20px)',
  maxHeight: 'calc(100dvh - 96px)',
  overflowY: 'auto',
  boxSizing: 'border-box',
}

function Scrim({ onClick }: { onClick: () => void }) {
  return <div onClick={onClick} style={{ position: 'fixed', inset: 0, zIndex: 55 }} />
}

/* ===================== escudo ===================== */

function EscudoRow({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Base = FM DERIVADO (FM salvo ⊕ cascata de regras); o estado volátil da
  // Interativa (Recursos_Restantes/Efeitos_Ativos) é preservado intacto pelo
  // merge, então só a BASE reflete a cascata. Fallback no salvo enquanto resolve.
  const fm = rules?.derivedFm ?? model.fm
  const escudo = (fmPath(fm, 'Inventario', 'Escudo') ?? {}) as Record<string, unknown>
  const nome = linkLabel(str(escudo['Nome']))
  // Erguido = Estado "Escudo Erguido" (Erguer Escudo, Ações Especiais) —
  // Efeitos_Ativos, como no plugin; o modifier BonusEscudo entra na Defesa.
  const efeitos = (fmPath(fm, 'Interativa', 'Efeitos_Ativos') ?? {}) as Record<string, unknown>
  const up = isEfeitoOn(efeitos['Escudo Erguido'])
  const setUp = (fn: (v: boolean) => boolean) => {
    const next = { ...efeitos }
    if (fn(up)) next['Escudo Erguido'] = { on: true }
    else delete next['Escudo Erguido']
    model.setVolatile('Interativa.Efeitos_Ativos', next)
  }
  const [open, setOpen] = useState(false)
  // Docs do escudo + da obra-prima carregados LOCALMENTE (refs do herói só têm o
  // SALVO; um escudo recém-equipado vive no overlay) — corrige integridade 0/0 e
  // a dureza da obra-prima (a regra "Definir Escudo.Dureza N" do doc não roda no
  // overlay do app).
  const catalog = useCatalog()
  const escNome = str(escudo['Nome'])
  const escProp = str(escudo['Propriedade'])
  const escIds = useMemo(() => {
    const s = new Set<string>()
    for (const v of [escNome, escProp]) {
      const r = v ? catalog.resolve(wikiTarget(v)) : null
      if (r && r.kind === 'doc') s.add(r.id)
    }
    return [...s]
  }, [escNome, escProp, catalog])
  const escDocs = useDocs(escIds)
  const localDoc = (v: string): VaultDoc | undefined => {
    const r = v ? catalog.resolve(wikiTarget(v)) : null
    return r && r.kind === 'doc' ? escDocs?.get(r.id) : undefined
  }
  const escudoDoc = refs.refDoc(escudo['Nome']) ?? localDoc(escNome)
  const propDoc = refs.refDoc(escudo['Propriedade']) ?? localDoc(escProp)
  // Integridade máx = danos:: do doc do escudo; dano corrente da Interativa.
  const intMax = num(docField(escudoDoc, 'danos'))
  const dano = num(interativa(fm).restantes['Escudo_Dano'] ?? escudo['Dano'])
  const setDano = (fn: (d: number) => number) =>
    model.setVolatile('Interativa.Recursos_Restantes.Escudo_Dano', fn(dano))
  if (!nome) return null
  // Dureza: a obra-prima SUBSTITUI a dureza base (regra "Categoria <tier> Definir
  // Inventario.Escudo.Dureza N" do doc da obra-prima); senão a base do escudo.
  const tierWord = ({ A: 'Adepto', E: 'Experiente', M: 'Mestre' } as Record<string, string>)[
    tierLetter(escudo['Categoria']) || ''
  ]
  let obraDureza = 0
  for (const re of (propDoc?.ruleElements ?? []) as { raw?: string }[]) {
    const m = String(re.raw ?? '').match(/Categoria (\S+) Definir Inventario\.Escudo\.Dureza (\d+)/)
    if (m && m[1] === tierWord) obraDureza = Number(m[2])
  }
  const dureza = obraDureza || num(escudo['Dureza'])
  const intCur = Math.max(0, intMax - dano)

  return (
    <div style={{ position: 'relative' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 11,
          padding: '9px 14px 9px 9px',
          background: 'linear-gradient(135deg,var(--panel2),var(--panel))',
          border: '1px solid var(--line2)',
          clipPath: clip(14),
        }}
      >
        <button
          onClick={() => setUp((v) => !v)}
          title={up ? 'Abaixar escudo' : 'Erguer escudo'}
          style={{
            flex: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 11px',
            height: 40,
            background: `color-mix(in srgb,var(--accent) ${up ? 20 : 0}%,var(--card))`,
            border: `1px solid color-mix(in srgb,var(--accent) ${18 + (up ? 58 : 0)}%,var(--line2))`,
            cursor: 'pointer',
            borderRadius: 6,
            boxShadow: up ? '0 0 12px color-mix(in srgb,var(--accent) 45%,transparent)' : 'none',
            transition: 'background .15s,box-shadow .15s,border-color .15s',
          }}
        >
          <span style={{ fontSize: 19, lineHeight: 1 }}>{tokens.emojis.equipProf.Escudo}</span>
          <span
            style={{
              fontFamily: 'var(--mono)',
              fontSize: 8,
              fontWeight: 700,
              letterSpacing: '.06em',
              lineHeight: 1,
              color: `color-mix(in srgb,var(--accent) ${38 + (up ? 62 : 0)}%,var(--muted))`,
            }}
          >
            {up ? 'ERGUIDO' : 'ERGUER'}
          </span>
        </button>
        <div
          onClick={() => setOpen((v) => !v)}
          title="Ajustar integridade"
          style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 11, cursor: 'pointer' }}
        >
          <span
            style={{
              fontFamily: 'var(--mono)',
              fontSize: 9.5,
              letterSpacing: '.12em',
              color: 'var(--muted)',
              flex: 'none',
            }}
          >
            ESCUDO
          </span>
          <span
            style={{
              fontWeight: 700,
              fontSize: 14,
              color: 'var(--text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {reskinName(nome)}
          </span>
          <span style={{ flex: 1 }} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flex: 'none' }} title="Dureza">
            <span style={{ fontSize: 12 }}>{tokens.emojis.inv.Dureza}</span>
            <span
              style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--muted)' }}
            >
              DUREZA
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              {dureza}
            </span>
          </span>
          <span style={{ width: 1, height: 16, background: 'var(--line2)', flex: 'none' }} />
          <span
            style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--muted)', flex: 'none' }}
          >
            INTEGRIDADE
          </span>
          <span style={{ display: 'flex', gap: 5, flex: 'none' }}>
            {Array.from({ length: intMax }, (_, i) => (
              <span
                key={i}
                style={{
                  width: 10,
                  height: 10,
                  transform: 'rotate(45deg)',
                  background: i < intCur ? '#9a8f5a' : 'transparent',
                  border: `1px solid ${i < intCur ? '#c9b56a' : 'var(--line2)'}`,
                }}
              />
            ))}
          </span>
          <span style={{ color: 'var(--muted)', fontSize: 11, flex: 'none' }}>▾</span>
        </div>
      </div>
      {open ? (
        <>
          <Scrim onClick={() => setOpen(false)} />
          <div style={{ ...popStyle, right: 0, width: 'min(340px,92vw)', padding: 15 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontFamily: 'var(--mono)',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '.12em',
                color: 'var(--muted)',
                marginBottom: 13,
              }}
            >
              <span style={{ fontSize: 14 }}>🛡️</span>INTEGRIDADE<span style={{ flex: 1 }} />
              <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                {intCur} / {intMax}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 9 }}>
              <button
                onClick={() => setDano((d) => Math.min(intMax, d + 1))}
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 0',
                  background: 'color-mix(in srgb,var(--red) 16%,var(--panel))',
                  border: '1px solid color-mix(in srgb,var(--red) 45%,var(--line2))',
                  color: 'var(--text)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  clipPath: clip(8),
                }}
              >
                <span>💢</span> Danificar
              </button>
              <button
                onClick={() => setDano((d) => Math.max(0, d - 1))}
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '10px 0',
                  background: 'color-mix(in srgb,#43a06a 16%,var(--panel))',
                  border: '1px solid color-mix(in srgb,#43a06a 45%,var(--line2))',
                  color: 'var(--text)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  clipPath: clip(8),
                }}
              >
                <span>🔧</span> Reparar
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ===================== vida ===================== */

function VidaBar({ doc }: { doc: VaultDoc }) {
  // Porta fiel do vidaModel() do script do design (estado em pop-panels).
  const vida = useVidaLocal(doc)
  const [open, setOpen] = useState(false)

  const { vit, moral, temp, vitMax, moralMax } = vida
  const T = vitMax + moralMax
  const pct = (x: number) => (T > 0 ? (x / T) * 100 : 0)
  const cssP = (x: number) => pct(x).toFixed(3) + '%'
  const negTot = vit < 0 ? Math.min(-vit, vitMax) : 0
  const neg1 = Math.min(negTot, vitMax / 2)
  const neg2 = Math.max(0, negTot - vitMax / 2)
  // hasOver do vidaModel: excedente (moral temporária acima do teto) brilha.
  const over = Math.max(0, Math.max(0, vit) + moral + temp - T)

  return (
    <div style={{ position: 'relative' }}>
      <div
        onClick={() => setOpen((o) => !o)}
        title="Clique para ajustar a vida"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: 18,
          background: 'linear-gradient(135deg,var(--panel2),var(--panel))',
          border: '1px solid var(--line2)',
          clipPath: clip(16),
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ fontSize: 13 }}>❤️</span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.12em', color: 'var(--muted)' }}>
              VITALIDADE
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>
              {vit} / {vitMax}
            </span>
          </span>
          <span style={{ width: 1, height: 14, background: 'var(--line2)' }} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ fontSize: 13 }}>💙</span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.12em', color: 'var(--muted)' }}>
              MORAL
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>
              {moral} / {moralMax}
            </span>
          </span>
          {temp > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ fontSize: 13 }}>💚</span>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 600, color: '#43c07f' }}>
                +{temp}
              </span>
            </span>
          ) : null}
          <span style={{ flex: 1 }} />
          {vit <= 0 ? (
            <span style={{ fontSize: 16 }} title="Caído">
              💀
            </span>
          ) : null}
        </div>
        <div
          style={{
            position: 'relative',
            height: 13,
            background: 'var(--card)',
            border: '1px solid var(--line2)',
            clipPath: 'polygon(0 0,100% 0,100% 100%,4px 100%,0 60%)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              height: '100%',
              width: cssP(Math.max(0, vit)),
              background: 'linear-gradient(90deg,#c0392b,#ff5547)',
              transition: 'width .4s cubic-bezier(.34,1.12,.4,1)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              height: '100%',
              width: cssP(neg1),
              background: 'repeating-linear-gradient(45deg,#d63a2a,#d63a2a 6px,#b93122 6px,#b93122 12px)',
              transition: 'width .4s ease',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: cssP(vitMax / 2),
              height: '100%',
              width: cssP(neg2),
              background: 'repeating-linear-gradient(45deg,#6e3a24,#6e3a24 6px,#512a1a 6px,#512a1a 12px)',
              transition: 'width .4s ease,left .4s ease',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: cssP(Math.max(0, vit)),
              height: '100%',
              width: cssP(moral),
              background: 'linear-gradient(90deg,#2f6fd0,#4f9bff)',
              transition: 'width .4s cubic-bezier(.34,1.08,.4,1),left .4s cubic-bezier(.34,1.08,.4,1)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: cssP(Math.max(0, vit) + moral),
              height: '100%',
              width: cssP(temp),
              background: 'linear-gradient(90deg,#33a869,#46cf86)',
              zIndex: 2,
              transition: 'width .4s cubic-bezier(.34,1.08,.4,1),left .4s cubic-bezier(.34,1.08,.4,1)',
            }}
          />
          {over > 0 ? (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: `${(100 - pct(Math.min(over, T))).toFixed(3)}%`,
                height: '100%',
                width: cssP(Math.min(over, T)),
                background: 'linear-gradient(90deg,#4fe39a,#7dffbe)',
                zIndex: 2,
                boxShadow: '0 0 11px rgba(110,245,180,.75)',
                transition: 'width .4s ease,left .4s ease',
              }}
            />
          ) : null}
          <div
            style={{
              position: 'absolute',
              top: -1,
              left: cssP(vitMax),
              height: 'calc(100% + 2px)',
              width: 0,
              borderLeft: '1.5px dashed rgba(255,255,255,.5)',
              zIndex: 3,
              pointerEvents: 'none',
            }}
          />
        </div>
      </div>
      {open ? (
        <>
          <Scrim onClick={() => setOpen(false)} />
          <div className="adj-pop" style={{ ...popStyle, top: 'calc(100% + 10px)', left: 0, padding: 16 }}>
            <VidaAdjustRows vida={vida} />
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ===================== defesas / condições / recuperação ===================== */

interface CondChip {
  nome: string
  /** F2: rótulo de exibição ("Inspiração (de Carlos)"); ausente = nome. */
  rotulo?: string
  grupo: string
  ic: string
  cor: string
  /** #12: resumo da condição pro tooltip no chip. */
  resumo?: string
}

/** Nome da linha do FM → key numérica do ConditionContext. */
const RES_KEY: Record<string, ConditionNumberKey> = {
  defesa: 'defesa',
  vigor: 'vigor',
  impeto: 'impeto',
  reflexo: 'reflexo',
  percepcao: 'percepcao',
  intuicao: 'intuicao',
}

function DefesasRow({ doc, refs, inter }: { doc: VaultDoc; refs: HeroRefs; inter: InterativaCtxState }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Base derivada (atributos/defesas já cascateados); os deltas dos Efeitos
  // Interativos entram POR CIMA via applyTarget(inter.ctx,…). Volátil intacto.
  const fm = rules?.derivedFm ?? model.fm
  const { values: attrs } = heroAtributos(fm)
  const defesas = ((fmPath(fm, 'Defesas_Resistencias', 'Lista') ?? []) as ProfRow[]).map((d) =>
    defesaNaForma(d, inter.forma, fm),
  )
  const sentidos = (fmPath(fm, 'Sentidos', 'Lista') ?? []) as ProfRow[]
  const interState = interativa(fm)
  // #570: usos de habilidades/técnicas aprendidas (Curativo Herbal 4/dia…) —
  // contados em Interativa.Usos_Recursos com a chave que o plugin grava.
  const usosHabTec = useMemo(
    () =>
      buildDescansoUsoItems(fm, refs.refDoc).filter(
        (it) => it.origem === 'habilidade' || it.origem === 'tecnica',
      ),
    [fm, refs],
  )
  const setUsoHab = (key: string, next: number) =>
    model.setVolatile('Interativa.Usos_Recursos', { ...interState.usos, [key]: next })
  const [pop, setPop] = useState<null | 'cond' | 'efeitos' | 'recup'>(null)
  /** Botão de descanso recém-clicado (realce curto de confirmação). */
  const [descansoFeito, setDescansoFeito] = useState<null | 'descansar' | 'dormir'>(null)
  useEffect(() => {
    if (!descansoFeito) return
    const t = setTimeout(() => setDescansoFeito(null), 700)
    return () => clearTimeout(t)
  }, [descansoFeito])

  // Delta da Interativa por key numérica (defesas/sentidos) — mesmas
  // entries/cor do plugin (applyConditionToBreakdown + valueClass).
  const deltaFor = (nome: string): AppliedDelta => {
    const key = RES_KEY[slugify(str(nome)).toLowerCase()]
    if (!key) return { entries: [], delta: 0, hasPenalty: false }
    return applyTarget(inter.ctx, { kind: 'number', key })
  }

  // Lista de Condições COMPLETA como no plugin (tab-recursos): condições do
  // sistema (Sistema/Regras/Condições, grupo do FM) ∪ efeitos tipo Condição
  // visíveis pro herói (Inspiração, Encantar Arma, …) ∪ chaves já salvas.
  const condicoesExtraidas = interativa(fmOf(doc)).condicoes
  // Split (pedido do usuário 2026-07-21): CONDIÇÕES = só as básicas do
  // SISTEMA; EFEITOS = efeitos tipo Condição de habilidade/magia/grupo
  // (Inspiração, Encantar Arma, Celeridade, "(de X)"). Emojis dos efeitos:
  // visual.iconeLigado do bloco → magia usa o emoji DA MAGIA (doc da
  // sourceNote) → 🌟 (subcategoria.EfeitoInterativo do registro).
  const magiaSourceIds = useMemo(
    () =>
      [
        ...new Set(
          inter.descriptors
            .filter((d) => d.tipo === 'Condição' && d.origem === 'Magia')
            .map((d) => d.sourceNote)
            .filter((id) => !id.startsWith('(')),
        ),
      ],
    [inter],
  )
  const magiaSourceDocs = useDocs(magiaSourceIds)
  const { condChips, efeitoChips } = useMemo(() => {
    const { condicoes, efeitos } = chipDefsSplit(inter.condicaoDocs, inter.descriptors, {
      condIcon: tokens.emojis.subcategoria.Condicao,
      efeitoIcon: tokens.emojis.subcategoria.EfeitoInterativo,
      resolveSourceDoc: (id) => magiaSourceDocs?.get(id),
    })
    // Ativas sem def conhecida (extraídas de condição composta / legado) caem
    // nas CONDIÇÕES, como antes.
    const byNome = new Map(condicoes.map((d) => [d.nome, d]))
    const efeitoNomes = new Set(efeitos.map((d) => d.nome))
    for (const nome of [...Object.keys(condicoesExtraidas), ...Object.keys(interState.condicoes)]) {
      if (!byNome.has(nome) && !efeitoNomes.has(nome))
        byNome.set(nome, { nome, grupo: 'Positiva', ic: tokens.emojis.subcategoria.Condicao })
    }
    const paint = (d: CondChipDef): CondChip => {
      const grupoDef = COND_GRUPOS.find((g) => g.id === d.grupo) ?? COND_GRUPOS[0]!
      return { nome: d.nome, rotulo: d.rotulo, grupo: d.grupo, ic: d.ic, cor: grupoDef.cor, resumo: d.resumo }
    }
    return { condChips: [...byNome.values()].map(paint), efeitoChips: efeitos.map(paint) }
  }, [inter, condicoesExtraidas, interState.condicoes, magiaSourceDocs])
  const chips: CondChip[] = useMemo(() => [...condChips, ...efeitoChips], [condChips, efeitoChips])
  const condOn: Record<string, boolean> = Object.fromEntries(
    chips.map((c) => [c.nome, isCondicaoOn(interState.condicoes[c.nome])]),
  )
  // Descritor por label (primeiro vence — plugin buildInteractiveDescriptorIndex)
  // pros controles de seletor numérico e defaults de ativação.
  const descByLabel = useMemo(() => {
    const map = new Map<string, EffectDescriptor>()
    for (const d of inter.descriptors) {
      // F2 (#347): chave = stateKey (label puro; compartilhado `label::aliado`)
      // — os chips de aliado resolvem o próprio descriptor (potência do
      // conjurador, seletores) sem colidir com o efeito próprio de mesmo label.
      const key = composeStateKey(d.label, d.sharedFrom)
      if (!map.has(key)) map.set(key, d)
    }
    return map
  }, [inter])
  const seletores = (fmPath(fm, 'Interativa', 'Seletores') ?? {}) as Record<string, unknown>
  const magiasPotencia = num(fmPath(fm, 'Magias', 'Potencia'))
  const armaNames = ((fmPath(fm, 'Inventario', 'Armas', 'Lista') ?? []) as Record<string, unknown>[])
    .map((a) => str(a['Nome']))
    .filter(Boolean)
  // Toggle persiste o CONTAINER (write-through do plugin grava o snapshot
  // inteiro de `interativa.<container>`): off remove a key; on restaura o
  // valor extraído da condição (senão o default do plugin — defaultStateFor,
  // condicoes-catalog.ts:104-141: {value:1} + numericSelector default +
  // weaponSelector = 1ª arma + seed dos selectores discretos em Seletores).
  // Cadeia de ativação (AtivaEstado — Inspiração liga Performance Bárdica
  // Ativa) propagada como no plugin (propagateAutoStates).
  const toggleCond = (nome: string) => {
    const next = { ...interState.condicoes }
    const removendo = nome in next
    if (removendo) delete next[nome]
    else {
      const desc = descByLabel.get(nome)
      next[nome] = condicoesExtraidas[nome] ?? defaultCondState(desc, magiasPotencia, armaNames)
      const seeded = seedSelectores(desc, nome, seletores)
      if (seeded !== seletores) model.setVolatile('Interativa.Seletores', seeded)
    }
    model.setVolatile('Interativa.Condicoes_Ativas', next)
    const efeitos = (fmPath(fm, 'Interativa', 'Efeitos_Ativos') ?? {}) as Record<string, unknown>
    // Pro cleanup de estados auto (plugin: condição desativada permanece no
    // mapa com value 0), a condição recém-removida ainda conta como LOCAL.
    const paraPropagacao = removendo ? { ...next, [nome]: { value: 0 } } : next
    const nextEfeitos = propagateAutoStates(paraPropagacao, efeitos, inter.descriptors)
    if (nextEfeitos !== efeitos) model.setVolatile('Interativa.Efeitos_Ativos', nextEfeitos)
  }
  // ── #29: potência/steppers do chip ativo ──
  // Storage DUPLO do plugin (condicoes-selectors.ts:75-82 writeBoth):
  // Condicoes_Ativas[nome].numericSelector (chip + fallback do
  // DadoExtraPorSeletor) E Seletores["nome::label"] (guard Seletor dos
  // modifiers porSeletor expandidos).
  const writeNumericSelector = (nome: string, desc: EffectDescriptor, nextVal: number) => {
    const state = interState.condicoes[nome]
    const base = state && typeof state === 'object' ? (state as Record<string, unknown>) : { value: 1 }
    model.setVolatile('Interativa.Condicoes_Ativas', {
      ...interState.condicoes,
      [nome]: { ...base, numericSelector: nextVal },
    })
    model.setVolatile('Interativa.Seletores', {
      ...seletores,
      [`${nome}::${desc.numericSelector!.label}`]: nextVal,
    })
  }
  // #467 (paridade com o plugin condicoes-ativas.ts:182): efeito com
  // aplicação ArmaSelecionada expõe/troca a ARMA alvo no chip.
  const writeWeaponSelector = (nome: string, armaLink: string) => {
    const state = interState.condicoes[nome]
    const base = state && typeof state === 'object' ? (state as Record<string, unknown>) : { value: 1 }
    model.setVolatile('Interativa.Condicoes_Ativas', {
      ...interState.condicoes,
      [nome]: { ...base, weaponSelector: armaLink },
    })
  }
  // Contagem de condição acumulável/escalável (plugin condicoes-ativas.ts:
  // 141-166; next<=0 remove a entry).
  const writeCondValue = (nome: string, nextVal: number) => {
    if (nextVal <= 0) {
      const next = { ...interState.condicoes }
      delete next[nome]
      model.setVolatile('Interativa.Condicoes_Ativas', next)
      return
    }
    const state = interState.condicoes[nome]
    const base = state && typeof state === 'object' ? (state as Record<string, unknown>) : {}
    model.setVolatile('Interativa.Condicoes_Ativas', {
      ...interState.condicoes,
      [nome]: { ...base, value: nextVal },
    })
  }
  const nAtivas = condChips.filter((c) => condOn[c.nome]).length
  const condLabel = nAtivas ? `${nAtivas}${nAtivas > 1 ? ' Ativas' : ' Ativa'}` : 'Nenhuma'
  const nEfeitosAtivos = efeitoChips.filter((c) => condOn[c.nome]).length
  const efeitosLabel = nEfeitosAtivos
    ? `${nEfeitosAtivos}${nEfeitosAtivos > 1 ? ' Ativos' : ' Ativo'}`
    : 'Nenhum'

  // DESCANSO (#227): Descansar/Dormir do plugin (acoes-descanso.ts:
  // renderDescansoCol) sobre o canal volátil — bases (max) do FM DERIVADO
  // (fm = derivedFm, como o vida-panel v2 usa model.vida/magias), correntes
  // e usos da Interativa. As regras puras vivem em descanso.ts.
  const descansar = (modo: 'descansar' | 'dormir') => {
    const rest = interState.restantes
    const vitMax = num(fmPath(fm, 'Vida', 'Vitalidade'))
    const s: DescansoState = {
      vit: rest['Vitalidade'] !== undefined ? num(rest['Vitalidade']) : vitMax,
      vitMax,
      moralMax: num(fmPath(fm, 'Vida', 'Moral')),
      emMax: num(fmPath(fm, 'Magias', 'EM')),
      emSecMax: num(fmPath(fm, 'Magias', 'Secundaria', 'EM')),
      nivel: num(fm['Nível']),
      usos: interState.usos,
      usoItems: buildDescansoUsoItems(fm, refs.refDoc),
      recursosCombate: inter.recursosCombate,
    }
    const writes = modo === 'descansar' ? descansarWrites(s) : dormirWrites(s)
    for (const [path, value] of writes) model.setVolatile(path, value)
  }

  // RECUPERAÇÃO: chips espelham Interativa.Imunidades (imune → chip desligado).
  const feridTrat = !interState.imunidades['Medicina']
  const encoraj = !interState.imunidades['Encorajar']
  const recupChips = [
    {
      n: 'Ferimentos Tratáveis',
      ic: '➕',
      on: feridTrat,
      toggle: () => model.setVolatile('Interativa.Imunidades.Medicina', feridTrat),
    },
    {
      n: 'Encorajável',
      ic: '💙',
      on: encoraj,
      toggle: () => model.setVolatile('Interativa.Imunidades.Encorajar', encoraj),
    },
  ]

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 12 }}>
        {defesas.map((d) => {
          const applied = deltaFor(str(d.Nome))
          return (
            <div
              key={d.Nome}
              title={applied.entries.length ? entriesTitle(applied.entries) : undefined}
              style={{
                display: 'flex',
                minWidth: 0,
                background: 'var(--panel)',
                border: '1px solid var(--line)',
                clipPath: clip(12),
              }}
            >
              {/* Breakdown no CONTAINER inteiro (não só no número); o `title`
                  das condições fica no wrapper externo. */}
              <TipHover
                html={
                  renderBreakdownHtml(resistenciaBreakdown(d, attrs)) +
                  // Bônus/penalidades de EFEITO (condições) em verde/vermelho (#262).
                  modAppendixHtml(`${displayName(slugify(str(d.Nome)))} — Efeitos`, applied.entries)
                }
                style={{
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '14px 16px',
                  width: '100%',
                  minWidth: 0,
                }}
              >
                <span style={{ fontSize: 20, flex: 'none' }}>{defesaEmoji(str(d.Nome))}</span>
                <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>
                    {displayName(slugify(str(d.Nome))).toUpperCase()}
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: toneColor(valueTone(applied.entries)) ?? 'var(--text)',
                    }}
                  >
                    {10 + rowMod(resistenciaRow(d, attrs), attrs) + applied.delta}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GoldDots on={num(d.Bonus_Item)} compact />
                  {num(d.Bonus_Especial) > 0 ? <StarChip n={num(d.Bonus_Especial)} compact /> : null}
                </div>
              </TipHover>
            </div>
          )
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 12, marginTop: 12 }}>
        {/* F3 (#347): MOVIMENTO — caixinha ao lado de Intuição (decisão de
            review: NÃO é seção). Valor = o MAIOR movimento da ficha
            (normalmente Terrestre); tooltip = breakdown do maior no estilo
            padrão (#262 verde/vermelho) + demais tipos + efeitos ativos.
            Fórmula do plugin (modificadores.ts:357-371): 4 + AGI + item +
            especial + condições. */}
        {(() => {
          const movs = (fmPath(fm, 'Movimento', 'Lista') ?? []) as ProfRow[]
          if (!movs.length) return null
          const applied = applyTarget(inter.ctx, { kind: 'number', key: 'movimento' })
          // na Forma Feral o terrestre parte do movimento da forma
          const baseDe = (r: ProfRow) =>
            inter.forma && str(r.Nome) === 'Terrestre' ? inter.forma.movimento : MOVIMENTO_BASE
          const totalOf = (r: ProfRow) =>
            baseDe(r) + (attrs['AGI'] ?? 0) + num(r.Bonus_Item) + num(r.Bonus_Especial)
          const principal = movs.reduce((a, b) => (totalOf(b) > totalOf(a) ? b : a), movs[0]!)
          const outros = movs.filter((r) => r !== principal)
          const outrosHtml = outros.length
            ? renderBreakdownHtml({
                headerEmoji: '',
                title: 'Outros movimentos',
                total: 0,
                hideTotal: true,
                parts: outros.map((r) => ({ emoji: '', label: str(r.Nome), value: totalOf(r), unsigned: true })),
              })
            : ''
          return (
            <div
              title={applied.entries.length ? entriesTitle(applied.entries) : undefined}
              style={{
                display: 'flex',
                minWidth: 0,
                background: 'var(--panel)',
                border: '1px solid var(--line)',
                clipPath: clip(10),
              }}
            >
              <TipHover
                html={
                  renderBreakdownHtml(movimentoBreakdown(principal, attrs, baseDe(principal))) +
                  outrosHtml +
                  modAppendixHtml('Movimento — Efeitos', applied.entries)
                }
                style={{
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '10px 14px',
                  width: '100%',
                  minWidth: 0,
                }}
              >
                <span style={{ fontSize: 16, flex: 'none' }}>{tokens.emojis.tooltip.HeaderMovimento}</span>
                <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
                    MOVIMENTO
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: toneColor(valueTone(applied.entries)) ?? 'var(--text)',
                    }}
                  >
                    {totalOf(principal) + applied.delta}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GoldDots on={num(principal.Bonus_Item)} compact />
                  {num(principal.Bonus_Especial) > 0 ? <StarChip n={num(principal.Bonus_Especial)} compact /> : null}
                </div>
              </TipHover>
            </div>
          )
        })()}
        {sentidos.map((s) => {
          const applied = deltaFor(str(s.Nome))
          return (
            <div
              key={s.Nome}
              title={applied.entries.length ? entriesTitle(applied.entries) : undefined}
              style={{
                display: 'flex',
                minWidth: 0,
                background: 'var(--panel)',
                border: '1px solid var(--line)',
                clipPath: clip(10),
              }}
            >
              {/* Breakdown no CONTAINER inteiro; `title` das condições no wrapper. */}
              <TipHover
                html={
                  renderBreakdownHtml(sentidoBreakdown(s, attrs)) +
                  modAppendixHtml(`${displayName(slugify(str(s.Nome)))} — Efeitos`, applied.entries)
                }
                style={{
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '10px 14px',
                  width: '100%',
                  minWidth: 0,
                }}
              >
                <span style={{ fontSize: 16, flex: 'none' }}>{defesaEmoji(str(s.Nome))}</span>
                <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
                    {displayName(slugify(str(s.Nome))).toUpperCase()}
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: toneColor(valueTone(applied.entries)) ?? 'var(--text)',
                    }}
                  >
                    {signed(rowMod(s, attrs) + applied.delta)}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GoldDots on={num(s.Bonus_Item)} compact />
                  {num(s.Bonus_Especial) > 0 ? <StarChip n={num(s.Bonus_Especial)} compact /> : null}
                </div>
              </TipHover>
            </div>
          )
        })}
      </div>

      {/* Fileira 3 (pedido do usuário): Condições · Efeitos · Recuperação. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 12, marginTop: 12 }}>
        {/* #262 (1.4): Condições no MESMO layout das outras defesas/sentidos —
            emoji em cima, rótulo, e o "escrito" = quantas ativas (nº). */}
        <button
          onClick={() => setPop((p) => (p === 'cond' ? null : 'cond'))}
          title={condLabel}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '10px 14px',
            background: `color-mix(in srgb,var(--accent) ${8 + (pop === 'cond' ? 12 : 0)}%,var(--panel))`,
            border: `1px solid color-mix(in srgb,var(--accent) ${30 + (pop === 'cond' ? 50 : 0)}%,var(--line2))`,
            color: 'var(--text)',
            cursor: 'pointer',
            clipPath: clip(10),
          }}
        >
          {/* #319: emoji do botão = subcategoria.Condicao (💫), mesmo do plugin
              (antes era ⚠️ hardcodado). */}
          <span style={{ fontSize: 16, flex: 'none' }}>{tokens.emojis.subcategoria.Condicao}</span>
          <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
              CONDIÇÕES
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: nAtivas ? 'var(--accent)' : 'var(--muted)' }}>
              {nAtivas}
            </div>
          </div>
        </button>
        {/* EFEITOS (pedido do usuário 2026-07-21): o que era efeito de
            habilidade/magia/grupo dentro de CONDIÇÕES ganha popover próprio. */}
        <button
          onClick={() => setPop((p) => (p === 'efeitos' ? null : 'efeitos'))}
          title={efeitosLabel}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '10px 14px',
            background: `color-mix(in srgb,var(--gold) ${8 + (pop === 'efeitos' ? 12 : 0)}%,var(--panel))`,
            border: `1px solid color-mix(in srgb,var(--gold) ${30 + (pop === 'efeitos' ? 50 : 0)}%,var(--line2))`,
            color: 'var(--text)',
            cursor: 'pointer',
            clipPath: clip(10),
          }}
        >
          <span style={{ fontSize: 16, flex: 'none' }}>{tokens.emojis.subcategoria.EfeitoInterativo}</span>
          <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
              EFEITOS
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: nEfeitosAtivos ? 'var(--gold)' : 'var(--muted)' }}>
              {nEfeitosAtivos}
            </div>
          </div>
        </button>
        {/* #262 (1.4): Recuperação no MESMO layout — emoji em cima, rótulo, e
            SEM valor escrito (como o usuário pediu). */}
        <button
          onClick={() => setPop((p) => (p === 'recup' ? null : 'recup'))}
          title="Descanso / recuperação"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '10px 14px',
            background: `color-mix(in srgb,#43a06a ${8 + (pop === 'recup' ? 14 : 0)}%,var(--panel))`,
            border: `1px solid color-mix(in srgb,#43a06a ${30 + (pop === 'recup' ? 50 : 0)}%,var(--line2))`,
            color: 'var(--text)',
            cursor: 'pointer',
            clipPath: clip(10),
          }}
        >
          <span style={{ fontSize: 16, flex: 'none' }}>💤</span>
          <div style={{ lineHeight: 1.1, textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)' }}>
              RECUPERAÇÃO
            </div>
          </div>
        </button>
      </div>
      {pop === 'cond' || pop === 'efeitos' ? (
        <>
          <Scrim onClick={() => setPop(null)} />
          <div
            style={{
              ...popStyle,
              left: 0,
              right: 'auto',
              width: 'calc(50% - 6px)',
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {COND_GRUPOS.map((g) => {
              // O MESMO corpo serve pros dois popovers — muda só a lista.
              const doGrupo = (pop === 'efeitos' ? efeitoChips : condChips).filter(
                (c) => c.grupo === g.id,
              )
              if (!doGrupo.length) return null
              return (
                <div key={g.id}>
                  <div
                    style={{
                      fontFamily: 'var(--mono)',
                      fontSize: 9.5,
                      letterSpacing: '.14em',
                      color: g.cor,
                      marginBottom: 9,
                    }}
                  >
                    {g.titulo}
                  </div>
                  <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                    {doGrupo.map((c) => {
                      const on = condOn[c.nome] ? 1 : 0
                      const desc = descByLabel.get(c.nome)
                      const sel = desc?.numericSelector
                      // Escalável (Escalavel N nas Elementos_de_Regra) ou
                      // acumulável do catálogo do plugin (Lento/Acelerado).
                      const scaleMax = inter.catalog.get(c.nome)?.scaleMax ?? 1
                      const acumulavel = !sel && (scaleMax > 1 || COND_ACUMULAVEIS.has(c.nome))
                      const state = interState.condicoes[c.nome]
                      const savedNs =
                        state && typeof state === 'object'
                          ? (state as { numericSelector?: number }).numericSelector
                          : undefined
                      const cur = savedNs ?? (desc ? defaultNumericSelector(desc, magiasPotencia) ?? 0 : 0)
                      const value = Math.max(1, toMultiplier(state))
                      const hasControls = on === 1 && (Boolean(sel) || acumulavel)
                      const miniBtn = (enabled: boolean): CSSProperties => ({
                        width: 22,
                        height: 22,
                        flex: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--card)',
                        border: `1px solid color-mix(in srgb,${c.cor} 45%,var(--line2))`,
                        color: enabled ? c.cor : 'var(--muted)',
                        fontFamily: 'var(--mono)',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: enabled ? 'pointer' : 'default',
                        opacity: enabled ? 1 : 0.45,
                      })
                      return (
                        <span
                          key={c.nome}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 6px 6px 13px',
                            background: `color-mix(in srgb,${c.cor} ${10 + on * 14}%,var(--panel))`,
                            border: `1px solid color-mix(in srgb,${c.cor} ${35 + on * 45}%,var(--line2))`,
                            clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
                          }}
                        >
                          <span style={{ fontSize: 13 }}>{c.ic}</span>
                          <span
                            // #12: resumo da condição no hover/tap (title nativo) —
                            // antes não dava pra ver o que a condição faz em combate.
                            title={c.resumo || undefined}
                            style={{
                              fontWeight: 600,
                              fontSize: 13,
                              color: on ? c.cor : 'var(--text)',
                              cursor: c.resumo ? 'help' : undefined,
                            }}
                          >
                            {reskinName(c.rotulo ?? c.nome)}
                          </span>
                          {on === 1 && sel && desc ? (
                            // Counter `− 🌟 N +` do plugin (condicoes-selectors
                            // .ts:20-93): 🌟 só no label Potência Mágica;
                            // clamp por step; disabled nos extremos.
                            <span
                              title={sel.label}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            >
                              <button
                                title={`Diminuir ${sel.label}`}
                                disabled={cur <= sel.min}
                                onClick={() =>
                                  writeNumericSelector(c.nome, desc, Math.max(sel.min, cur - sel.step))
                                }
                                style={miniBtn(cur > sel.min)}
                              >
                                {tokens.emojis.ui.Decrement}
                              </button>
                              <span
                                style={{
                                  fontFamily: 'var(--mono)',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: 'var(--text)',
                                }}
                              >
                                {isPotenciaLabel(sel.label)
                                  ? `${tokens.emojis.subcategoria.PotenciaMagica} ${cur}`
                                  : String(cur)}
                              </span>
                              <button
                                title={`Aumentar ${sel.label}`}
                                disabled={cur >= sel.max}
                                onClick={() =>
                                  writeNumericSelector(c.nome, desc, Math.min(sel.max, cur + sel.step))
                                }
                                style={miniBtn(cur < sel.max)}
                              >
                                {tokens.emojis.ui.Increment}
                              </button>
                            </span>
                          ) : null}
                          {on === 1 && desc?.aplicacao === 'ArmaSelecionada' && armaNames.length > 0 ? (
                            // #467: arma ALVO do encantamento (plugin
                            // condicoes-ativas.ts:182) — mostra e troca.
                            <select
                              aria-label={`Arma de ${c.nome}`}
                              value={(() => {
                                const st = interState.condicoes[c.nome]
                                const w =
                                  st && typeof st === 'object'
                                    ? str((st as Record<string, unknown>)['weaponSelector'])
                                    : ''
                                return w || armaNames[0]!
                              })()}
                              onChange={(e) => writeWeaponSelector(c.nome, e.target.value)}
                              style={{
                                maxWidth: 120,
                                fontFamily: 'var(--mono)',
                                fontSize: 11,
                                background: 'var(--card)',
                                border: '1px solid var(--line2)',
                                color: 'var(--text)',
                                padding: '2px 4px',
                              }}
                            >
                              {armaNames.map((a) => (
                                <option key={a} value={a}>
                                  {linkLabelDisplay(a)}
                                </option>
                              ))}
                            </select>
                          ) : null}
                          {on === 1 && acumulavel ? (
                            // Contagem `[N] − +` do plugin (condicoes-ativas
                            // .ts:131-166): qty visível quando >1; escaláveis
                            // clampam no scaleMax da nota (engine idem).
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              {value > 1 ? (
                                <span
                                  style={{
                                    fontFamily: 'var(--mono)',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: 'var(--text)',
                                  }}
                                >
                                  {value}
                                </span>
                              ) : null}
                              <button
                                title={`Diminuir ${c.nome}`}
                                disabled={value <= 1}
                                onClick={() => writeCondValue(c.nome, value - 1)}
                                style={miniBtn(value > 1)}
                              >
                                {tokens.emojis.ui.Decrement}
                              </button>
                              <button
                                title={`Aumentar ${c.nome}`}
                                disabled={scaleMax > 1 && value >= scaleMax}
                                onClick={() => writeCondValue(c.nome, value + 1)}
                                style={miniBtn(!(scaleMax > 1 && value >= scaleMax))}
                              >
                                {tokens.emojis.ui.Increment}
                              </button>
                            </span>
                          ) : null}
                          <button
                            onClick={() => toggleCond(c.nome)}
                            title={hasControls ? `Remover ${c.nome}` : undefined}
                            style={{
                              width: 24,
                              height: 24,
                              flex: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: `color-mix(in srgb,${c.cor} ${20 + on * 60}%,var(--card))`,
                              border: `1px solid color-mix(in srgb,${c.cor} 45%,var(--line2))`,
                              color: on ? '#fff' : c.cor,
                              fontFamily: 'var(--mono)',
                              fontWeight: 700,
                              fontSize: 14,
                              cursor: 'pointer',
                            }}
                          >
                            {on ? (hasControls ? '×' : '−') : '+'}
                          </button>
                        </span>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      ) : null}

      {pop === 'recup' ? (
        <>
          <Scrim onClick={() => setPop(null)} />
          <div
            style={{
              ...popStyle,
              left: 'auto',
              right: 0,
              width: 'calc(50% - 6px)',
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {recupChips.map((c) => (
                <span
                  key={c.n}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 9,
                    padding: '7px 7px 7px 14px',
                    background: `color-mix(in srgb,#43a06a ${c.on ? 16 : 0}%,var(--panel))`,
                    border: `1px solid color-mix(in srgb,#43a06a ${30 + (c.on ? 45 : 0)}%,var(--line2))`,
                    clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{c.n}</span>
                  <button
                    onClick={c.toggle}
                    style={{
                      width: 26,
                      height: 26,
                      flex: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'var(--card)',
                      border: '1px solid var(--line2)',
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    {c.ic}
                  </button>
                </span>
              ))}
            </div>
            {/* #570 (paridade #152/#205 do plugin): USOS de habilidades e
                técnicas (`usos_nome::`/`usos_freq::` — Curativo Herbal 4/dia),
                contados em Interativa.Usos_Recursos[`tec:`/`hab:`] como o
                plugin grava; Descansar/Dormir restauram pelo sufixo da freq. */}
            {usosHabTec.length ? (
              <div>
                <div
                  style={{
                    fontFamily: 'var(--mono)',
                    fontSize: 9.5,
                    letterSpacing: '.14em',
                    color: 'var(--muted)',
                    marginBottom: 9,
                  }}
                >
                  USOS DE HABILIDADES E TÉCNICAS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {usosHabTec.map((it) => {
                    const cur = interState.usos[it.key] !== undefined ? num(interState.usos[it.key]) : it.max
                    return (
                      <div
                        key={it.key}
                        data-uso={it.key}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
                      >
                        <ItemHover doc={refs.refDoc(`[[${it.nota}]]`)} fullBody>
                          <span style={{ fontWeight: 600, fontSize: 13 }}>{reskinName(it.label ?? it.nota ?? it.key)}</span>
                        </ItemHover>
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{reskinName(it.nota ?? '')}</span>
                        <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--muted)', marginLeft: 'auto' }}>
                          {it.freq}
                        </span>
                        <span data-dots="">
                          <UsoDots cur={cur} max={it.max} onToggle={(next) => setUsoHab(it.key, next)} />
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
            <div>
              <div
                style={{
                  fontFamily: 'var(--mono)',
                  fontSize: 9.5,
                  letterSpacing: '.14em',
                  color: 'var(--muted)',
                  marginBottom: 9,
                }}
              >
                DESCANSO
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {/* #227: mecânica do plugin (Descansar restaura Moral+EM+usos
                    por minuto; Dormir restaura tudo — EV por nível). */}
                {[
                  { ic: tokens.emojis.subcategoria.Descansar, l: 'Descansar', modo: 'descansar' as const },
                  { ic: tokens.emojis.subcategoria.Dormir, l: 'Dormir', modo: 'dormir' as const },
                ].map((b) => (
                  <button
                    key={b.l}
                    // Feedback do clique (sugestão de jogador, 2026-10-29): cor
                    // no :active e realce curto depois (app.css).
                    className="combate-descanso-btn"
                    data-feito={descansoFeito === b.modo ? '' : undefined}
                    onClick={() => {
                      descansar(b.modo)
                      setDescansoFeito(b.modo)
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '9px 16px',
                      color: 'var(--text)',
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: 'pointer',
                      clipPath: clip(8),
                    }}
                  >
                    <span style={{ fontSize: 15 }}>{b.ic}</span> {b.l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ===================== sub-aba ATAQUES ===================== */

/** Figura da arma no ATAQUE (issue #77): a IMAGEM DA ARMA (weaponImageUrl) com
 *  a imagem da imbuição/propriedade PEQUENA no canto inferior direito — mesmo
 *  padrão do selo de obra-prima da armadura (#65: overlay absoluto). Sem imagem
 *  da arma → o emoji do grupo, como o design (Companion App.dc.html:429). */
function AtaqueArmaFigura({
  img,
  propImg,
  emoji,
}: {
  img: string | null
  propImg: string | null
  emoji: string
}) {
  if (!img) return <span style={{ fontSize: 19, flex: 'none' }}>{emoji}</span>
  return (
    <span
      style={{
        position: 'relative',
        flex: 'none',
        width: 42,
        height: 42,
        background: 'var(--card)',
        border: '1px solid var(--line2)',
        clipPath: clip(8),
        backgroundImage: `url("${img}")`,
        backgroundSize: 'contain',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center',
      }}
    >
      {propImg ? (
        <span
          aria-label="Propriedade"
          style={{
            position: 'absolute',
            right: -4,
            bottom: -4,
            width: 20,
            height: 20,
            backgroundImage: `url("${propImg}")`,
            backgroundSize: 'contain',
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'center',
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </span>
  )
}

/** Toggles POR-ARMA das propriedades interativas (Segurar com Duas Mãos, Atacar
 *  Além do Alcance, Propulsão…) — cada um liga/desliga per-arma + ajustador
 *  numérico. Espelho do renderArmaPropertyToggles do plugin. */
function ArmaPropToggles({
  toggles,
  armaBasename,
  isOn,
  onToggle,
  curSel,
  onSel,
}: {
  toggles: EffectDescriptor[]
  armaBasename: string
  isOn: (label: string) => boolean
  onToggle: (d: EffectDescriptor) => void
  curSel: (d: EffectDescriptor) => number
  onSel: (d: EffectDescriptor, n: number) => void
}) {
  if (!toggles.length) return null
  const adjBtn: CSSProperties = {
    width: 18,
    height: 18,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--card)',
    border: '1px solid var(--line2)',
    color: 'var(--text)',
    fontFamily: 'var(--mono)',
    fontWeight: 700,
    cursor: 'pointer',
    borderRadius: 3,
  }
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingLeft: 60, marginTop: 2 }}>
      {toggles.map((d) => {
        const on = isOn(d.label)
        const ic = on ? d.parameters['IconeLigado'] || '✅' : d.parameters['IconeDesligado'] || '🚫'
        const sel = d.numericSelector
        const cur = curSel(d)
        return (
          <span
            key={d.label}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 9px',
              background: on ? 'color-mix(in srgb,var(--accent) 14%,var(--panel))' : 'var(--panel)',
              border: `1px solid ${on ? 'color-mix(in srgb,var(--accent) 45%,var(--line2))' : 'var(--line2)'}`,
              clipPath: clip(6),
              fontSize: 11.5,
            }}
          >
            <button
              onClick={() => onToggle(d)}
              title={on ? `Desativar ${reskinText(d.label)}` : `Ativar ${reskinText(d.label)} pra ${reskinName(armaBasename)}`}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 13, padding: 0, lineHeight: 1 }}
            >
              {ic}
            </button>
            <span style={{ color: on ? 'var(--accent)' : 'var(--text)', fontWeight: on ? 700 : 500 }}>{d.label}</span>
            {on && sel ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => onSel(d, Math.max(sel.min, cur - sel.step))}
                  disabled={cur <= sel.min}
                  title={`Diminuir ${sel.label}`}
                  style={{ ...adjBtn, opacity: cur <= sel.min ? 0.4 : 1 }}
                >
                  −
                </button>
                <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, minWidth: 14, textAlign: 'center' }}>{cur}</span>
                <button
                  onClick={() => onSel(d, Math.min(sel.max, cur + sel.step))}
                  disabled={cur >= sel.max}
                  title={`Aumentar ${sel.label}`}
                  style={{ ...adjBtn, opacity: cur >= sel.max ? 0.4 : 1 }}
                >
                  +
                </button>
              </span>
            ) : null}
          </span>
        )
      })}
    </div>
  )
}

/** Aspecto da Forma Feral: liga/desliga, EM investida e (no Elemental) o
 *  elemento. */
function AspectoChip({
  desc,
  on,
  seletores,
  onToggle,
  onSel,
}: {
  desc: EffectDescriptor
  on: boolean
  seletores: Record<string, unknown>
  onToggle: () => void
  onSel: (chave: string, valor: unknown) => void
}) {
  const em = desc.numericSelector
  const chaveEm = em ? `${desc.label}::${em.label}` : ''
  const atual = em ? num(seletores[chaveEm] ?? em.min) : 0
  const passo: CSSProperties = {
    width: 20,
    height: 20,
    background: 'var(--card)',
    border: '1px solid var(--line2)',
    color: 'var(--text)',
    fontFamily: 'var(--mono)',
    fontWeight: 700,
    cursor: 'pointer',
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        flexWrap: 'wrap',
        padding: '6px 11px',
        background: on ? 'color-mix(in srgb,var(--accent) 18%,var(--panel))' : 'var(--panel)',
        border: `1px solid color-mix(in srgb,var(--accent) ${on ? 70 : 28}%,var(--line2))`,
        fontSize: 13,
      }}
    >
      <button
        onClick={onToggle}
        aria-pressed={on}
        style={{ background: 'transparent', border: 'none', color: 'var(--text)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
      >
        {on ? desc.parameters['IconeLigado'] || '✅' : desc.parameters['IconeDesligado'] || '🚫'} {reskinName(desc.label)}
      </button>
      {on && em ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            title={`Diminuir ${em.label} (${desc.label})`}
            disabled={atual <= em.min}
            onClick={() => onSel(chaveEm, Math.max(em.min, atual - em.step))}
            style={{ ...passo, opacity: atual <= em.min ? 0.4 : 1 }}
          >
            −
          </button>
          <span style={{ fontFamily: 'var(--mono)', fontWeight: 700 }}>{atual} EM</span>
          <button
            title={`Aumentar ${em.label} (${desc.label})`}
            disabled={atual >= em.max}
            onClick={() => onSel(chaveEm, Math.min(em.max, atual + em.step))}
            style={{ ...passo, opacity: atual >= em.max ? 0.4 : 1 }}
          >
            +
          </button>
        </span>
      ) : null}
      {on
        ? desc.selectors.map((s) => (
            <select
              key={s.label}
              aria-label={`${s.label} (${desc.label})`}
              value={str(seletores[`${desc.label}::${s.label}`]) || s.options[0]}
              onChange={(e) => onSel(`${desc.label}::${s.label}`, e.target.value)}
              style={{ background: 'var(--card)', border: '1px solid var(--line2)', color: 'var(--text)', fontSize: 11 }}
            >
              {s.options.map((o) => (
                <option key={o} value={o}>
                  {reskinText(o)}
                </option>
              ))}
            </select>
          ))
        : null}
    </span>
  )
}

function AtaquesPanel({ doc, refs, inter }: { doc: VaultDoc; refs: HeroRefs; inter: InterativaCtxState }) {
  const model = useHeroModel(doc, 'combate')
  const assets = useAssetIndex()
  // Forma Feral: as regras rodam sobre a ficha "na forma" pra que os bônus de
  // ataque desarmado alcancem os ataques naturais.
  const forma = inter.forma
  const fmRegras = useMemo(
    () => (forma ? fmNaForma(model.fm, forma, inter.refDoc) : model.fm),
    [model.fm, forma, inter.refDoc],
  )
  const rules = useHeroRules(fmRegras)
  // Base derivada (atributos/proficiência de ataque cascateados); Efeitos
  // Interativos (Vantagem de Combate, Apunhalante…) somam por cima via inter.ctx.
  const fm = rules?.derivedFm ?? fmRegras
  const { values: attrs } = heroAtributos(fm)
  const profAtaque = str(fmPath(fm, 'Ataques', 'Proficiencia'))
  const armasFm = (fmPath(fm, 'Inventario', 'Armas', 'Lista') ?? []) as Record<string, unknown>[]
  // #489: armas naturais/especiais de Ataques.Lista (Arte Marcial do Monge,
  // Companheiro Animal…) entram na MESMA pipeline das equipadas (stats da nota
  // via refDoc) — espelho de getAllAtaques do plugin (all-ataques.ts:16-23).
  const naturaisFm = ((fmPath(fm, 'Ataques', 'Lista') ?? []) as Record<string, unknown>[]).filter(
    (r) => str(r['Nome']) !== 'Manobras',
  )
  // Ataques CUSTOM (efeito `tipo: Arma`, ex.: garras do Garras do Rei-Mago):
  // resolvidos pelo FOR do herói e injetados na lista como se fossem armas
  // (mesma pipeline de dano/AdO/tooltip). `__custom` carrega os stats inline.
  // #393: passa AGI também — a propriedade Precisa faz o ataque custom usar
  // max(FOR, AGI) (empate em FOR), igual às armas do inventário.
  // na Forma Feral não se empunha nada, nem os ataques de artefato
  const customAtaques = forma ? [] : collectCustomAtaques(inter.descriptors, attrs['FOR'] ?? 0, attrs['AGI'] ?? 0)
  // bônus de item das regras de "ataques desarmados" (Pulseira da Potência): o
  // merge não os distribui por linha, e os ataques da forma são desarmados
  const empunhadas = forma
    ? armasFm.map((a) => ({
        ...a,
        Bonus_Item: Math.max(num(a['Bonus_Item']), num(rules?.calculated?.['Ataques.Lista.{Desarmadas}.Bonus_Item'])),
      }))
    : armasFm
  const armas: Record<string, unknown>[] = [
    ...empunhadas,
    ...naturaisFm,
    ...customAtaques.map((c) => ({
      Nome: c.link,
      Atributo: c.atributo,
      Bonus_Item: c.bonusItem,
      Bonus_Especial: 0,
      Categoria: '',
      Propriedade: '',
      __custom: c,
    })),
  ]
  // Regra do compêndio de cada PROPRIEDADE de arma (Precisa/Arremesso/…) pro
  // tooltip. Propriedade parametrizada ("Arremesso 3", "Recarga 2") → resolve o
  // doc-base ("Arremesso") tirando o número; o texto exibido mantém o parâmetro.
  const propBase = (p: string) => p.replace(/\s+\d+(\/\d+)?\s*$/, '').trim()
  const propRuleDoc = useNamedDocs([
    ...[...armasFm, ...naturaisFm].flatMap((a) =>
      wikiLabels(docField(inter.refDoc(a['Nome']), 'propriedades')).map(propBase),
    ),
    ...customAtaques.flatMap((c) => wikiLabels(c.propriedades).map(propBase)),
  ])
  const interState = interativa(fm)
  const efeitos = (fmPath(fm, 'Interativa', 'Efeitos_Ativos') ?? {}) as Record<string, unknown>
  // Chips do design = toggles REAIS da engine (ancoragem AtaquesEAcoes do
  // plugin): Vantagem de Combate → Condicoes_Ativas (catálogo "Somar
  // Condicao.Ataque 2" + Apunhalante via guard); Acerto Decisivo →
  // Efeitos_Ativos (builtin DadoDecisivo/DadoOportunidade).
  const chipOn = (n: string) =>
    isCondicaoOn(interState.condicoes[n]) || isEfeitoOn(efeitos[n])
  const toggleChip = (nome: string) => {
    // DESLIGAR remove o label dos DOIS mapas — dual-delete do plugin
    // (mount-interativa-toggle.ts:191-193). O plugin grava Estados nos dois
    // (dual-write) e a engine lê o OR (guard-evaluator dual-check), então
    // apagar de um só deixava o chip preso ligado e o dano congelado quando
    // o FM veio da vault com o estado salvo (#219 — Dante importado).
    if (chipOn(nome)) {
      if (nome in interState.condicoes) {
        const next = { ...interState.condicoes }
        delete next[nome]
        model.setVolatile('Interativa.Condicoes_Ativas', next)
      }
      if (nome in efeitos) {
        const next = { ...efeitos }
        delete next[nome]
        model.setVolatile('Interativa.Efeitos_Ativos', next)
      }
      return
    }
    // LIGAR: condições do catálogo (VC) → Condicoes_Ativas, como o chip da
    // Lista de Condições do plugin (Estados aceitam esse mapa via fallback);
    // efeitos builtin/Estado fora do catálogo (Acerto Decisivo) →
    // Efeitos_Ativos.
    if (inter.catalog.has(nome)) {
      model.setVolatile('Interativa.Condicoes_Ativas', {
        ...interState.condicoes,
        [nome]: { value: 1 },
      })
      return
    }
    model.setVolatile('Interativa.Efeitos_Ativos', { ...efeitos, [nome]: { on: true } })
  }
  const setUso = (key: string, next: number) =>
    model.setVolatile('Interativa.Usos_Recursos', { ...interState.usos, [key]: next })

  // F2 (#347): chips de AÇÃO LOCAL derivados dos DESCRIPTORS — o equivalente da
  // Lista de Efeitos do plugin ancorada nos ataques (Ato Inspirador modifica
  // dano de arma). Próprios e COMPARTILHADOS por aliado ("(de X)"); estado em
  // Efeitos_Ativos[stateKey] (isEffectActive: AçãoLocal lê Efeitos_Ativos, com
  // chave composta pro shared). Nada hardcodado: label/ícone vêm do bloco.
  const acaoLocalChips = (() => {
    const outMap = new Map<string, { key: string; rotulo: string; ic: string; desc: EffectDescriptor }>()
    for (const d of inter.descriptors) {
      // e os ESTADOS que a nota ancora nos ataques (`visual.ancorar`: Alvo de
      // Caça, Primeiro Ataque) — os que já são chip de combate ficam de fora
      const estadoAncorado =
        d.tipo === 'Estado' &&
        d.origem !== 'Propriedade' &&
        !d.sharedFrom &&
        d.parameters['Ancorar'] === 'AtaquesEAcoes' &&
        !dependeDeForma(d) &&
        !COMB_CHIPS.some((c) => c.n === d.label)
      if (d.tipo !== 'AçãoLocal' && !estadoAncorado) continue
      if (d.sharedFrom && !(d.escopo === 'CompartilhadoGrupo' || d.compartilhar === 'Grupo')) continue
      const key = composeStateKey(d.label, d.sharedFrom)
      if (outMap.has(key)) continue
      outMap.set(key, {
        key,
        rotulo: d.sharedFrom ? `${d.label} (de ${d.sharedFrom})` : d.label,
        ic: d.parameters['IconeLigado'] || tokens.emojis.subcategoria.Condicao,
        desc: d,
      })
    }
    return [...outMap.values()]
  })()
  // Report 6729da6f ("Ato Inspirador não tá alterando o dano"): paridade com o
  // createOnToggleAnchored do plugin (mount-interativa-toggle.ts:38-130) —
  // (a) STORAGE DUAL: liga grava em Condicoes_Ativas {value:1} E Efeitos_Ativos
  //     {on:true} (chave composta); desliga remove dos DOIS;
  // (b) CASCADE links.requer: ligar X com requer=[Y] também ATIVA Y ("sem Y
  //     ativo não tem efeito — a ativação implícita é o esperado"). Requeridos
  //     = interseção dos guards Estado/Condição comuns a TODOS os modifiers
  //     (collectRequeridosFromDescriptor:205-224); shared ativa o requerido do
  //     MESMO aliado.
  const collectRequeridos = (d: EffectDescriptor): string[] => {
    const mods = d.modifiers ?? []
    if (!mods.length) return []
    const stripWl = (s: string) => s.replace(/^\[\[|\]\]$/g, '').split('|').pop()?.trim() ?? s
    let common: Set<string> | null = null
    for (const mod of mods) {
      const labels = new Set<string>()
      for (const g of mod.guards ?? []) {
        if (g.kind === 'Estado' || g.kind === 'Condição') labels.add(stripWl(g.value))
      }
      if (common === null) common = labels
      else {
        const prev: string[] = [...common]
        common = new Set(prev.filter((x) => labels.has(x)))
      }
    }
    return [...(common ?? [])]
  }
  const toggleAcaoLocal = (chip: { key: string; desc: EffectDescriptor }) => {
    const { key, desc } = chip
    const condMap = { ...interState.condicoes }
    const efMap = { ...efeitos }
    if (isEfeitoOn(efMap[key]) || isCondicaoOn(condMap[key])) {
      delete condMap[key]
      delete efMap[key]
      model.setVolatile('Interativa.Condicoes_Ativas', condMap)
      model.setVolatile('Interativa.Efeitos_Ativos', efMap)
      return
    }
    for (const reqLabel of collectRequeridos(desc)) {
      const reqDesc =
        inter.descriptors.find(
          (d) => d.label === reqLabel && (d.sharedFrom ?? null) === (desc.sharedFrom ?? null),
        ) ?? inter.descriptors.find((d) => d.label === reqLabel)
      const reqKey = composeStateKey(reqLabel, reqDesc?.sharedFrom)
      if (condMap[reqKey] || isEfeitoOn(efMap[reqKey])) continue
      condMap[reqKey] = { value: 1 }
      if (reqDesc?.tipo !== 'Condição') efMap[reqKey] = { on: true }
    }
    condMap[key] = { value: 1 }
    efMap[key] = { on: true }
    model.setVolatile('Interativa.Condicoes_Ativas', condMap)
    model.setVolatile('Interativa.Efeitos_Ativos', efMap)
  }

  // #9/#4 + Alcance/Propulsão: TOGGLES POR-ARMA das PROPRIEDADES (Segurar com Duas
  // Mãos, Atacar Além do Alcance, Propulsão…). São efeitos `origem: Propriedade`,
  // `aplicacao: ArmaSelecionada` (per-arma via weaponSelector) com ajustador
  // numérico opcional — espelho do renderArmaPropertyToggles do plugin. O motor
  // (guard-evaluator/build-effect-context) já aplica via weaponSelector.
  const magiasPotencia = num(fmPath(fm, 'Magias', 'Potencia'))
  const propToggleDescs = inter.descriptors.filter(
    (d) => d.origem === 'Propriedade' && !d.sharedFrom && (d.tipo === 'Estado' || d.tipo === 'Condição'),
  )
  const sourceNoteBase = (sn: string) => sn.split('/').pop()?.replace(/\.md$/i, '') ?? sn
  const togglesForArma = (propBasenames: string[]): EffectDescriptor[] => {
    if (!propToggleDescs.length) return []
    const set = new Set(propBasenames.map((p) => p.replace(/\s+\d+(\/\d+)?\s*$/, '').trim()))
    return propToggleDescs.filter((d) => set.has(sourceNoteBase(d.sourceNote)))
  }
  const armaLinkOf = (b: string) => `[[${b}]]`
  // ATAQUE LOCAL (Ataque Poderoso): técnica que é um ataque com UMA arma — o
  // botão fica na linha de cada arma que ela aceita.
  const ataqueLocalDescs = [
    ...new Map(
      inter.descriptors.filter((d) => d.tipo === 'AtaqueLocal' && !d.sharedFrom).map((d) => [d.label, d]),
    ).values(),
  ]
  const ataquesLocaisDaArma = (armaBasename: string): EffectDescriptor[] =>
    ataqueLocalDescs.filter((d) => efeitoServeNaArma(inter.model, d, armaBasename, inter.armaPropsLookup))
  const ehAtaqueLocal = (label: string) => ataqueLocalDescs.some((d) => d.label === label)
  // O toggle de uma propriedade também aparece LIGADO quando um efeito
  // PASSIVO da MESMA nota já está valendo — é o caso do Fatal no Acerto
  // Decisivo (a nota declara `links.requer`). Nada de nome no código: só
  // passivo cujos modificadores dependem de estados, todos ligados.
  const togglePorLabel = new Map(propToggleDescs.map((d) => [d.label, d]))
  const passivoDaNotaEmVigor = (label: string): boolean => {
    const d = togglePorLabel.get(label)
    if (!d) return false
    return inter.descriptors.some((p) => {
      if (p.tipo !== 'Passivo' || p.sourceNote !== d.sourceNote || !p.modifiers.length) return false
      return p.modifiers.every((m) => {
        const estados = m.guards.filter((g) => g.kind === 'Estado')
        // o `requer` vira guard com o rótulo em wikilink ("[[Acerto
        // Decisivo]]"); o estado é guardado pelo rótulo cru
        return estados.length > 0 && estados.every((g) => chipOn(wikiTarget(g.value)))
      })
    })
  }
  const armaPropOn = (label: string, armaLink: string) => {
    const st = interState.condicoes[label]
    return (
      isCondicaoOn(st) &&
      (!ehAtaqueLocal(label) || isEfeitoOn(efeitos[label])) &&
      typeof st === 'object' &&
      (st as { weaponSelector?: string }).weaponSelector === armaLink
    )
  }
  const toggleArmaProp = (d: EffectDescriptor, armaBasename: string) => {
    const armaLink = armaLinkOf(armaBasename)
    const next = { ...interState.condicoes }
    const desligando = armaPropOn(d.label, armaLink)
    // o motor lê AtaqueLocal em Efeitos_Ativos; a arma escolhida, na condição
    if (d.tipo === 'AtaqueLocal') {
      const nextEfeitos = { ...efeitos }
      if (desligando) delete nextEfeitos[d.label]
      else nextEfeitos[d.label] = { on: true }
      model.setVolatile('Interativa.Efeitos_Ativos', nextEfeitos)
    }
    if (desligando) {
      delete next[d.label]
    } else {
      const sel = d.numericSelector
      next[d.label] = {
        value: 1,
        weaponSelector: armaLink,
        ...(sel ? { numericSelector: defaultNumericSelector(d, magiasPotencia) ?? sel.min } : {}),
      }
    }
    model.setVolatile('Interativa.Condicoes_Ativas', next)
  }
  const setArmaPropSel = (d: EffectDescriptor, armaBasename: string, n: number) => {
    const armaLink = armaLinkOf(armaBasename)
    const st = interState.condicoes[d.label]
    const base = st && typeof st === 'object' ? (st as Record<string, unknown>) : {}
    model.setVolatile('Interativa.Condicoes_Ativas', {
      ...interState.condicoes,
      [d.label]: { ...base, value: 1, weaponSelector: armaLink, numericSelector: n },
    })
  }

  // Manobras: linha padrão de Ataques.Lista (mod usa a proficiência de ataque)
  // + delta da Interativa (key `manobra` — inclui ManobrasPorItemDaArma).
  const manobraRow = ((fmPath(fm, 'Ataques', 'Lista') ?? []) as ProfRow[]).find(
    (r) => str(r.Nome) === 'Manobras',
  )
  const manobraBase = manobraRow
    ? rowMod({ ...manobraRow, Proficiencia: profAtaque }, attrs)
    : null
  const manobraApplied = applyTarget(inter.ctx, { kind: 'number', key: 'manobra' })
  const manobraMod = manobraBase !== null ? manobraBase + manobraApplied.delta : null
  // Regra do compêndio de cada manobra (Derrubar/Agarrar/Desarmar) pro tooltip.
  const manobraRuleDoc = useNamedDocs([...MANOBRAS])
  const habilidadeDaForma = useNamedDocs(forma?.habilidades ?? [])
  /** Na Forma Feral, só as manobras da forma. */
  const manobras: readonly string[] = forma ? forma.manobras : MANOBRAS
  const formas = formasDoHeroi(fm, inter.refDoc)
  // Uma forma por vez: ligar uma dissipa a outra.
  const toggleForma = (f: FormaFeral) => {
    const nextEfeitos = { ...efeitos }
    const nextCond = { ...interState.condicoes }
    for (const outra of formas) {
      delete nextEfeitos[outra.label]
      delete nextCond[outra.label]
    }
    if (forma?.label !== f.label) nextEfeitos[f.label] = { on: true }
    // dissipar (ou trocar) a forma leva os aspectos junto
    for (const a of aspectos) delete nextEfeitos[a.label]
    model.setVolatile('Interativa.Efeitos_Ativos', nextEfeitos)
    model.setVolatile('Interativa.Condicoes_Ativas', nextCond)
  }
  const aspectos = [...new Map(inter.descriptors.filter(ehAspecto).map((d) => [d.label, d])).values()]
  const seletores = (fmPath(fm, 'Interativa', 'Seletores') ?? {}) as Record<string, unknown>
  // O estado do aspecto vive em Efeitos_Ativos + Seletores (nunca nas
  // condições, senão ele apareceria na lista de CONDIÇÕES).
  const toggleAspecto = (d: EffectDescriptor) => {
    const nextEfeitos = { ...efeitos }
    if (isEfeitoOn(nextEfeitos[d.label])) delete nextEfeitos[d.label]
    else {
      nextEfeitos[d.label] = { on: true }
      const nextSel = { ...seletores }
      if (d.numericSelector) nextSel[`${d.label}::${d.numericSelector.label}`] ??= d.numericSelector.min
      const circulo = elementosDoCirculo(fm)
      for (const s of d.selectors) {
        nextSel[`${d.label}::${s.label}`] ??= s.options.find((o) => circulo.includes(o)) ?? s.options[0]
      }
      model.setVolatile('Interativa.Seletores', nextSel)
    }
    model.setVolatile('Interativa.Efeitos_Ativos', nextEfeitos)
  }
  const setSeletor = (chave: string, valor: unknown) =>
    model.setVolatile('Interativa.Seletores', { ...seletores, [chave]: valor })

  const rowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    // Report 8291a0a7 (mobile): sem espaço, os chips de DANO e AdO quebram pra
    // linha de baixo em vez de estourar/cortar (flex-wrap; rowGap mais justo).
    flexWrap: 'wrap',
    gap: 15,
    rowGap: 8,
    padding: '13px 16px',
    background: 'var(--panel)',
    border: '1px solid var(--line)',
    clipPath: clip(13),
  }

  /** Modificador de ataque da linha — mesmo cálculo do acerto exibido. */
  const modDaLinha = (arma: Record<string, unknown>): number => {
    const cust = arma['__custom'] as CustomAtaque | undefined
    const basename = cust
      ? cust.label
      : (wikiTarget(str(arma['Nome'])).split('/').pop() ?? linkLabel(str(arma['Nome'])))
    const grupo = (cust ? cust.grupo : str(fmOf(refs.refDoc(arma['Nome']))['grupo'])).toLowerCase().trim()
    const atributo = atributoDeAtaqueDaArma(grupo, arma['Atributo'])
    const base = rowMod(
      {
        Atributo: atributo,
        Proficiencia: profArmaEfetiva(profAtaque, grupo, basename, fm),
        Bonus_Item: num(arma['Bonus_Item']),
        Bonus_Especial: num(arma['Bonus_Especial']),
      },
      attrs,
    )
    return base + applyTarget(inter.ctx, { kind: 'attack', attr: atributo as AtributoId, sourceId: basename }).delta
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 2 }}>
        {COMB_CHIPS.map((c) => {
          const on = chipOn(c.n) ? 1 : 0
          return (
            <button
              key={c.id}
              onClick={() => toggleChip(c.n)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                padding: '8px 15px',
                background: `color-mix(in srgb,${c.cor} ${8 + on * 16}%,var(--panel))`,
                border: `1px solid color-mix(in srgb,${c.cor} ${32 + on * 48}%,var(--line2))`,
                color: on ? c.cor : 'var(--text)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
              }}
            >
              <span style={{ fontSize: 15 }}>{c.ic}</span>
              {c.n}
            </button>
          )
        })}
        {formas.map((f) => {
          const on = forma?.label === f.label ? 1 : 0
          return (
            <button
              key={f.label}
              onClick={() => toggleForma(f)}
              aria-pressed={on === 1}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                padding: '8px 15px',
                background: `color-mix(in srgb,var(--accent) ${8 + on * 16}%,var(--panel))`,
                border: `1px solid color-mix(in srgb,var(--accent) ${32 + on * 48}%,var(--line2))`,
                color: on ? 'var(--accent)' : 'var(--text)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
              }}
            >
              <span style={{ fontSize: 15 }}>{on ? f.iconeLigado : f.iconeDesligado}</span>
              {reskinName(f.label)}
            </button>
          )
        })}
        {forma
          ? aspectos.map((d) => (
              <AspectoChip
                key={d.label}
                desc={d}
                on={isEfeitoOn(efeitos[d.label])}
                seletores={seletores}
                onToggle={() => toggleAspecto(d)}
                onSel={setSeletor}
              />
            ))
          : null}
        {acaoLocalChips.map((c) => {
          const on = isEfeitoOn(efeitos[c.key]) || isCondicaoOn(interState.condicoes[c.key]) ? 1 : 0
          return (
            <button
              key={c.key}
              onClick={() => toggleAcaoLocal(c)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                padding: '8px 15px',
                background: `color-mix(in srgb,var(--accent) ${8 + on * 16}%,var(--panel))`,
                border: `1px solid color-mix(in srgb,var(--accent) ${32 + on * 48}%,var(--line2))`,
                color: on ? 'var(--accent)' : 'var(--text)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
              }}
            >
              <span style={{ fontSize: 15 }}>{c.ic}</span>
              {c.rotulo}
            </button>
          )
        })}
      </div>

      {/* Recursos de combate declarados nas notas (dados de comando…) — só
          aparece pra quem tem a habilidade que declara. */}
      <RecursosCombateRow doc={doc} refs={refs} inter={inter} />

      {/* Maior modificador de ataque primeiro (pedido do mestre,
          2026-10-29) — o número que a linha mostra (base + interativa). */}
      {ordemPorModDesc(armas, modDaLinha).map((i) => {
        const arma = armas[i]!
        const cust = arma['__custom'] as CustomAtaque | undefined
        const nome = cust ? cust.label : linkLabel(str(arma['Nome']))
        // nome EXIBIDO no mundo ativo (POA: Cauda de Dragão → Rabo de Arraia);
        // `nome` cru segue como chave de estado (usos/keys) — trocar de mundo não
        // pode perder o uso gasto de uma arma.
        const nomeExib = reskinName(nome)
        const prop = cust ? '' : linkLabel(str(arma['Propriedade']))
        // sourceId dos modificadores: label do custom (não casa imbuição — ok).
        const basename = cust ? cust.label : (wikiTarget(str(arma['Nome'])).split('/').pop() ?? nome)
        // Custom: o doc do artefato (via `link`) dá figura/hover; os stats vêm
        // inline (dano/tipo/propriedades já resolvidos por FOR).
        const armaDoc = inter.refDoc(arma['Nome'])
        // Base v2: stats da arma (dano/tipo/propriedades) estão no FRONTMATTER;
        // merge (inline vence em up/prev/next) pra ler nos dois formatos.
        const inline = cust
          ? { dano: cust.dano, tipo: cust.tipo, propriedades: cust.propriedades }
          : {
              ...((armaDoc?.frontmatter ?? {}) as Record<string, unknown>),
              ...((armaDoc?.inlineFields ?? {}) as Record<string, unknown>),
            }
        const danoRaw = unquote(str(inline['dano']))
        const grupoArma = (cust ? cust.grupo : str(fmOf(armaDoc)['grupo'])).toLowerCase().trim()
        // #374: proficiência EFETIVA com a arma — sem proficiência na
        // categoria (simples/marcial) nem na lista de Específicas, o rank
        // cai pra N (sem bônus de prof no acerto, sem dados extras, sem AdO).
        const profArma = profArmaEfetiva(profAtaque, grupoArma, basename, fm)
        // Arma de fogo acerta com AGI por REGRA (2026-09-10) — o FM da ficha
        // pode ter outro atributo (arma antiga, monstro), o grupo vence.
        const atributoArma = atributoDeAtaqueDaArma(grupoArma, arma['Atributo'])
        // dano exibido = calcDanoArma do plugin (dados base + prof) COM o
        // contexto de dano aplicado (applyDanoCtx: fixo/por-dado/passo de
        // dado/dados extras — Encantar Arma, Apunhalante, Ato Inspirador…).
        const calc = parseDanoArma(danoRaw)
        const danoRes = calc.die
          ? applyDanoCtx(
              { baseDice: calc.dice, profDice: PROF_DICE[profArma] ?? 0, dieSize: calc.die, offset: calc.offset },
              inter.ctx,
              basename,
            )
          : null
        const dano = danoRes ? danoRes.display : danoArmaDisplay(danoRaw, profArma)
        const propsNota = wikiLabels(inline['propriedades'])
        // Força insuficiente num arco também encurta o alcance
        const semForca = penalidadeDeForca(fm, { nome: basename, grupo: grupoArma, propriedades: propsNota })
        const props = semForca?.alcance
          ? propsNota.map((p) =>
              p.replace(/^Alcance (\d+)/, (_, n) => `Alcance ${Math.max(0, Number(n) + semForca.alcance)}`),
            )
          : propsNota
        const tipo = props.length ? props.join(' · ') : str(inline['tipo'])
        // TRAVA da propriedade `Inteligência X` (Armas Arcanônicas, 2026-09-10):
        // abaixo do INT exigido a arma não é usável — a linha mostra o motivo no
        // lugar do acerto/dano/AdO, em vez de números que ninguém pode rolar.
        const intExigido = exigenciaIntDaArma(inline['propriedades'])
        const travaInt = intExigido !== null && (attrs['INT'] ?? 0) < intExigido ? intExigido : null
        // AdO (a.ado do design): arma corpo-a-corpo/especial + prof>=A —
        // computeDanoAdO do plugin (Mestre +1 dado; canais ado/adoFixo;
        // técnicas não acumulam entre si).
        const adoRes =
          danoRes && ADO_GRUPOS.includes(grupoArma) && ['A', 'E', 'M'].includes(profArma)
            ? computeDanoAdO({ ...danoRes.adoInput, prof: profArma as 'A' | 'E' | 'M' })
            : null
        const tipoIco = tipoDanoEmoji(unquote(str(inline['tipo'])))
        const modBase = rowMod(
          {
            Atributo: atributoArma,
            Proficiencia: profArma,
            Bonus_Item: num(arma['Bonus_Item']),
            Bonus_Especial: num(arma['Bonus_Especial']),
          },
          attrs,
        )
        const modApplied = applyTarget(inter.ctx, {
          kind: 'attack',
          attr: atributoArma as AtributoId,
          sourceId: basename,
        })
        const mod = modBase + modApplied.delta
        const tier = tierLetter(arma['Categoria'])
        const propDoc = refs.refDoc(arma['Propriedade'])
        const usosMaxN = tier && efeitosAtivaveisEmUso(arma) ? usosPorTier(propDoc, tier) : null
        const usoKey = `arma:${nome}|prop:${prop}`
        const usoCur = interState.usos[usoKey] !== undefined ? num(interState.usos[usoKey]) : (usosMaxN ?? 0)
        const propResumo = wikiStrip(str(docField(propDoc, 'resumo')).replace(/^"|"$/g, ''))

        // Figura da arma + imbuição no canto (issue #77): imagem da carta da
        // arma (weaponImageUrl) com a propriedade (imbuição OU obra-prima)
        // sobreposta no canto; sem imagem → o emoji do grupo (fallback).
        // #280: figura de ataque (pequena) → thumb.
        const armaImg = cust
          ? (tesouroImageUrl(str(armaDoc?.basename), '', assets) ?? weaponImageUrl(armaDoc, assets, true))
          : weaponImageUrl(armaDoc, assets, true)
        const propImg = cust
          ? null
          : propriedadeImageUrl(
              (wikiTarget(str(arma['Propriedade'])).split('/').pop() ?? '').trim(),
              tier ?? '',
              assets,
            )
        return (
          <div key={`${nome}-${i}`} data-ataque={nome} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={rowStyle}>
            <ItemHover doc={armaDoc} propDoc={propDoc} tier={tier || 'A'}>
              <AtaqueArmaFigura
                img={armaImg}
                propImg={propImg}
                emoji={grupoArmaEmoji(fmOf(armaDoc)['grupo'])}
              />
            </ItemHover>
            <span style={{ fontWeight: 600, fontSize: 15, minWidth: 130 }}>
              {prop && !efeitosAtivaveisEmUso(arma) ? (
                // imbuição desligada ("SÓ O BÔNUS"): nome da imbuição em vermelho (token --red)
                <>
                  {nomeExib}
                  <span data-imbuicao-inativa="" style={{ color: 'var(--red)' }}>{` ${reskinName(adjetivoDaPropriedade(prop))}`}</span>
                  {tier ? ` (${tier})` : ''}
                </>
              ) : (
                `${nomeExib}${prop ? ` ${reskinName(adjetivoDaPropriedade(prop))}` : ''}${tier ? ` (${tier})` : ''}`
              )}
            </span>
            {travaInt !== null ? (
              <span
                title={`Esta arma exige INT ${travaInt} para ser usada`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  background: 'var(--card)',
                  border: '1px solid var(--line2)',
                  clipPath: 'polygon(0 0,100% 0,100% 100%,6px 100%,0 calc(100% - 6px))',
                  fontFamily: 'var(--mono)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: toneColor('penalty'),
                }}
              >
                🔒 EXIGE INT {travaInt}
              </span>
            ) : null}
            {/* Modificador de ACERTO logo após o nome (estilo Perícias): ModBox
                com bolinhas (item bônus) + estrela (especialização) e tooltip do
                breakdown (#155). */}
            {travaInt !== null ? null : (
            <span title={modApplied.entries.length ? entriesTitle(modApplied.entries) : undefined}>
              <TipHover
                html={
                  renderBreakdownHtml(
                    ataqueBreakdown(
                      nome,
                      atributoArma,
                      profArma,
                      num(arma['Bonus_Item']),
                      num(arma['Bonus_Especial']),
                      attrs[atributoArma] ?? 0,
                    ),
                  ) +
                  // + condições/efeitos APLICADOS ao acerto (Auto-Confiança,
                  // Vantagem de Combate etc.) — em VERDE/vermelho (#262).
                  modAppendixHtml(`${nomeExib} — Modificadores de acerto`, modApplied.entries)
                }
              >
                <ModBox
                  modStr={signed(mod)}
                  rank={profArma}
                  star={num(arma['Bonus_Especial']) > 0}
                  dots={num(arma['Bonus_Item'])}
                  width={46}
                  modColor={toneColor(valueTone(modApplied.entries))}
                />
              </TipHover>
            </span>
            )}
            {dano && travaInt === null ? (
              <TipHover
                html={
                  renderBreakdownHtml(
                    danoArmaBreakdown(nomeExib, danoRaw, profArma),
                  ) +
                  // + bônus/condições APLICADOS ao dano (#262): bônus em VERDE
                  // (tone pos), penalidades em vermelho, e o PassoDeDado mostrando
                  // o dado MIGRANDO ("d4 → d6") como no pleitost-autosheet.
                  (danoRes && (danoRes.entries.length || danoRes.finalDieSize !== danoRes.baseDieSize)
                    ? renderBreakdownHtml({
                        headerEmoji: '',
                        title: `${nomeExib} — Modificadores de dano`,
                        total: 0,
                        hideTotal: true,
                        headerSigned: true,
                        parts: [
                          // Dado extra (Encantar Arma etc.): value 0 → só o rótulo
                          // (já traz "(+1d12)"), verde. Bônus verde, penalidade vermelho.
                          ...danoRes.entries.map((e) => {
                            const tone: 'pos' | 'neg' = e.value < 0 ? 'neg' : 'pos'
                            return e.value === 0
                              ? { emoji: '', label: stripSharedFrom(e.label), value: 0, noValue: true, tone }
                              : { emoji: '', label: stripSharedFrom(e.label), value: e.value, tone }
                          }),
                          // Passo de dado: uma linha por fonte, mostrando "d4 → d6".
                          ...(danoRes.finalDieSize !== danoRes.baseDieSize
                            ? danoRes.dieStepSources.map((label) => ({
                                emoji: '',
                                label: stripSharedFrom(label),
                                value: 0,
                                extra: `d${danoRes.baseDieSize} → d${danoRes.finalDieSize}`,
                                tone: (danoRes.finalDieSize > danoRes.baseDieSize ? 'pos' : 'neg') as 'pos' | 'neg',
                              }))
                            : []),
                        ],
                      })
                    : '')
                }
              >
                <span
                  title={danoRes?.entries.length ? reskinText(entriesTitle(danoRes.entries)) : undefined}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    clipPath: 'polygon(0 0,100% 0,100% 100%,6px 100%,0 calc(100% - 6px))',
                    fontFamily: 'var(--mono)',
                    fontSize: 13,
                    // Negrito quando o dano está buffado (#153).
                    fontWeight: danoRes?.hasDelta ? 800 : 500,
                    color: danoRes?.hasDelta
                      ? toneColor(danoRes.hasPenalty ? 'penalty' : 'bonus')
                      : 'var(--accent)',
                  }}
                >
                  ⚔️ {dano}
                </span>
              </TipHover>
            ) : null}
            {adoRes !== null && travaInt === null ? (
              <TipHover
                // #262: tooltip do AdO espelhando o plugin — Base e "+1d{tam}" do
                // Mestre separados (neutros), bônus verdes, dado migrando; sem
                // modificador redundante no header (o chip já mostra o display).
                html={adoTipHtml(adoRes)}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '5px 11px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    clipPath: 'polygon(0 0,100% 0,100% 100%,6px 100%,0 calc(100% - 6px))',
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    color: adoRes.hasDelta
                      ? toneColor(adoRes.hasPenalty ? 'penalty' : 'bonus')
                      : 'var(--muted)',
                  }}
                >
                  {tipoIco ? `${tipoIco} ` : ''}AdO {adoRes.display}
                </span>
              </TipHover>
            ) : null}
            <span
              style={{
                fontFamily: 'var(--mono)',
                fontSize: 11,
                letterSpacing: '.06em',
                color: 'var(--muted)',
                display: 'inline-flex',
                gap: 4,
                flexWrap: 'wrap',
              }}
            >
              {props.length
                ? props.map((p, pi) => (
                    <span key={p} style={{ display: 'inline-flex', gap: 4 }}>
                      {/* Cada propriedade → a REGRA do compêndio (Precisa/Arremesso/…);
                          "Arremesso 3" resolve o doc "Arremesso". Os toggles das
                          propriedades interativas (Duas-mãos/Alcance/Propulsão) ficam
                          na linha ArmaPropToggles abaixo. */}
                      <ItemHover doc={propRuleDoc(propBase(p))} fullBody>
                        <span>{p}</span>
                      </ItemHover>
                      {pi < props.length - 1 ? <span>·</span> : null}
                    </span>
                  ))
                : tipo}
            </span>
            <span style={{ flex: 1 }} />
            </div>
            {/* #9/#4 + Alcance/Propulsão: toggles por-arma das propriedades. */}
            <ArmaPropToggles
              toggles={[...ataquesLocaisDaArma(basename), ...togglesForArma(props)]}
              armaBasename={basename}
              isOn={(label) => armaPropOn(label, armaLinkOf(basename)) || passivoDaNotaEmVigor(label)}
              onToggle={(d) => toggleArmaProp(d, basename)}
              curSel={(d) => {
                const st = interState.condicoes[d.label]
                const saved = st && typeof st === 'object' ? (st as { numericSelector?: number }).numericSelector : undefined
                return saved ?? (d.numericSelector ? (defaultNumericSelector(d, magiasPotencia) ?? d.numericSelector.min) : 0)
              }}
              onSel={(d, n) => setArmaPropSel(d, basename, n)}
            />
            {/* Imbuição (#166): usos IDENTADO abaixo da arma + resumo do efeito. */}
            {usosMaxN || propResumo || (prop && !efeitosAtivaveisEmUso(arma)) ? (
              <div
                style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingLeft: 60 }}
              >
                {prop && !efeitosAtivaveisEmUso(arma) ? (
                  <span
                    title="Imbuição fora de uso: mantém só o bônus numérico; os efeitos ativáveis estão indisponíveis"
                    data-so-bonus=""
                    style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--red)' }}
                  >
                    {ROTULO_MAGICO.soBonus}
                  </span>
                ) : null}
                {usosMaxN ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <span
                      style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--muted)' }}
                    >
                      USOS
                    </span>
                    <UsoDots cur={usoCur} max={usosMaxN} onToggle={(next) => setUso(usoKey, next)} />
                  </span>
                ) : null}
                {propResumo ? (
                  <span style={{ flex: 1, minWidth: 120, fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.35 }}>
                    {prop ? `${reskinName(adjetivoDaPropriedade(prop))}: ` : ''}
                    {reskinText(propResumo)}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}

      {forma ? (
        <div data-forma={forma.label} style={{ ...rowStyle, flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
          <span style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              {forma.iconeLigado} {reskinName(forma.label)}
            </span>
            {forma.habilidades.map((h) => (
              <ItemHover key={h} doc={habilidadeDaForma(h)} fullBody>
                <span
                  style={{
                    padding: '5px 11px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    fontSize: 12.5,
                    color: 'var(--blue)',
                  }}
                >
                  {reskinName(h)}
                </span>
              </ItemHover>
            ))}
          </span>
          {forma.beneficios ? (
            <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
              {reskinText(wikiStrip(forma.beneficios))}
            </span>
          ) : null}
        </div>
      ) : null}

      {manobraMod !== null ? (
        <div style={{ ...rowStyle, gap: 12 }}>
          <span style={{ fontSize: 19, flex: 'none' }}>{tokens.emojis.combate.Ataque}</span>
          <span style={{ fontWeight: 600, fontSize: 15, minWidth: 160 }}>
            Manobras{' '}
            {/* F3 (#347, report 522291d8): tooltip de BREAKDOWN no modificador
                — estilo padrão do app (#262 verde/vermelho), fórmula do plugin
                (atributo + proficiência DE ATAQUE + item + especialização +
                efeitos). */}
            <TipHover
              html={
                renderBreakdownHtml(manobraBreakdown(manobraRow!, profAtaque, attrs)) +
                modAppendixHtml('Manobras — Efeitos', manobraApplied.entries)
              }
              style={{ display: 'inline-flex' }}
            >
              <span
                title={manobraApplied.entries.length ? entriesTitle(manobraApplied.entries) : undefined}
                style={{
                  color: toneColor(valueTone(manobraApplied.entries)) ?? 'var(--accent)',
                  fontFamily: 'var(--mono)',
                }}
              >
                {signed(manobraMod)}
              </span>
            </TipHover>
          </span>
          <span style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {manobras.map((m) => (
              <ItemHover key={m} doc={manobraRuleDoc(m)} fullBody>
                <span
                  style={{
                    padding: '5px 11px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    fontSize: 12.5,
                    color: 'var(--text)',
                    clipPath: 'polygon(0 0,100% 0,100% 100%,5px 100%,0 calc(100% - 5px))',
                  }}
                >
                  {m}
                </span>
              </ItemHover>
            ))}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/* ===================== sub-aba PERÍCIAS ===================== */

function PericiasPanel({ doc, inter }: { doc: VaultDoc; inter: InterativaCtxState }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Base derivada (atributos/perícias cascateados) + delta da Interativa por cima.
  const fm = rules?.derivedFm ?? model.fm
  const { values: attrs } = heroAtributos(fm)
  const actsByPericia = useAcoesPorPericia()
  // mod = projeção do FM + delta da Interativa (Pericias/PericiasDeAtributo/
  // Pericia(X) — untyped + typed vencedoras, como o painel de atributo do
  // plugin). Perícias POR FAMÍLIA (#201): CA só tem a whitelist de 6
  // (family-pericias.ts; painel de atributo do plugin, attribute.ts:55-58).
  const familia = familiaOf(doc)
  const pericias = ((fmPath(fm, 'Pericias', 'Lista') ?? []) as ProfRow[])
    .filter((p) => familiaTemPericia(familia, slugify(str(p.Nome))))
    .map((p) => {
      const applied = applyTarget(inter.ctx, {
        kind: 'skill',
        pericia: slugify(str(p.Nome)),
        attr: str(p.Atributo) as AtributoId,
      })
      return { row: p, mod: rowMod(p, attrs) + applied.delta, applied }
    })
    .sort((a, b) => b.mod - a.mod)
  // Regra do compêndio de cada perícia (pelo nome) pro tooltip do NOME (#106
  // também no Combate) — o breakdown do modificador fica na caixa do valor.
  const ruleDoc = useNamedDocs(pericias.map(({ row }) => displayName(slugify(str(row.Nome)))))
  // Especialização/Maestria de cada perícia (docs do compêndio) pro tooltip
  // com o corpo inteiro — mostradas acima das ações (só quando existem).
  const espMaestriaDoc = useNamedDocs(
    pericias
      .flatMap(({ row }) => [linkLabel(str(row.Especializacao)), linkLabel(str(row.Maestria))])
      .filter(Boolean),
  )
  // F3 (#347, report a389cb35): OFÍCIOS no FIM das perícias (decisão de review
  // — não é seção própria). Filtro e fórmula do plugin (oficios.ts:22 prof ≠ N;
  // calcOficio: atributo SÓ conta com prof ≥ Adepto).
  // Report 2e156006: ofícios DECRESCENTES por modificador (melhores em cima),
  // como as perícias acima (sort b.mod - a.mod).
  const oficios = ((fmPath(fm, 'Oficios', 'Lista') ?? []) as ProfRow[])
    .filter((o) => profLetter(o) !== 'N')
    .map((row) => ({ row, bd: oficioBreakdown(row, attrs) }))
    .sort((a, b) => b.bd.total - a.bd.total)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {pericias.map(({ row, mod, applied }) => {
        const acts = actsByPericia.get(slugify(str(row.Nome))) ?? []
        return (
          <div
            key={row.Nome}
            style={{
              padding: '8px 12px',
              background: 'var(--panel)',
              border: '1px solid var(--line)',
              clipPath: clip(12),
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 8px',
                  background: 'var(--card)',
                  border: '1px solid var(--line2)',
                  fontFamily: 'var(--mono)',
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--muted)',
                  flex: 'none',
                }}
              >
                <span>{ATTR_EMOJI[str(row.Atributo)] ?? ''}</span>
                <span>{str(row.Atributo)}</span>
              </span>
              {/* NOME da perícia → a REGRA do compêndio (corpo do doc); o
                  breakdown do modificador fica na caixa do valor (#106/combate). */}
              <ItemHover
                doc={ruleDoc(displayName(slugify(str(row.Nome))))}
                fullBody
                style={{ flex: 1, minWidth: 0 }}
              >
                <span
                  style={{
                    minWidth: 0,
                    fontWeight: 600,
                    fontSize: 14,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayName(slugify(str(row.Nome)))}
                </span>
              </ItemHover>
              <span title={applied.entries.length ? entriesTitle(applied.entries) : undefined}>
                <TipHover
                  html={
                    renderBreakdownHtml(periciaBreakdown(row, attrs)) +
                    modAppendixHtml(`${displayName(slugify(str(row.Nome)))} — Efeitos`, applied.entries)
                  }
                >
                  <ModBox
                    modStr={signed(mod)}
                    rank={profLetter(row)}
                    star={num(row.Bonus_Especial) > 0}
                    dots={num(row.Bonus_Item)}
                    width={40}
                    modColor={toneColor(valueTone(applied.entries))}
                  />
                </TipHover>
              </span>
            </div>
            {(() => {
              // Especialização + Maestria (compêndio) acima das ações (#combate/
              // perícias) — corpo inteiro no hover; some quando a perícia não tem.
              const esp = linkLabel(str(row.Especializacao))
              const mae = linkLabel(str(row.Maestria))
              const secStyle: React.CSSProperties = {
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                marginTop: 7,
                paddingTop: 7,
                borderTop: '1px solid var(--line)',
              }
              const labelStyle: React.CSSProperties = {
                fontFamily: 'var(--mono)',
                fontSize: 8.5,
                letterSpacing: '.1em',
                color: 'var(--muted)',
                marginRight: 2,
              }
              const chipStyle = (color: string): React.CSSProperties => ({
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                background: `color-mix(in srgb,${color} 12%,var(--card))`,
                border: `1px solid color-mix(in srgb,${color} 45%,var(--line2))`,
                fontSize: 11.5,
                color: 'var(--text)',
                clipPath: 'polygon(0 0,100% 0,100% 100%,5px 100%,0 calc(100% - 5px))',
              })
              return (
                <>
                  {esp ? (
                    // Especialidade → borda de item EXPERIENTE (E) no tooltip.
                    <div style={secStyle}>
                      <span style={labelStyle}>ESPECIALIDADE</span>
                      <ItemHover doc={espMaestriaDoc(esp)} tier="E" fullBody>
                        <span style={chipStyle('#cbd5e1')}>
                          <span style={{ fontSize: 11 }}>{ESPECIALIDADE_EMOJI}</span>
                          {esp}
                        </span>
                      </ItemHover>
                    </div>
                  ) : null}
                  {mae ? (
                    // Maestria → borda de item MESTRE (M) no tooltip.
                    <div style={secStyle}>
                      <span style={labelStyle}>MAESTRIA</span>
                      <ItemHover doc={espMaestriaDoc(mae)} tier="M" fullBody>
                        <span style={chipStyle('var(--gold)')}>
                          <span style={{ fontSize: 11 }}>{MAESTRIA_EMOJI}</span>
                          {mae}
                        </span>
                      </ItemHover>
                    </div>
                  ) : null}
                </>
              )
            })()}
            {acts.length ? (
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  marginTop: 7,
                  paddingTop: 7,
                  borderTop: '1px solid var(--line)',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--mono)',
                    fontSize: 8.5,
                    letterSpacing: '.1em',
                    color: 'var(--muted)',
                    alignSelf: 'center',
                    marginRight: 2,
                  }}
                >
                  AÇÕES
                </span>
                {acts.map((ac) => (
                  <ItemHover key={ac.id} doc={ac} fullBody>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        background: 'var(--card)',
                        border: '1px solid var(--line2)',
                        fontSize: 11.5,
                        color: 'var(--text)',
                        clipPath: 'polygon(0 0,100% 0,100% 100%,5px 100%,0 calc(100% - 5px))',
                      }}
                    >
                      {(() => {
                        // Ícone do CUSTO de ações (glifo de 1/2/3 ações, reação,
                        // livre; emoji do registro pros demais) em vez do
                        // pontinho — fonte: `custo` do doc da ação (#164).
                        const ico = custoIcone(docField(ac, 'custo'))
                        return ico ? (
                          <span style={{ fontSize: 11 }}>{ico}</span>
                        ) : (
                          <span style={{ fontSize: 8, color: 'var(--accent)' }}>◆</span>
                        )
                      })()}
                      {reskinName(ac.basename ?? '')}
                      {(() => {
                        // Forma Feral: proficiência druídica + INT, quando render mais
                        const naForma = periciaNaForma(row, ac.basename ?? '', inter.forma, fm)
                        if (!naForma) return null
                        const delta = applyTarget(inter.ctx, {
                          kind: 'skill',
                          pericia: slugify(str(row.Nome)),
                          attr: 'INT' as AtributoId,
                        }).delta
                        const comForma = rowMod(naForma, attrs) + delta
                        if (comForma <= mod) return null
                        return (
                          <span
                            data-acao-forma={ac.basename}
                            title={`${inter.forma!.label}: INT e proficiência druídica`}
                            style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 700, color: toneColor('bonus') }}
                          >
                            {inter.forma!.iconeLigado} {signed(comForma)}
                          </span>
                        )
                      })()}
                      {(() => {
                        // #605: quanto a ação recupera (campo `recupera` da nota
                        // × níveis de proficiência da perícia da linha).
                        const rec = recuperacaoDaAcao(ac, profLetter(row))
                        return rec ? (
                          <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--muted)' }}>
                            · {rec.expr} {rec.recurso}
                          </span>
                        ) : null
                      })()}
                    </span>
                  </ItemHover>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}
      {oficios.length ? (
        <div
          style={{
            fontFamily: 'var(--mono)',
            fontSize: 9.5,
            letterSpacing: '.14em',
            color: 'var(--muted)',
            marginTop: 4,
          }}
        >
          OFÍCIOS
        </div>
      ) : null}
      {oficios.map(({ row, bd }) => {
        const rotulo = str(row.Complemento)
          ? `${displayName(slugify(str(row.Nome)))} (${str(row.Complemento)})`
          : displayName(slugify(str(row.Nome)))
        return (
          <div
            key={`${row.Nome}-${str(row.Complemento)}`}
            style={{
              padding: '8px 12px',
              background: 'var(--panel)',
              border: '1px solid var(--line)',
              clipPath: clip(12),
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 8px',
                  background: 'var(--card)',
                  border: '1px solid var(--line2)',
                  fontFamily: 'var(--mono)',
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--muted)',
                  flex: 'none',
                }}
              >
                <span>{ATTR_EMOJI[str(row.Atributo)] ?? ''}</span>
                <span>{str(row.Atributo)}</span>
              </span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontWeight: 600,
                  fontSize: 14,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {rotulo}
              </span>
              <TipHover html={renderBreakdownHtml(bd)}>
                <ModBox
                  modStr={signed(bd.total)}
                  rank={profLetter(row)}
                  star={num(row.Bonus_Especial) > 0}
                  dots={num(row.Bonus_Item)}
                  width={40}
                />
              </TipHover>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ===================== sub-aba TESOUROS ===================== */

function TesourosPanel({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  const model = useHeroModel(doc, 'combate')
  // Report e5067c43: clicar no NOME abre o doc COMPLETO nos detalhes (direita)
  // — mesmo padrão do #11/#3c (kind 'doc' → DocView, com o corpo da nota).
  const detail = useDetail()
  const rules = useHeroRules(model.fm)
  const assets = useAssetIndex()
  // Base derivada; o volátil (Usos_Recursos) é preservado pelo merge.
  const fm = rules?.derivedFm ?? model.fm
  const inter = interativa(fm)
  const setUso = (key: string, next: number) =>
    model.setVolatile('Interativa.Usos_Recursos', { ...inter.usos, [key]: next })
  // F3 (#347, report 0c29814d): TODOS os tesouros aparecem — os SEM usos/cargas
  // (passivos) renderizam como link + resumo, sem a linha de bolinhas (plugin
  // tesouros.ts:18-131 lista todos; só quem tem usos ganha os toggles).
  // Implemento com foco (data/implementos): rótulo do combo ("Broche Artístico
  // da Intensificação"), figura do IMPLEMENTO e hover com as duas cartas; as
  // cargas são do FOCO. A chave de usos segue a do alias (rótulo + tier).
  const implLinhas = implementosDe(fm)
  const tesourosRaw = (fmPath(fm, 'Inventario', 'Tesouros') ?? []) as unknown[]
  const entradas = [
    ...(Array.isArray(tesourosRaw) ? tesourosRaw : []).map((raw) => ({ raw, impl: null as ImplementoLinha | null })),
    ...implLinhas.map((l) => ({ raw: aliasDoImplemento(l) as unknown, impl: l })),
  ]
  const tesouros = entradas
    .map(({ raw, impl }) => {
      const { nome, alvo, tier } = parseItemAlias(raw)
      const tDoc = refs.refDoc(raw)
      const cargas = tier ? cargasPorTier(tDoc, tier) : null
      const usosN = tier ? usosPorTier(tDoc, tier) : null
      const max = cargas ?? usosN // null → tesouro PASSIVO (sem linha USOS)
      const key = `tes:${nome}|tier:${tier ?? ''}`
      const salvo = inter.usos[key] !== undefined ? num(inter.usos[key]) : null
      // Usos iniciam cheios; Cargas iniciam descarregadas (plugin, usos.ts).
      const cur = max ? (salvo ?? (cargas ? 0 : max)) : 0
      // Figura do tesouro (issue #65) — igual ao inventário.
      // Review C5: sem tier passa '' (vai direto pra `${nome}.png`) — 'A'
      // podia pegar a imagem "Adepto" de um homônimo com tier.
      const img = tesouroImageUrl(impl?.nome || alvo, tier ?? '', assets)
      // figura do FOCO pequena no canto da do implemento (como imbuição × arma)
      const focoImg = impl?.nome && impl.foco ? tesouroImageUrl(impl.foco, tier ?? '', assets) : null
      const resumo = wikiStrip(str(docField(tDoc, 'resumo')).replace(/^"|"$/g, ''))
      const implDoc = impl?.nome ? refs.refDoc(`[[${impl.nome}]]`) : undefined
      return {
        nome,
        key,
        cur,
        max,
        img,
        focoImg,
        // hover: implemento + foco (como arma + imbuição); clique abre o foco.
        // Sem foco o alias aponta pro PRÓPRIO implemento — 2ª carta seria ele
        // de novo (#600, "o bracelete aparece duas vezes").
        doc: implDoc ?? tDoc,
        propDoc: implDoc && impl?.foco ? tDoc : undefined,
        tier,
        resumo,
        isCarga: Boolean(cargas),
      }
    })
    .filter((t): t is NonNullable<typeof t> => t !== null)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Review C2: React key com ÍNDICE — dois passivos homônimos sem tier
          colidiam. A chave de USOS (t.key) fica intacta: é persistida em
          Interativa.Usos_Recursos e mudar órfãria os usos salvos. */}
      {tesouros.map((t, ti) => (
        <div
          key={`${t.key}|${ti}`}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 13,
            padding: '12px 15px',
            background: 'var(--panel)',
            border: '1px solid var(--line)',
            clipPath: clip(12),
          }}
        >
          <ItemHover doc={t.doc} propDoc={t.propDoc} tier={t.tier ?? undefined}>
            {t.img ? (
              <span
                style={{
                  position: 'relative',
                  display: 'block',
                  width: 34,
                  height: 34,
                  flex: 'none',
                  // mesmo quadrado com borda do inventário/tesouros
                  background: 'var(--panel2)',
                  border: '1px solid var(--line2)',
                  clipPath: clip(6),
                  backgroundImage: `url("${t.img}")`,
                  backgroundSize: 'contain',
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: 'center',
                }}
              >
                {t.focoImg ? <SeloDoFoco img={t.focoImg} lado={17} /> : null}
              </span>
            ) : (
              <span style={{ fontSize: 17, flex: 'none' }}>{tokens.emojis.subcategoria.Tesouro}</span>
            )}
          </ItemHover>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <span
              onClick={t.doc ? () => detail?.open({ kind: 'doc', id: t.doc!.id }) : undefined}
              style={{
                fontWeight: 600,
                fontSize: 14,
                color: t.doc ? 'var(--blue)' : 'var(--text)',
                cursor: t.doc ? 'pointer' : undefined,
              }}
            >
              {reskinName(t.nome)}
              {/* qualidade tier-colorida ao lado, como no Inventário */}
              {t.tier ? (
                <span
                  style={{
                    marginLeft: 6,
                    fontFamily: 'var(--mono)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: ITEM_TIER_BTN[t.tier].bd,
                  }}
                >
                  ({t.tier})
                </span>
              ) : null}
            </span>
            {/* Botão de usos IDENTADO abaixo do nome + resumo do que faz (#166).
                Passivo (sem max) mostra só o resumo; CARGAS iniciam em 0. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {t.max ? (
                <>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--muted)' }}>
                    {t.isCarga ? 'CARGAS' : 'USOS'}
                  </span>
                  <UsoDots cur={t.cur} max={t.max} onToggle={(next) => setUso(t.key, next)} />
                </>
              ) : null}
              {t.resumo ? (
                <span style={{ flex: 1, minWidth: 120, fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.35 }}>
                  {reskinText(t.resumo)}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ===================== sub-aba MAGIAS ===================== */

interface MagiaRow {
  n: string
  ic: string
  acao: ReactNode
  doc?: VaultDoc
  /** #466: potência do bloco + MOD da escola — o hover interpola as fórmulas. */
  formulaCtx?: FormulaCtx
}

/** Agrupa as magias aprendidas por rank (Slot.X → rank do doc; Tesouro.* → Tesouros). */
export function magiaGroups(
  fm: Record<string, unknown>,
  refDoc: HeroRefs['refDoc'],
): { titulo: string; cor: string; emCusto: number | null; magias: MagiaRow[] }[] {
  const porGrupo = new Map<string, MagiaRow[]>()
  const escolas = (fmPath(fm, 'Magias', 'Lista') ?? []) as Record<string, unknown>[]
  for (const escola of Array.isArray(escolas) ? escolas : []) {
    for (const entry of listaEntries(escola['Lista'])) {
      const spellDoc = refDoc(entry.raw)
      const spellFm = fmOf(spellDoc)
      const grupo =
        entry.fonte.kind === 'Tesouro'
          ? 'Tesouro'
          : rankGroupLabel(str(spellFm['rank']) || SLOTS_RANK[entry.fonte.target] || '')
      const row: MagiaRow = {
        n: entry.label,
        ic: magiaEmoji(spellFm),
        acao: custoIcone(spellFm['custo']),
        doc: spellDoc ?? undefined,
        formulaCtx: formulaCtxDeMagia(fm, str(escola['Nome'])),
      }
      const list = porGrupo.get(grupo) ?? []
      list.push(row)
      porGrupo.set(grupo, list)
    }
  }
  return [...RANK_GROUP_ORDER, 'Tesouro']
    .filter((g) => porGrupo.has(g))
    .map((g) => ({
      titulo: MAGIA_GRUPO_TITULO[g] ?? g.toUpperCase(),
      cor: g === 'Tesouro' ? 'var(--gold)' : 'var(--blue)',
      // Custo de EM do rank (#149) — Tesouros não consomem EM.
      emCusto: g === 'Tesouro' ? null : (RANK_EM_CUSTO[g] ?? 0),
      magias: porGrupo.get(g)!,
    }))
}
const SLOTS_RANK: Record<string, string> = { B: 'Básica', A: 'Adepta', E: 'Experiente', M: 'Mestre' }

/** Abas internas do painel de magias — só aparecem quando o herói tem magia
 *  de invocação disponível (#30); a EM continua visível acima das duas. */
const MAGIA_SUB_TABS = [
  { id: 'magias', label: 'MAGIAS' },
  { id: 'invocacoes', label: 'INVOCAÇÕES' },
]

const magiaBarLabel: CSSProperties = {
  fontFamily: 'var(--mono)',
  fontSize: 10,
  letterSpacing: '.14em',
  color: 'var(--muted)',
  whiteSpace: 'nowrap',
}
const magiaBarSep: CSSProperties = { width: 1, alignSelf: 'stretch', background: 'var(--line2)' }

/** Barra de magias do Combate — "Magia <Escola> +N | Potência Mágica X |
 *  Energia Mágica ◆◆ Y/Z" (pedido do usuário). Usada pela primária e pela
 *  SECUNDÁRIA re-escopada (labels do plugin: "Energia Mágica"/"Energia Mágica
 *  Secundária", recursos-magicos.ts:63; volátil separado EM/EM_Secundaria).
 *  Tooltips: mod = somatório do ataque mágico (#143); Potência Mágica/Energia
 *  Mágica = nota do compêndio no texto (#112) + fontes de regra no valor da
 *  Potência (#145). */
function MagiaInfoBar({
  mfm,
  label,
  em,
  emMax,
  setEm,
  potenciaSources,
  namedDoc,
}: {
  mfm: Record<string, unknown>
  label: string
  em: number
  emMax: number
  setEm: (fn: (cur: number) => number) => void
  potenciaSources: string[] | undefined
  namedDoc: (nome: string) => VaultDoc | undefined
}) {
  // Tipo(s) de magia do escopo: escolas PROFICIENTES (≠ N, sem Tesouros) com
  // o modificador de ataque mágico — computeMagiaAtaque devolve null pra
  // prof N, então o filtro é implícito.
  const escolas = (fmPath(mfm, 'Magias', 'Lista') ?? []) as Record<string, unknown>[]
  const tipos = escolas
    .filter((e) => str(e['Nome']) && str(e['Nome']) !== 'Tesouros')
    .map((e) => {
      const rota = `Magia ${str(e['Nome'])}`
      const info = computeMagiaAtaque(mfm, rota)
      const prof = lookupRota(mfm, rota)
      return info ? { rota, info, prof } : null
    })
    .filter(Boolean) as {
    rota: string
    info: { total: number; title: string; entries?: Array<{ label: string; value: number }> }
    prof: string | null
  }[]
  const potencia = num(fmPath(mfm, 'Magias', 'Potencia'))
  // Execução (2026-10-02): como ESTE conjurador executa cada escola, no mundo
  // (reskin.execucao da Contexto-Def). Fantasia → nenhum texto → nenhuma linha.
  const alvo = execucaoDe(mfm)
  const execucoes = tipos
    .map((t) => {
      const escola = t.rota.replace(/^Magia\s+/, '')
      return { escola, texto: reskinExecucao(alvo, escola) }
    })
    .filter((e): e is { escola: string; texto: string } => Boolean(e.texto))

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '13px 16px',
        background: 'var(--card)',
        border: '1px solid var(--line2)',
        clipPath: clip(12),
        flexWrap: 'wrap',
      }}
    >
      {tipos.map((t) => (
        <span key={t.rota} style={{ display: 'inline-flex', alignItems: 'baseline', gap: 7 }}>
          {/* Tipo → nota do compêndio (Magia Arcana/Magia Anima) no hover. */}
          <ItemHover doc={namedDoc(`Magia ${t.rota.replace(/^Magia\s+/, '').split(' ')[0]}`)} fullBody>
            <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)', whiteSpace: 'nowrap' }}>
              {reskinText(t.rota)}
            </span>
          </ItemHover>
          {/* Modificador → breakdown do plugin (entriesBreakdown, como o
              pleitost-autosheet mostra os somatórios). */}
          <TipHover
            html={
              t.info.entries
                ? renderBreakdownHtml(entriesBreakdown('Ataque Mágico', t.info.entries))
                : null
            }
          >
            <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--blue)' }}>
              {signed(t.info.total)}
              {t.prof ? ` (${t.prof})` : ''}
            </span>
          </TipHover>
        </span>
      ))}
      {/* Potência + Energia empurradas pra DIREITA — Energia colada nos
          losangos de EM (pedido do usuário). */}
      <span style={{ flex: 1 }} />
      <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 7 }}>
        <ItemHover doc={namedDoc('Potência Mágica')} fullBody>
          <span style={magiaBarLabel}>{reskinUpper('POTÊNCIA MÁGICA')}</span>
        </ItemHover>
        <TipHover html={sourceTipHtml(potenciaSources)}>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
            {potencia}
          </span>
        </TipHover>
      </span>
      <span style={magiaBarSep} />
      <ItemHover doc={namedDoc('Energia Mágica')} fullBody>
        <span style={magiaBarLabel}>{label}</span>
      </ItemHover>
      <span style={{ display: 'flex', gap: 9 }}>
        {Array.from({ length: emMax }, (_, i) => {
          const on = i < em ? 1 : 0
          return (
            <span
              key={i}
              onClick={() => setEm((cur) => (cur === i + 1 ? i : i + 1))}
              title="Alternar EM"
              style={{
                width: 24,
                height: 24,
                transform: 'rotate(45deg)',
                borderRadius: 4,
                cursor: 'pointer',
                background: `color-mix(in srgb,#3b82d6 ${8 + on * 92}%,transparent)`,
                border: `2px solid color-mix(in srgb,#3b82d6 ${55 + on * 45}%,transparent)`,
                boxShadow: on ? '0 0 12px rgba(59,130,214,.45)' : 'none',
                transition: 'background .12s,box-shadow .12s,border-color .12s',
              }}
            />
          )
        })}
      </span>
      <span style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 700, color: 'var(--blue)' }}>
        {em} / {emMax}
      </span>
      {execucoes.length ? (
        <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
          {execucoes.map((e) => (
            <div
              key={e.escola}
              data-magia-execucao={e.escola}
              style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12.5, lineHeight: 1.35, color: 'var(--muted)' }}
            >
              <span style={magiaBarLabel}>EXECUTA</span>
              <span style={{ color: 'var(--text)', fontWeight: 600, whiteSpace: 'nowrap' }}>{reskinText(e.escola)}</span>
              <span>{e.texto}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function MagiasPanel({ doc, refs, inter }: { doc: VaultDoc; refs: HeroRefs; inter: InterativaCtxState }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Base derivada (EM/Potência/escolas cascateados); EM restante (volátil) intacto.
  const fm = rules?.derivedFm ?? model.fm
  const emMax = num(fmPath(fm, 'Magias', 'EM'))
  const rest = interativa(fm).restantes
  const em = rest['EM'] !== undefined ? num(rest['EM']) : emMax
  const setEm = (fn: (cur: number) => number) =>
    model.setVolatile('Interativa.Recursos_Restantes.EM', fn(em))
  const groups = useMemo(() => magiaGroups(fm, refs.refDoc), [fm, refs])
  // Magias SECUNDÁRIAS (multiclass): EM próprio (volátil EM_Secundaria,
  // NUNCA mistura com o primário — plugin serialize-to-fm.ts:453) + lista
  // própria, re-escopando o mesmo magiaGroups (Magias ← Magias.Secundaria).
  const secFm = (fmPath(fm, 'Magias', 'Secundaria') ?? {}) as Record<string, unknown>
  const emSecMax = num(secFm['EM'])
  const emSec = rest['EM_Secundaria'] !== undefined ? num(rest['EM_Secundaria']) : emSecMax
  const setEmSec = (fn: (cur: number) => number) =>
    model.setVolatile('Interativa.Recursos_Restantes.EM_Secundaria', fn(emSec))
  const secGroups = useMemo(
    () => magiaGroups({ ...fm, Magias: secFm }, refs.refDoc),
    [fm, secFm, refs],
  )
  // Notas do compêndio pros tooltips da barra (#112-style): rótulos de
  // Potência/Energia + tipo de magia (Magia Arcana/Magia Anima).
  const namedDoc = useNamedDocs(['Potência Mágica', 'Energia Mágica', 'Magia Arcana', 'Magia Anima'])
  const secBloco =
    emSecMax > 0 || secGroups.length > 0 ? (
      <>
        <MagiaInfoBar
          mfm={{ ...fm, Magias: secFm }}
          label={reskinUpper('ENERGIA MÁGICA SECUNDÁRIA')}
          em={emSec}
          emMax={emSecMax}
          setEm={setEmSec}
          potenciaSources={rules?.ruleSourcesByPath['magias.secundaria.potencia']}
          namedDoc={namedDoc}
        />
        <MagiasLista groups={secGroups} />
      </>
    ) : null
  // Invocações disponíveis (rank na rota ≥ mínima — plugin
  // listInvocacoesDisponiveis); sem nenhuma, o painel fica como era (sem
  // strip de abas).
  const invocacoes = useMemo(() => listInvocacoesDisponiveis(inter.descriptors, fm), [inter, fm])
  const [sub, setSub] = useState('magias')
  const subIndex = invocacoes.length > 0 && sub === 'invocacoes' ? 1 : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <MagiaInfoBar
        mfm={fm}
        label={reskinUpper('ENERGIA MÁGICA')}
        em={em}
        emMax={emMax}
        setEm={setEm}
        potenciaSources={rules?.ruleSourcesByPath['magias.potencia']}
        namedDoc={namedDoc}
      />

      {invocacoes.length === 0 ? (
        <>
          <MagiasLista groups={groups} />
          {secBloco}
        </>
      ) : (
        <div>
          <div style={{ marginBottom: 16 }}>
            <TabStrip
              tabs={MAGIA_SUB_TABS}
              active={subIndex === 1 ? 'invocacoes' : 'magias'}
              onSelect={setSub}
              pad="9px 16px"
            />
          </div>
          <PanelTrack index={subIndex}>
            <TrackPanel>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <MagiasLista groups={groups} />
                {secBloco}
              </div>
            </TrackPanel>
            <TrackPanel>
              <InvocacoesPanel doc={doc} invocacoes={invocacoes} />
            </TrackPanel>
          </PanelTrack>
        </div>
      )}
    </div>
  )
}

function MagiasLista({ groups }: { groups: ReturnType<typeof magiaGroups> }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {groups.map((grp) => (
        <div key={grp.titulo} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                fontFamily: 'var(--mono)',
                fontSize: 10,
                letterSpacing: '.16em',
                color: grp.cor,
                fontWeight: 700,
              }}
            >
              {grp.titulo}
            </span>
            {/* Custo de EM do rank ao lado do nome do grupo (#149). */}
            {grp.emCusto != null ? (
              <span
                style={{
                  fontFamily: 'var(--mono)',
                  fontSize: 10,
                  letterSpacing: '.04em',
                  color: 'var(--muted)',
                  fontWeight: 600,
                }}
              >
                {`${grp.emCusto}×${tokens.emojis.subcategoria.EnergiaMagica}`}
              </span>
            ) : null}
            <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
          </div>
          {grp.magias.map((m) => (
            <div
              key={m.n}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 13,
                padding: '11px 15px',
                background: 'var(--panel)',
                border: '1px solid var(--line)',
                clipPath: clip(12),
              }}
            >
              <span style={{ fontSize: 17, flex: 'none' }}>{m.ic}</span>
              <ItemHover doc={m.doc} fullBody formulaCtx={m.formulaCtx}>
                <span style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14 }}>{reskinName(m.n)}</span>
              </ItemHover>
              {/* Report 93ddfa12: o que ROLAR aparece na linha (antes só no
                  hover — no celular ninguém via). Mesmo chip do dano da arma. */}
              {rolagensDaMagia(str(docField(m.doc, 'resumo')).replace(/^"|"$/g, ''), m.formulaCtx).map((r, ri) => (
                <span
                  key={ri}
                  data-magia-rolagem=""
                  title={r.motivo}
                  style={{
                    flex: 'none',
                    padding: '5px 10px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    clipPath: 'polygon(0 0,100% 0,100% 100%,6px 100%,0 calc(100% - 6px))',
                    fontFamily: 'var(--mono)',
                    fontSize: 12.5,
                    color: 'var(--accent)',
                  }}
                >
                  {r.calc}
                </span>
              ))}
              <span
                title="Custo de ação"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontFamily: 'var(--mono)',
                  fontSize: 11,
                  color: 'var(--muted)',
                }}
              >
                <span style={{ fontSize: 15 }}>{m.acao}</span>
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/* ===================== aba INVOCAÇÕES (#30) ===================== */

const invocMiniBtn = (enabled: boolean): CSSProperties => ({
  width: 22,
  height: 22,
  flex: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--card)',
  border: '1px solid var(--line2)',
  color: enabled ? 'var(--text)' : 'var(--muted)',
  fontFamily: 'var(--mono)',
  fontWeight: 700,
  fontSize: 13,
  cursor: enabled ? 'pointer' : 'default',
  opacity: enabled ? 1 : 0.45,
})

/** Aba de invocações — espelha o modelo do plugin (tab-companheiros.ts):
 *  pra cada invocação DISPONÍVEL, 1 creator slot no topo (título + PM ± +
 *  Invocar) e N cards de instância ativa (vida Vit+Temp+dano, stats em 2
 *  linhas, ataques, habilidades especiais, notas), mais recentes em cima.
 *  Estado no volátil `Interativa.Invocacoes_Ativas[label]` (autosave),
 *  shape idêntico ao FM que o plugin persiste. */
function InvocacoesPanel({ doc, invocacoes }: { doc: VaultDoc; invocacoes: EffectDescriptor[] }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Base derivada (Potência do invocador cascateada); Invocacoes_Ativas (volátil) intacto.
  const fm = rules?.derivedFm ?? model.fm
  const ativas = invocacoesAtivas(fm)
  // Default PM = potência do herói invocador (plugin defaultPM :122-124).
  const potenciaRaw = fmPath(fm, 'Magias', 'Potencia')
  const pmDefault = potenciaRaw === undefined ? 1 : num(potenciaRaw)
  const [creatorPM, setCreatorPM] = useState<Record<string, number>>({})
  const writeAtivas = (next: InvocacoesAtivasMap) =>
    model.setVolatile('Interativa.Invocacoes_Ativas', next)

  const pmOf = (label: string) => creatorPM[label] ?? pmDefault
  const invocar = (desc: EffectDescriptor) => {
    const label = desc.label
    const pm = pmOf(label)
    const evMax = computeEvMax(desc, pm)
    writeAtivas({
      ...ativas,
      [label]: [
        ...(ativas[label] ?? []),
        { id: genId(label), potencia: pm, vitalidade: evMax, moralTemporaria: 0 },
      ],
    })
    setCreatorPM((p) => {
      const rest = { ...p }
      delete rest[label]
      return rest
    })
  }
  const dissipar = (label: string, id: string) => {
    const lista = (ativas[label] ?? []).filter((x) => x.id !== id)
    const next = { ...ativas }
    if (lista.length === 0) delete next[label]
    else next[label] = lista
    writeAtivas(next)
  }
  const updateInst = (label: string, id: string, patch: Partial<InvocacaoInstance>) =>
    writeAtivas({
      ...ativas,
      [label]: (ativas[label] ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)),
    })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {invocacoes.map((desc) => {
        const pm = pmOf(desc.label)
        const lista = ativas[desc.label] ?? []
        return (
          <div key={desc.label} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              data-invoc-creator=""
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 13,
                padding: '11px 15px',
                background: 'var(--panel)',
                border: '1px solid var(--line)',
                clipPath: clip(12),
              }}
            >
              <span style={{ fontSize: 17, flex: 'none' }}>{tokens.emojis.tabInterativa.Companheiros}</span>
              <span style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14 }}>{reskinName(desc.label)}</span>
              <span title={reskinName('Potência Mágica')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  title="Diminuir PM"
                  disabled={pm <= 1}
                  onClick={() => setCreatorPM((p) => ({ ...p, [desc.label]: pm - 1 }))}
                  style={invocMiniBtn(pm > 1)}
                >
                  {tokens.emojis.ui.Decrement}
                </button>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                  {tokens.emojis.subcategoria.PotenciaMagica} {pm}
                </span>
                <button
                  title="Aumentar PM"
                  onClick={() => setCreatorPM((p) => ({ ...p, [desc.label]: pm + 1 }))}
                  style={invocMiniBtn(true)}
                >
                  {tokens.emojis.ui.Increment}
                </button>
              </span>
              <button
                title="Invocar nova instância"
                onClick={() => invocar(desc)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '7px 15px',
                  background: 'color-mix(in srgb,var(--accent) 16%,var(--panel))',
                  border: '1px solid color-mix(in srgb,var(--accent) 55%,var(--line2))',
                  color: 'var(--text)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  clipPath: clip(8),
                }}
              >
                Invocar
              </button>
            </div>
            {[...lista].reverse().map((inst) => (
              <InvocacaoCard
                key={inst.id}
                desc={desc}
                inst={inst}
                fm={fm}
                onDissipar={() => dissipar(desc.label, inst.id)}
                onUpdate={(patch) => updateInst(desc.label, inst.id, patch)}
              />
            ))}
          </div>
        )
      })}
    </div>
  )
}

function InvocacaoCard({
  desc,
  inst,
  fm,
  onDissipar,
  onUpdate,
}: {
  desc: EffectDescriptor
  inst: InvocacaoInstance
  fm: Record<string, unknown>
  onDissipar: () => void
  onUpdate: (patch: Partial<InvocacaoInstance>) => void
}) {
  // Contexto desta instância (PM próprio) — plugin renderInstanciaCard
  // :300-304: rank vem da rota do bloco; PM entra como selector.
  const ctx: InvocacaoCtx = {
    nivelInvocador: num(fm['Nível']) || 1,
    proficiencia: lookupRota(fm, desc.invocacao?.porProficienciaEm),
    selectores: { 'Potência Mágica': inst.potencia, 'Potencia Magica': inst.potencia },
  }
  const resolved = resolveInvocacao(desc, ctx)
  const evMax = computeEvMax(desc, inst.potencia)
  // Dano consome Moral Temporária primeiro (plugin :498-507).
  const aplicarDano = (n: number) => {
    const useTemp = Math.min(inst.moralTemporaria, n)
    onUpdate({
      moralTemporaria: inst.moralTemporaria - useTemp,
      vitalidade: Math.max(0, inst.vitalidade - (n - useTemp)),
    })
  }
  const setVit = (d: number) => onUpdate({ vitalidade: Math.max(0, Math.min(evMax, inst.vitalidade + d)) })
  const setTemp = (d: number) => onUpdate({ moralTemporaria: Math.max(0, inst.moralTemporaria + d) })
  const pct = (x: number) => (evMax > 0 ? Math.min(100, (x / evMax) * 100).toFixed(3) + '%' : '0%')

  const sectionTitle: CSSProperties = {
    fontFamily: 'var(--mono)',
    fontSize: 9,
    letterSpacing: '.12em',
    color: 'var(--muted)',
    marginBottom: 6,
  }
  const used = new Set<string>()
  const statRows: string[][] = INVOC_STATS_ROWS.map((row) =>
    row.filter((wanted) => {
      const k = resolved ? matchStatKey(resolved.stats, wanted) : null
      if (k) used.add(k)
      return Boolean(k)
    }),
  )
  const resto = resolved
    ? Object.keys(resolved.stats).filter((k) => !used.has(k) && !isEvKey(k))
    : []
  if (resto.length > 0) statRows.push(resto)

  return (
    <div
      data-invoc-card=""
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
        padding: '13px 16px',
        background: 'var(--panel)',
        border: '1px solid var(--line)',
        clipPath: clip(13),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15 }}>{desc.label}</span>
        <span
          title="Potência Mágica"
          style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}
        >
          {tokens.emojis.subcategoria.PotenciaMagica} {inst.potencia}
        </span>
        <button
          title="Dissipar essa instância"
          onClick={onDissipar}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '6px 13px',
            background: 'color-mix(in srgb,var(--red) 14%,var(--panel))',
            border: '1px solid color-mix(in srgb,var(--red) 45%,var(--line2))',
            color: 'var(--text)',
            fontWeight: 600,
            fontSize: 12,
            cursor: 'pointer',
            clipPath: clip(7),
          }}
        >
          Dissipar
        </button>
      </div>

      {evMax > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12 }}>{tokens.emojis.subcategoria.Vitalidade}</span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
              Vitalidade: {inst.vitalidade}/{evMax}
            </span>
            {inst.moralTemporaria > 0 ? (
              <span style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700, color: '#43c07f' }}>
                (+{inst.moralTemporaria} {tokens.emojis.subcategoria.MoralTemporaria})
              </span>
            ) : null}
            <span style={{ flex: 1 }} />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <button title="Diminuir Vitalidade" onClick={() => setVit(-1)} style={invocMiniBtn(inst.vitalidade > 0)}>
                {tokens.emojis.ui.Decrement}
              </button>
              <button title="Aumentar Vitalidade" onClick={() => setVit(1)} style={invocMiniBtn(inst.vitalidade < evMax)}>
                {tokens.emojis.ui.Increment}
              </button>
              <span style={{ fontSize: 11 }}>{tokens.emojis.subcategoria.MoralTemporaria}</span>
              <button title="Diminuir Moral Temporária" onClick={() => setTemp(-1)} style={invocMiniBtn(inst.moralTemporaria > 0)}>
                {tokens.emojis.ui.Decrement}
              </button>
              <button title="Aumentar Moral Temporária" onClick={() => setTemp(1)} style={invocMiniBtn(true)}>
                {tokens.emojis.ui.Increment}
              </button>
              {[1, 5, 10].map((n) => (
                <button
                  key={n}
                  title={`Aplicar ${n} de dano`}
                  onClick={() => aplicarDano(n)}
                  style={{
                    padding: '3px 8px',
                    background: 'color-mix(in srgb,#000 44%,var(--red))',
                    border: '1px solid color-mix(in srgb,#000 22%,var(--red))',
                    color: '#ffe9e4',
                    fontFamily: 'var(--mono)',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                    borderRadius: 3,
                  }}
                >
                  {tokens.emojis.subcategoria.Sangue}-{n}
                </button>
              ))}
            </span>
          </div>
          <div
            style={{
              position: 'relative',
              height: 9,
              background: 'var(--card)',
              border: '1px solid var(--line2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                height: '100%',
                width: pct(inst.vitalidade),
                background: 'linear-gradient(90deg,#c0392b,#ff5547)',
                transition: 'width .3s ease',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: pct(inst.vitalidade),
                height: '100%',
                width: pct(inst.moralTemporaria),
                background: 'linear-gradient(90deg,#33a869,#46cf86)',
                transition: 'width .3s ease,left .3s ease',
              }}
            />
          </div>
        </div>
      ) : null}

      {resolved ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {statRows.map((row, i) =>
            row.length > 0 ? (
              <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {row.map((wanted) => {
                  const k = matchStatKey(resolved.stats, wanted)!
                  return (
                    <span
                      key={wanted}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 10px',
                        background: 'var(--card)',
                        border: '1px solid var(--line2)',
                        clipPath: 'polygon(0 0,100% 0,100% 100%,5px 100%,0 calc(100% - 5px))',
                      }}
                    >
                      {invocStatEmoji(wanted) ? (
                        <span style={{ fontSize: 12 }}>{invocStatEmoji(wanted)}</span>
                      ) : null}
                      <span
                        style={{ fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.08em', color: 'var(--muted)' }}
                      >
                        {wanted.toUpperCase()}
                      </span>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                        {formatStatValue(wanted, resolved.stats[k]!)}
                      </span>
                    </span>
                  )
                })}
              </div>
            ) : null,
          )}
        </div>
      ) : (
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--muted)' }}>
          — Stats não resolvidos —
        </div>
      )}

      {resolved && resolved.ataques.length > 0 ? (
        <div>
          <div style={sectionTitle}>
            {tokens.emojis.combate.Ataque} ATAQUES
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {resolved.ataques.map((at) => {
              const bonusInfo = resolveAttackBonus(at.bonus, fm, desc)
              const danoTitle = buildDanoTitle(at, desc, fm)
              return (
                <div key={at.nome} style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{at.nome}</span>
                  {at.tipo ? (
                    <span style={{ fontSize: 11.5, fontStyle: 'italic', color: 'var(--muted)' }}>({at.tipo})</span>
                  ) : null}
                  {bonusInfo ? (
                    <span
                      title={bonusInfo.title}
                      style={{ fontFamily: 'var(--mono)', fontSize: 12.5, fontWeight: 700, color: 'var(--accent)' }}
                    >
                      {signed(bonusInfo.total)}
                    </span>
                  ) : typeof at.bonus === 'string' ? (
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 11.5, color: 'var(--muted)' }}>({at.bonus})</span>
                  ) : null}
                  {at.dano != null ? (
                    <span
                      title={danoTitle ?? undefined}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 10px',
                        background: 'var(--card)',
                        border: '1px solid var(--line2)',
                        clipPath: 'polygon(0 0,100% 0,100% 100%,5px 100%,0 calc(100% - 5px))',
                        fontFamily: 'var(--mono)',
                        fontSize: 12.5,
                        color: 'var(--accent)',
                      }}
                    >
                      ⚔️ {at.dano}
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {(desc.invocacao?.habilidadesEspeciais.length ?? 0) > 0 ? (
        <div>
          <div style={sectionTitle}>
            {tokens.emojis.categoria.Habilidade} HABILIDADES
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {desc.invocacao!.habilidadesEspeciais.map((hab) => (
              <div key={hab.label} style={{ fontSize: 12.5, lineHeight: 1.4 }}>
                <span style={{ fontWeight: 700 }}>{hab.label}.</span>{' '}
                <span style={{ color: 'var(--muted)' }}>{hab.descricao}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {(desc.invocacao?.notas.length ?? 0) > 0 ? (
        <div>
          <div style={sectionTitle}>
            {tokens.emojis.subcategoria.Passado} NOTAS
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {desc.invocacao!.notas.map((nota) => (
              <li key={nota} style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
                {nota}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/* ===================== sub-aba HABILIDADES (read-only) ===================== */

/** Habilidades + técnicas + ações de habilidade em COMBATE — SOMENTE LEITURA
 *  (sem alterar), reusando os MESMOS painéis de Competências (agrupados por rank,
 *  com indentação nas habilidades) em modo readOnly. Esquerda: técnicas + ações;
 *  direita: habilidades. */
function HabilidadesCombatePanel({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  // Técnicas por família (#201): CA não tem (tabs/ca/tab-completa.ts) —
  // mesmo gate da aba COMPETÊNCIAS, via FICHA_FAMILIA.
  const caps = fichaFamiliaOf(doc)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))',
        gap: 16,
        alignItems: 'start',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {caps.tecnicas ? <TecnicasPanel doc={doc} refs={refs} readOnly combate /> : null}
        <AcoesPanel doc={doc} refs={refs} combate />
      </div>
      <div>
        <HabilidadesArvorePanel doc={doc} refs={refs} readOnly combate />
      </div>
    </div>
  )
}

/* ===================== aba ===================== */

export function CombateTab({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  const [tab, setTab] = useState('ataques')
  // ConditionContext da Interativa — computado UMA vez sobre o FM overlaid
  // e compartilhado por todos os campos afetados (defesas/sentidos/ataques/
  // perícias/manobras), como o contexto único por render do plugin
  // (mount-interativa-context.ts:computeCtx).
  const inter = useInterativaCtx(doc, refs)
  // Delta por FAMÍLIA (#201): CA não tem MAGIAS/EM/invocações
  // (mount-interativa.ts:785 showMagias = Heroi; leitura magias-block.ts:27).
  const caps = fichaFamiliaOf(doc)
  const combTabs = COMB_TABS.filter((t) => t.id !== 'magias' || caps.magias)
  const index = Math.max(
    0,
    combTabs.findIndex((t) => t.id === tab),
  )

  // Sem flash de valores crus: espera as fontes do contexto (docs das
  // condições + refs) antes de renderizar — os campos já nascem com os
  // deltas de buff/debuff aplicados, como na Interativa do plugin.
  if (!inter.loaded) return null

  return (
    // TipProvider: overlay singleton dos tooltips de breakdown desta aba
    // (defesas/sentidos/perícias/ataques/danos — #21/#22/#25), mesmo padrão
    // da HabilidadesTab. 1 provider por render de aba.
    <TipProvider>
      <style>{ITEM_CARD_CSS}</style>
      <div
        style={{
          maxWidth: 1180,
          margin: '0 auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <EscudoRow doc={doc} refs={refs} />
        <VidaBar doc={doc} />
        <DefesasRow doc={doc} refs={refs} inter={inter} />
        <div>
          <div style={{ marginBottom: 16 }}>
            <TabStrip tabs={combTabs} active={tab} onSelect={setTab} pad="11px 18px" />
          </div>
          <PanelTrack index={index}>
            <TrackPanel>
              <AtaquesPanel doc={doc} refs={refs} inter={inter} />
            </TrackPanel>
            <TrackPanel>
              <HabilidadesCombatePanel doc={doc} refs={refs} />
            </TrackPanel>
            <TrackPanel>
              <PericiasPanel doc={doc} inter={inter} />
            </TrackPanel>
            <TrackPanel>
              <TesourosPanel doc={doc} refs={refs} />
            </TrackPanel>
            {caps.magias ? (
              <TrackPanel>
                <MagiasPanel doc={doc} refs={refs} inter={inter} />
              </TrackPanel>
            ) : null}
            <TrackPanel>
              <ConsumiveisPanel doc={doc} refs={refs} />
            </TrackPanel>
          </PanelTrack>
        </div>
      </div>
    </TipProvider>
  )
}
