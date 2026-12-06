// Aba PERFIL/BIOGRAFIA da ficha — markup/estilos verbatim do design puxado
// (design/pulled/Companion App.dc.html §PERFIL, linhas 128-277), dados do
// modelo salvo LOCAL (useHeroModel = FM extraído + overlay persistido em
// Biografia/Experiencia/Oficios). Os labels do cluster Passado
// (PASSADO/PERÍCIA/OFÍCIO/TEXTO DO OFÍCIO, emojis 📝🎓⚒️📋) batem com o
// passadoFields do renderVals recuperado no pull.
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { VaultDoc } from '../../data/types'
import { useHeroModel } from '../../data/useHeroModel'
import { useHeroRefs } from './useHeroRefs'
import { PlanejamentoPanel } from './PlanejamentoTab'
// #309: reusa o painel de classe/subclasse das Competências na Biografia (2
// lugares sincronizados pelo mesmo store, como o Passado). Os dois arquivos já
// se acoplam (HabilidadesTab importa PerfilTab); o ciclo é só em runtime.
import { ClasseNivelPanel } from './HabilidadesTab'
import { useCatalog } from '../../data/CatalogContext'
import { RegaliaBloco, useRegaliaDaClasse } from './RegaliaDeClasse'
import { classeDisplay } from '../../data/catalog'
import { fichaFamiliaOf } from '../../data/familia'
import { linkLabel, linkLabelDisplay } from '../../markdown/dataview-value'
import { reskinName, reskinText, reskinUpper } from '../../data/reskin'
import { retratoCover } from '../retrato'
import { Lightbox } from '../Lightbox'
import {
  deleteEntityImage,
  saveEntityImage,
  useCreaturePortrait,
  useEntityImageUrl,
} from '../../data/images'
import { isLocalId, localEntriesOfKind, useLocalStoreVersion } from '../../data/local-entities'
import { useViewportWidth } from '../../viewport'
import { useHeroRules } from '../../rules/useHeroRules'
import { applyPassadoPickToRows } from '../../rules/passado-options'
import { NATURALIDADE_OUTRO, regioesDoAtlas } from '../../rules/naturalidade'
import { clip, TabStrip, PanelTrack, TrackPanel } from './bits'
import { ItemHover, ITEM_CARD_CSS } from '../item-card'
import { localTipHtml, LOC_TIP_CSS } from './local-tip'
import { useNamedDocs } from './useNamedDocs'
import { TipHover, TipProvider } from './tooltips'
import {
  classeAventureiro,
  displayName,
  periciaEmoji,
  slugify,
  tokens,
} from './registry'
import {
  fmPath,
  heroNome,
  num,
  parseFonte,
  sintoniaDisplay,
  str,
  wikiTarget,
} from './hero-model'

const BIO_TABS = [
  { id: 'identidade', label: 'IDENTIDADE' },
  { id: 'experiencia', label: 'EXPERIÊNCIA' },
  // Planejamento por nível (docs/plano-planejamento-por-nivel.md) — timeline
  // vertical 1..10 estilo Pathbuilder; mesma gate da Experiência (só Herói).
  { id: 'planejamento', label: 'PLANEJAMENTO' },
]

const mono10: CSSProperties = {
  fontFamily: 'var(--mono)',
  fontSize: 10,
  letterSpacing: '.16em',
  color: 'var(--muted)',
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <span style={mono10}>{label}</span>
      {children}
    </div>
  )
}

function boxStyle(pad: string, fontSize: number, color = 'var(--text)'): CSSProperties {
  return {
    padding: pad,
    background: 'var(--panel)',
    border: '1px solid var(--line2)',
    clipPath: clip(10),
    fontSize,
    color,
  }
}

/** Iniciais pro slot sem retrato (mesma regra dos cards de herói). */
function initials(name: string): string {
  const words = name.split(/[\s,]+/).filter((w) => w.length > 2)
  const two = words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
  return (two || name.slice(0, 2)).toUpperCase()
}

const stripAccents = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Emoji da sintonia derivado do VALOR selecionado (overlay, live — #37):
 *  registro tokens.emojis.sintonia por basename do wikilink sem acentos. */
function sintoniaEmojiFromValue(value: string): string {
  const target = wikiTarget(value) || value
  if (!target) return ''
  const norm = stripAccents(target)
  for (const [key, emoji] of Object.entries(tokens.emojis.sintonia)) {
    if (norm.includes(stripAccents(key))) return emoji as string
  }
  return ''
}

/** Lista editável do design (Ideais/Desprezos/Qualidades/Defeitos): cada item
 *  é input inline com lixeira; edição persiste na hora (#39). */
function ListaBio({
  titulo,
  cor,
  items,
  onChange,
  onDelete,
}: {
  titulo: string
  cor: string
  items: string[]
  onChange: (i: number, v: string) => void
  onDelete: (i: number) => void
}) {
  return (
    <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 9 }}>
      <span
        style={{
          fontFamily: 'var(--mono)',
          fontSize: 11,
          letterSpacing: '.1em',
          color: cor,
          fontWeight: 700,
        }}
      >
        {titulo}
      </span>
      {items.map((texto, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            aria-label={`${titulo} ${i + 1}`}
            value={texto}
            onChange={(e) => onChange(i, e.target.value)}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '11px 14px',
              background: 'var(--card)',
              border: `1px solid color-mix(in srgb,${cor} 30%,var(--line2))`,
              clipPath: clip(9),
              fontSize: 13.5,
              color: 'var(--text)',
              fontFamily: 'var(--body)',
            }}
          />
          <span
            onClick={() => onDelete(i)}
            style={{ color: 'var(--muted)', fontSize: 15, cursor: 'pointer' }}
          >
            🗑️
          </span>
        </div>
      ))}
    </div>
  )
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: 11,
        background: 'transparent',
        border: '1px dashed var(--line2)',
        color: 'var(--muted)',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: 13,
        clipPath: clip(9),
      }}
    >
      {label}
    </button>
  )
}

const inputStyle: CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  background: 'var(--card)',
  border: '1px solid var(--line2)',
  color: 'var(--text)',
  fontSize: 13,
  fontFamily: 'var(--body)',
  clipPath: clip(8),
}

// SelectOption/withCurrent/BoxSelect moraram aqui até 2026-09-09; foram pro
// `bits` (widgets compartilhados da ficha) quando o painel da malha passou a
// ser usado também na ficha de Localização — importar a PerfilTab de lá
// arrastaria o motor de regras inteiro. Re-exportados pra não mexer nos
// call sites existentes.
export { BoxSelect, withCurrent, type SelectOption } from './bits'
import { BoxSelect, withCurrent, type SelectOption } from './bits'

// Grid do cluster PASSADO: no PERFIL/bio o design usa auto-fit (linha 176);
// na sub-aba PERFIL de COMPETÊNCIAS, 4 colunas fixas (linha 804).
/** DESCRIÇÃO da criatura (2026-09-12, pedido do mestre): o bestiário precisava
 *  de um lugar pra dizer o que a criatura É — a ficha de monstro não tem
 *  Biografia, então este quadro ocupa o mesmo lugar do PASSADO do herói.
 *  Escreve no FM `Descrição`, que a vault já carrega e o app lê no bestiário
 *  do lugar. */
export function DescricaoBox({ doc, origem = 'perfil' }: { doc: VaultDoc; origem?: string }) {
  const model = useHeroModel(doc, origem)
  const valor = str(model.fm['Descrição'])
  return (
    <div
      style={{
        padding: '16px 18px',
        background: 'var(--panel)',
        border: '1px solid var(--line2)',
        clipPath: clip(14),
      }}
    >
      <div
        style={{
          fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.14em',
          color: 'var(--muted)', textAlign: 'center', marginBottom: 6,
        }}
      >
        📝 DESCRIÇÃO
      </div>
      <div style={{ fontSize: 10, lineHeight: 1.25, color: 'var(--muted)', opacity: 0.75, textAlign: 'center', marginBottom: 10 }}>
        {reskinText('O que essa criatura é, como ela luta e o que a mesa vê primeiro.')}
      </div>
      <textarea
        aria-label="Descrição"
        defaultValue={valor}
        placeholder="Duas ou três linhas — quem paga, como entra na cena, o que assusta."
        onBlur={(e) => {
          if (e.target.value !== valor) model.set('Descrição', e.target.value)
        }}
        style={{ ...inputStyle, width: '100%', minHeight: 74, resize: 'vertical', lineHeight: 1.45 }}
      />
    </div>
  )
}

export function PassadoBox({
  doc,
  cols = 'repeat(auto-fit,minmax(150px,1fr))',
  origem = 'perfil',
}: {
  doc: VaultDoc
  cols?: string
  origem?: string
}) {
  const model = useHeroModel(doc, origem)
  const rules = useHeroRules(model.fm)
  // Display do PASSADO lê o FM DERIVADO (perícia/ofício concedidos por regra já
  // aparecem); a ESCRITA dos picks regrava só a lista SALVA (não materializa
  // saídas de regra). SEM camada interativa aqui (só leitura estática).
  const fm = rules?.derivedFm ?? model.fm
  const passado = str(fmPath(fm, 'Biografia', 'Passado'))
  // Perícia/Ofício concedidos pelo Passado = linhas com incremento "Passado".
  const ehDoPassado = (row: Record<string, unknown>) =>
    (Array.isArray(row['Incrementos']) ? (row['Incrementos'] as unknown[]) : []).some(
      (inc) =>
        inc !== null &&
        typeof inc === 'object' &&
        Object.values(inc).some((v) => parseFonte(v).kind === 'Passado'),
    )
  const daFonte = (lista: unknown) =>
    ((Array.isArray(lista) ? lista : []) as Record<string, unknown>[]).find(ehDoPassado)
  const periciasRows = (fmPath(fm, 'Pericias', 'Lista') ?? []) as Record<string, unknown>[]
  const pericia = daFonte(periciasRows)
  const oficios = (fmPath(fm, 'Oficios', 'Lista') ?? []) as Record<string, unknown>[]
  const oficio = daFonte(oficios)
  // Listas SALVAS (base de ESCRITA dos picks — não o derivado, pra não gravar
  // saídas de regra no FM salvo).
  const savedPericias = (fmPath(model.fm, 'Pericias', 'Lista') ?? []) as Record<string, unknown>[]
  const savedOficios = (fmPath(model.fm, 'Oficios', 'Lista') ?? []) as Record<string, unknown>[]
  // Edição persiste NA HORA: texto do passado e complemento do ofício
  // (a linha do ofício é regravada dentro da lista SALVA — write de container).
  // #482: TROCAR o passado reseta o benefício — o incremento {A:'Passado'} do
  // pick antigo saía só numa nova escolha e a perícia ficava amarela ("como se
  // tivesse vindo do passado") indefinidamente. Strip nos dois containers
  // (ranks de Slot ficam; perícia só-do-passado volta a N) e o jogador escolhe
  // o benefício do passado novo. Digitar o MESMO texto não mexe em nada.
  // O reset acontece ao SAIR do campo (não a cada tecla) e só quando já havia
  // um passado DIFERENTE ao entrar nele — escrever o nome do passado depois de
  // escolher perícia/ofício não pode apagar as escolhas (report 2026-10-25).
  const passadoAoFocar = useRef<string | null>(null)
  const setPassado = (v: string) => model.set('Biografia.Passado', v)
  const commitPassado = () => {
    const antes = (passadoAoFocar.current ?? '').trim()
    passadoAoFocar.current = null
    if (antes === '' || antes === passado.trim()) return
    if (savedPericias.some(ehDoPassado)) {
      model.set('Pericias.Lista', applyPassadoPickToRows(savedPericias, () => false))
    }
    if (savedOficios.some(ehDoPassado)) {
      model.set('Oficios.Lista', applyPassadoPickToRows(savedOficios, () => false))
    }
  }
  const setOficioTexto = (v: string) => {
    if (!oficio) return
    const nome = str(oficio['Nome'])
    model.set(
      'Oficios.Lista',
      savedOficios.map((row) => (str(row['Nome']) === nome ? { ...row, Complemento: v } : row)),
    )
  }
  // Troca de pick = ESTADO no FM (pick do Passado vira incremento
  // `{A: "Passado"}` na linha escolhida) — espelho de applyPassadoToModel
  // do plugin (extract/apply-passado-to-model.ts).
  const setPericiaPick = (slug: string) =>
    model.set(
      'Pericias.Lista',
      applyPassadoPickToRows(savedPericias, (row) => !!slug && slugify(str(row['Nome'])) === slug),
    )
  const setOficioPick = (v: string) =>
    model.set(
      'Oficios.Lista',
      applyPassadoPickToRows(
        savedOficios,
        (row) =>
          !!v && (v === 'Atuacao' ? str(row['Nome']) === 'Atuacao' : str(row['Nome']) === 'Oficio'),
      ),
    )
  const perPick = pericia ? slugify(str(pericia['Nome'])) : ''
  const perNome = pericia ? displayName(perPick) : ''
  const perIc = pericia ? periciaEmoji(str(pericia['Nome'])) : ''
  const ofNome = oficio ? str(oficio['Nome']) : ''
  // Rótulo do ofício — espelho de labelOf (plugin biografia-card.ts:358-359).
  const oficioLabel = (v: string) =>
    v === 'Atuacao'
      ? `${tokens.emojis.perfil.Atuacao} Atuação`
      : `${tokens.emojis.perfil.OficioPassado} Ofício`
  const ofTexto = oficio ? str(oficio['Complemento']) : ''

  const periciaOptions = withCurrent(
    [
      { value: '', label: '—' },
      ...(rules?.periciasPassado ?? []).map((o) => ({
        value: o.id,
        label: `${periciaEmoji(o.id)} ${displayName(o.id)}`.trim(),
      })),
    ],
    perPick,
    perNome ? `${perIc} ${perNome}`.trim() : undefined,
  )
  const oficioOptions = withCurrent(
    [
      { value: '', label: '—' },
      ...(rules?.oficiosPassado ?? []).map((o) => ({ value: o.value, label: oficioLabel(o.value) })),
    ],
    ofNome,
    ofNome ? oficioLabel(ofNome) : undefined,
  )

  const P = tokens.emojis.perfil
  const fields: {
    ic: string
    label: string
    value: string
    select?: boolean
    options?: SelectOption[]
    onChange?: (v: string) => void
    onFocus?: () => void
    onBlur?: () => void
    ruleName?: string
    /** Exemplos no campo vazio (pedido do usuário, wizard r14). */
    placeholder?: string
    /** Linha miúda abaixo do rótulo dizendo O QUE ESCREVER ali (pedido do
     *  mestre, 2026-09-12) — o jogador travava na frente do campo vazio. */
    dica?: string
  }[] = [
    {
      ic: P.Passado,
      label: 'PASSADO',
      value: passado,
      onChange: setPassado,
      onFocus: () => {
        passadoAoFocar.current = passado
      },
      onBlur: commitPassado,
      dica: 'Resuma sua história de vida até aqui (até 3 palavras).',
      placeholder: 'Poeta Garçom, Cuidador de Ovelhas, etc',
    },
    {
      ic: P.PericiaPassado,
      label: 'PERÍCIA',
      dica: 'Perícia que sua história de vida te ensinou.',
      value: perPick,
      select: true,
      options: periciaOptions,
      onChange: setPericiaPick,
      ruleName: perNome,
    },
    {
      ic: P.OficioPassadoCampo,
      label: 'OFÍCIO',
      value: ofNome,
      select: true,
      options: oficioOptions,
      onChange: setOficioPick,
      ruleName: ofNome === 'Atuacao' ? 'Atuação' : ofNome ? 'Ofício' : undefined,
    },
    {
      ic: P.TextoOficio,
      label: 'TEXTO DO OFÍCIO',
      dica: 'Fora missões, que tipo de trabalho você pode exercer pra ganhar dinheiro (até 3 palavras).',
      value: ofTexto,
      onChange: setOficioTexto,
      // Exemplos conforme a SELEÇÃO do ofício (Atuação × Ofício); sem
      // seleção, sem exemplo.
      placeholder:
        ofNome === 'Atuacao'
          ? 'Poesia, Chula, Viola, etc'
          : ofNome
            ? 'Pecuária, Ferreiro, etc'
            : undefined,
    },
  ]
  // Regra do compêndio (perícia/ofício do Passado) pro tooltip do campo (#104).
  const ruleDoc = useNamedDocs([perNome, ofNome === 'Atuacao' ? 'Atuação' : 'Ofício'].filter(Boolean))

  return (
    <TipProvider>
      <style>{ITEM_CARD_CSS + LOC_TIP_CSS}</style>
    <div
      style={{
        padding: '16px 18px',
        background: 'var(--panel)',
        border: '1px solid var(--line2)',
        clipPath: clip(14),
      }}
    >
      <div
        style={{
          fontFamily: 'var(--mono)',
          fontSize: 10,
          letterSpacing: '.14em',
          color: 'var(--muted)',
          textAlign: 'center',
          marginBottom: 13,
        }}
      >
        {P.PassadoSecao} PASSADO
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: cols,
          gap: 12,
        }}
      >
        {fields.map((f) => (
          <div
            key={f.label}
            style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}
          >
            <span
              style={{
                fontFamily: 'var(--mono)',
                fontSize: 9.5,
                letterSpacing: '.08em',
                color: 'var(--muted)',
              }}
            >
              {f.ic} {f.label}
            </span>
            {f.dica ? (
              <span
                style={{
                  fontSize: 10,
                  lineHeight: 1.25,
                  color: 'var(--muted)',
                  opacity: 0.75,
                  marginTop: -3,
                }}
              >
                {reskinText(f.dica)}
              </span>
            ) : null}
            {f.select ? (
              // #312: empurra o campo pro RODAPÉ da célula (marginTop auto) — assim
              // "TEXTO DO OFÍCIO" (rótulo/campo maior) não desalinha os dropdowns.
              <ItemHover doc={f.ruleName ? ruleDoc(f.ruleName) : undefined} fullBody style={{ display: 'block', width: '100%', marginTop: 'auto' }}>
              <div style={{ position: 'relative', minWidth: 0 }}>
                <select
                  aria-label={f.label}
                  value={f.value}
                  onChange={f.onChange ? (e) => f.onChange!(e.target.value) : undefined}
                  style={{
                    appearance: 'none',
                    WebkitAppearance: 'none',
                    width: '100%',
                    padding: '10px 26px 10px 12px',
                    background: 'var(--card)',
                    border: '1px solid var(--line2)',
                    color: 'var(--blue)',
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: 'pointer',
                    clipPath: clip(8),
                  }}
                >
                  {(f.options ?? [{ value: f.value, label: f.value || '—' }]).map((o, i) => (
                    <option key={`${o.value}-${i}`} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <span
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--muted)',
                    fontSize: 10,
                    pointerEvents: 'none',
                  }}
                >
                  ▾
                </span>
              </div>
              </ItemHover>
            ) : (
              <input
                aria-label={f.label}
                value={f.value}
                onChange={f.onChange ? (e) => f.onChange!(e.target.value) : undefined}
                onFocus={f.onFocus}
                onBlur={f.onBlur}
                readOnly={!f.onChange}
                placeholder={f.placeholder}
                style={{ ...inputStyle, marginTop: 'auto' }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
    </TipProvider>
  )
}

function IdentidadePanel({ doc }: { doc: VaultDoc }) {
  // Modelo salvo LOCAL (FM extraído + overlay) — edição da Naturalidade
  // persiste NA HORA (canal imediato).
  const model = useHeroModel(doc, 'perfil')
  const fm = model.fm
  const rules = useHeroRules(fm)
  const bio = (fm['Biografia'] ?? {}) as Record<string, unknown>
  // Sem filtrar vazios: em edição um item recém-adicionado (string vazia)
  // precisa sobreviver pro usuário digitar (#39).
  const listOf = (key: string) =>
    (Array.isArray(bio[key]) ? (bio[key] as unknown[]) : []).map((s) => str(s))
  const setBio = (key: string, v: unknown) => model.set(`Biografia.${key}`, v)
  const setList = (key: string, list: string[]) => setBio(key, list)
  // "+ A / B": adiciona uma linha em branco a cada uma das duas listas.
  const addPair = (k1: string, k2: string) => {
    setList(k1, [...listOf(k1), ''])
    setList(k2, [...listOf(k2), ''])
  }
  const editItem = (key: string, i: number, v: string) =>
    setList(key, listOf(key).map((x, j) => (j === i ? v : x)))
  const delItem = (key: string, i: number) =>
    setList(key, listOf(key).filter((_, j) => j !== i))
  // Campo de identidade editável, persistido na hora (#38).
  const editField = (label: string, key: string) => (
    <div style={{ flex: 1, minWidth: 120, display: 'flex', flexDirection: 'column', gap: 7 }}>
      <span style={{ ...mono10, letterSpacing: '.14em' }}>{label}</span>
      <input
        aria-label={label}
        value={str(bio[key])}
        onChange={(e) => setBio(key, e.target.value)}
        style={{ ...boxStyle('12px 14px', 14), width: '100%', fontFamily: 'var(--body)' }}
      />
    </div>
  )
  // Naturalidade: wikilink → dropdown do Atlas; texto livre → modo "Outro";
  // vazio → "—". Espelho dos modos do naturalidadePicker do plugin
  // (render/groups/naturalidade-picker.ts:273-293).
  const naturalidadeRaw = str(bio['Naturalidade'])
  const naturalidadeIsLink = /^\[\[[^\]]+\]\]$/.test(naturalidadeRaw.trim())
  const naturalidadeIsOutro = !naturalidadeIsLink && naturalidadeRaw.trim().length > 0
  const [outroMode, setOutroMode] = useState(false)
  const naturalidade = linkLabel(naturalidadeRaw)
  const setNaturalidade = (v: string) => model.set('Biografia.Naturalidade', v)
  // Doc do local da naturalidade (Atlas) pro tooltip (#140).
  const natDoc = useNamedDocs(naturalidade ? [naturalidade] : [])
  const naturalidadeLines = (rules?.naturalidadeLines ?? []).map((l, i) => ({
    value: l.value === null ? `__header_${i}` : l.value,
    label: l.label,
    disabled: l.disabled,
  }))
  const naturalidadeValue = outroMode || naturalidadeIsOutro ? NATURALIDADE_OUTRO : naturalidadeRaw.trim()
  const onNaturalidadeSelect = (v: string) => {
    if (v === NATURALIDADE_OUTRO) {
      // Entra em modo Outro — commit só no blur do input (picker do plugin:322-336).
      setOutroMode(true)
      return
    }
    setOutroMode(false)
    setNaturalidade(v)
  }

  return (
    <TipProvider>
      <style>{ITEM_CARD_CSS + LOC_TIP_CSS}</style>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PassadoBox doc={doc} />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: 22,
          background: 'var(--panel)',
          border: '1px solid var(--line2)',
          clipPath: clip(16),
        }}
      >
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <span style={{ ...mono10, letterSpacing: '.14em' }}>🧭 {reskinUpper('MOTIVAÇÃO DE AVENTUREIRO')}</span>
            <input
              aria-label={reskinText('Motivação de aventureiro')}
              value={str(bio['Motivacao'])}
              onChange={(e) => setBio('Motivacao', e.target.value)}
              style={{ ...boxStyle('12px 14px', 14), width: '100%', fontFamily: 'var(--body)' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <span style={{ ...mono10, letterSpacing: '.14em' }}>🖼️ {reskinText('Naturalidade').toUpperCase()}</span>
            <BoxSelect
              ariaLabel={reskinText('Naturalidade')}
              display={
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    ...boxStyle('12px 14px', 14, 'var(--blue)'),
                  }}
                >
                  {/* Tooltip do local (Atlas): Tipo/Descrição/Recursos do FM —
                      NÃO o corpo (callouts/dataview) que não renderiza bem (#140). */}
                  <TipHover
                    html={naturalidadeIsLink && naturalidade ? localTipHtml(natDoc(naturalidade)) : null}
                    style={{ flex: 1 }}
                  >
                    <span style={{ flex: 1 }}>
                      {outroMode || naturalidadeIsOutro
                        ? `${tokens.emojis.ui.Outro} ${naturalidadeIsOutro ? naturalidadeRaw : 'Outro'}`
                        : `🏛️ ${naturalidade || '—'}`}
                    </span>
                  </TipHover>
                  <span style={{ color: 'var(--muted)' }}>▾</span>
                </div>
              }
              options={naturalidadeLines}
              value={naturalidadeValue}
              onChange={onNaturalidadeSelect}
              infoDocId={naturalidadeIsLink && naturalidade ? natDoc(naturalidade)?.id : null}
            />
            {outroMode || naturalidadeIsOutro ? (
              <input
                aria-label="Naturalidade (texto livre)"
                type="text"
                placeholder="Digite o nome…"
                defaultValue={naturalidadeIsOutro ? naturalidadeRaw : ''}
                onBlur={(e) => {
                  const txt = e.target.value.trim()
                  if (txt !== naturalidadeRaw) setNaturalidade(txt)
                }}
                style={inputStyle}
              />
            ) : null}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          {editField('⚧ GÊNERO', 'Genero')}
          {editField('🎂 IDADE', 'Idade')}
          {editField('📏 ALTURA', 'Altura')}
          {editField('⚖️ PESO', 'Peso')}
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <ListaBio
            titulo="🔱 IDEAIS"
            cor="var(--gold)"
            items={listOf('Ideais')}
            onChange={(i, v) => editItem('Ideais', i, v)}
            onDelete={(i) => delItem('Ideais', i)}
          />
          <ListaBio
            titulo="🚫 DESPREZOS"
            cor="var(--red)"
            items={listOf('Desprezos')}
            onChange={(i, v) => editItem('Desprezos', i, v)}
            onDelete={(i) => delItem('Desprezos', i)}
          />
        </div>
        <AddButton label="+ Ideais / Desprezos" onClick={() => addPair('Ideais', 'Desprezos')} />

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <ListaBio
            titulo="🏆 QUALIDADES"
            cor="var(--gold)"
            items={listOf('Qualidades')}
            onChange={(i, v) => editItem('Qualidades', i, v)}
            onDelete={(i) => delItem('Qualidades', i)}
          />
          <ListaBio
            titulo="⚓ DEFEITOS"
            cor="var(--red)"
            items={listOf('Defeitos')}
            onChange={(i, v) => editItem('Defeitos', i, v)}
            onDelete={(i) => delItem('Defeitos', i)}
          />
        </div>
        <AddButton label="+ Qualidades / Defeitos" onClick={() => addPair('Qualidades', 'Defeitos')} />
      </div>
    </div>
    </TipProvider>
  )
}

interface Marca {
  qtd: number
  texto: string
}
/** Registros de Legados só se marcam a partir deste nível. */
const NIVEL_LEGADOS = 7

interface Legado {
  regiao: string
  texto: string
}

interface Reconhecimento {
  entidade: string
  texto: string
}

const regInput: CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: '9px 13px',
  background: 'var(--panel)',
  border: '1px solid var(--line2)',
  color: 'var(--text)',
  fontSize: 13.5,
  fontFamily: 'var(--body)',
  clipPath: clip(9),
}

function DeleteBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: 34,
        height: 34,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--card)',
        border: '1px solid var(--line2)',
        color: 'var(--muted)',
        cursor: 'pointer',
        fontSize: 13,
        clipPath: clip(7),
      }}
    >
      🗑️
    </button>
  )
}

/** Cabeçalho de seção com botão Alterar/Concluir (padrão de edição das
 *  competências) — modo leitura por padrão, edição ao clicar (#40). */
function SectionHead({
  title,
  editing,
  onToggle,
  ariaNome,
  travado,
}: {
  title: string
  editing: boolean
  onToggle: () => void
  /** Sufixo do aria-label do botão ("Alterar legados"). */
  ariaNome?: string
  /** Seção ainda não liberada: mostra o aviso no lugar do botão. */
  travado?: string
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0 11px' }}>
      <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{title}</span>
      <span style={{ flex: 1 }} />
      {travado ? (
        <span style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.08em', color: 'var(--muted)' }}>
          {travado}
        </span>
      ) : (
      <button
        aria-label={ariaNome ? `${editing ? 'Concluir' : 'Alterar'} ${ariaNome}` : undefined}
        onClick={onToggle}
        style={{
          fontFamily: 'var(--mono)',
          fontSize: 10,
          letterSpacing: '.1em',
          fontWeight: 700,
          padding: '6px 12px',
          cursor: 'pointer',
          background: editing ? 'var(--accent)' : 'transparent',
          color: editing ? 'var(--ink)' : 'var(--accent)',
          border: '1px solid color-mix(in srgb,var(--accent) 45%,var(--line2))',
          clipPath: clip(6),
        }}
      >
        {editing ? 'Concluir' : 'Alterar'}
      </button>
      )}
    </div>
  )
}

function ExperienciaPanel({ doc }: { doc: VaultDoc }) {
  const model = useHeroModel(doc, 'perfil')
  const fm = model.fm
  const [editRec, setEditRec] = useState(false)
  const [editLeg, setEditLeg] = useState(false)
  const [editMarcas, setEditMarcas] = useState(false)
  const catalog = useCatalog()
  const nivel = num(fm['Nível'])
  const ci = classeAventureiro(nivel)
  const exp = (fm['Experiencia'] ?? {}) as Record<string, unknown>
  // Listas do modelo salvo local; edição regrava a LISTA no overlay NA HORA
  // (mesmo shape do FM: Marcas [{qtd,texto}], Reconhecimentos [{entidade,texto}]).
  const marcas: Marca[] = (
    Array.isArray(exp['Marcas']) ? (exp['Marcas'] as Record<string, unknown>[]) : []
  ).map((m) => ({ qtd: num(m['qtd']), texto: str(m['texto']) }))
  const recs: Reconhecimento[] = (
    Array.isArray(exp['Reconhecimentos'])
      ? (exp['Reconhecimentos'] as Record<string, unknown>[])
      : []
  ).map((r) => ({ entidade: str(r['entidade']), texto: str(r['texto']) }))
  // LEGADOS (2026-10-25): [{regiao: "[[Região do Atlas]]", texto}] — marcados
  // a partir do nível 7; a Região sai das notas `Região` do Atlas.
  const legados: Legado[] = (
    Array.isArray(exp['Legados']) ? (exp['Legados'] as Record<string, unknown>[]) : []
  ).map((r) => ({ regiao: str(r['regiao']), texto: str(r['texto']) }))
  const setLegados = (fn: (list: Legado[]) => Legado[]) => model.set('Experiencia.Legados', fn(legados))
  const legadosLiberados = nivel >= NIVEL_LEGADOS
  const regioes = useMemo(() => regioesDoAtlas(catalog), [catalog])
  const setMarcas = (fn: (list: Marca[]) => Marca[]) => model.set('Experiencia.Marcas', fn(marcas))
  const setRecs = (fn: (list: Reconhecimento[]) => Reconhecimento[]) =>
    model.set('Experiencia.Reconhecimentos', fn(recs))

  const recCount = recs.filter((r) => r.entidade.trim() || r.texto.trim()).length
  const totalMarcas = marcas.reduce((sum, m) => sum + Math.max(0, m.qtd), 0)
  // 10 dots fixos; unit calibra marcas por dot (1:1 até nv 3, 10:1 depois) — plugin.
  const unit = nivel <= 3 ? 1 : 10
  const filledMarks = Math.min(Math.ceil(totalMarcas / unit), 10)

  const offDot = (
    <span
      style={{
        width: 9,
        height: 9,
        borderRadius: 2,
        background: 'color-mix(in srgb,var(--muted) 32%,transparent)',
      }}
    />
  )
  const pill = (children: ReactNode) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        background: 'var(--panel2)',
        border: '1px solid var(--line)',
        clipPath: clip(9),
      }}
    >
      {children}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
          padding: '16px 18px',
          background: 'var(--panel)',
          border: '1px solid var(--line2)',
          clipPath: clip(14),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span style={{ fontSize: 18 }}>{ci.emoji}</span>
          <span
            style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '.01em' }}
          >
            {reskinText('Aventureiro')} Classe {ci.classe}
          </span>
        </div>
        {pill(
          <>
            <span style={{ fontSize: 13.5, color: 'var(--text)' }}>
              Reconhecimentos: <strong style={{ fontFamily: 'var(--mono)' }}>{recCount}</strong>
            </span>
            <span style={{ flex: 1 }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {Array.from({ length: 3 }, (_, i) =>
                i < Math.min(recCount, 3) ? (
                  <span key={i} style={{ fontSize: 17, lineHeight: 1 }}>
                    {tokens.emojis.aventureiro.Reconhecimento}
                  </span>
                ) : (
                  <span key={i} style={{ display: 'contents' }}>
                    {offDot}
                  </span>
                ),
              )}
            </span>
          </>,
        )}
        {pill(
          <>
            <span style={{ fontSize: 13.5, color: 'var(--text)' }}>
              Marcas: <strong style={{ fontFamily: 'var(--mono)' }}>{totalMarcas}</strong>
            </span>
            <span style={{ flex: 1 }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              {Array.from({ length: 10 }, (_, i) =>
                i < filledMarks ? (
                  <span key={i} style={{ fontSize: 15, lineHeight: 1 }}>
                    {tokens.emojis.aventureiro.Marca}
                  </span>
                ) : (
                  <span key={i} style={{ display: 'contents' }}>
                    {offDot}
                  </span>
                ),
              )}
            </span>
          </>,
        )}
      </div>

      <div>
        <SectionHead
          title="Registros de Legados"
          editing={editLeg && legadosLiberados}
          onToggle={() => setEditLeg((v) => !v)}
          ariaNome="legados"
          travado={legadosLiberados ? undefined : `a partir do nível ${NIVEL_LEGADOS}`}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {legados.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <span
                style={{ fontSize: 19, lineHeight: 1, width: 24, textAlign: 'center', flex: 'none' }}
              >
                {tokens.emojis.aventureiro.Legado}
              </span>
              {editLeg && legadosLiberados ? (
                <>
                  <select
                    aria-label={`Legado ${i + 1} região`}
                    value={r.regiao}
                    onChange={(e) =>
                      setLegados((list) =>
                        list.map((x, j) => (j === i ? { ...x, regiao: e.target.value } : x)),
                      )
                    }
                    style={{ ...regInput, color: 'var(--gold)', fontWeight: 600, cursor: 'pointer' }}
                  >
                    <option value="">— Região —</option>
                    {r.regiao && !regioes.some((g) => `[[${g}]]` === r.regiao) ? (
                      <option value={r.regiao}>{linkLabel(r.regiao)}</option>
                    ) : null}
                    {regioes.map((g) => (
                      <option key={g} value={`[[${g}]]`}>
                        {reskinName(g)}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Legado ${i + 1} texto`}
                    value={r.texto}
                    onChange={(e) =>
                      setLegados((list) =>
                        list.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)),
                      )
                    }
                    style={{ ...regInput, flex: 1.35 }}
                  />
                  <DeleteBtn onClick={() => setLegados((list) => list.filter((_, j) => j !== i))} />
                </>
              ) : (
                <>
                  <span style={{ flex: 1, color: 'var(--gold)', fontWeight: 600, fontSize: 13.5 }}>
                    {r.regiao ? reskinName(linkLabel(r.regiao)) : '—'}
                  </span>
                  <span style={{ flex: 1.35, color: 'var(--text)', fontSize: 13.5 }}>{r.texto}</span>
                </>
              )}
            </div>
          ))}
          {editLeg && legadosLiberados ? (
            <button
              aria-label="Adicionar legado"
              onClick={() => setLegados((list) => [...list, { regiao: '', texto: '' }])}
              style={{
                width: '100%',
                padding: 11,
                background: 'transparent',
                border: '1px dashed var(--line2)',
                color: 'var(--gold)',
                cursor: 'pointer',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 9,
              }}
            >
              <span style={{ fontSize: 15, lineHeight: 1 }}>+</span>
              <span style={{ fontSize: 16, lineHeight: 1 }}>{tokens.emojis.aventureiro.Legado}</span>
            </button>
          ) : legados.length === 0 ? (
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhum legado.</span>
          ) : null}
        </div>
      </div>

      <div>
        <SectionHead
          title="Registros de Reconhecimentos"
          editing={editRec}
          onToggle={() => setEditRec((v) => !v)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {recs.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <span
                style={{ fontSize: 19, lineHeight: 1, width: 24, textAlign: 'center', flex: 'none' }}
              >
                {tokens.emojis.aventureiro.Reconhecimento}
              </span>
              {editRec ? (
                <>
                  <input
                    aria-label={`Reconhecimento ${i + 1} entidade`}
                    value={r.entidade}
                    onChange={(e) =>
                      setRecs((list) =>
                        list.map((x, j) => (j === i ? { ...x, entidade: e.target.value } : x)),
                      )
                    }
                    style={{ ...regInput, color: 'var(--blue)', fontWeight: 600 }}
                  />
                  <input
                    aria-label={`Reconhecimento ${i + 1} texto`}
                    value={r.texto}
                    onChange={(e) =>
                      setRecs((list) =>
                        list.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)),
                      )
                    }
                    style={{ ...regInput, flex: 1.35 }}
                  />
                  <DeleteBtn onClick={() => setRecs((list) => list.filter((_, j) => j !== i))} />
                </>
              ) : (
                <>
                  <span style={{ flex: 1, color: 'var(--blue)', fontWeight: 600, fontSize: 13.5 }}>
                    {r.entidade || '—'}
                  </span>
                  <span style={{ flex: 1.35, color: 'var(--text)', fontSize: 13.5 }}>{r.texto}</span>
                </>
              )}
            </div>
          ))}
          {editRec ? (
            <button
              onClick={() => setRecs((list) => [...list, { entidade: '', texto: '' }])}
              style={{
                width: '100%',
                padding: 11,
                background: 'transparent',
                border: '1px dashed var(--line2)',
                color: 'var(--gold)',
                cursor: 'pointer',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 9,
              }}
            >
              <span style={{ fontSize: 15, lineHeight: 1 }}>+</span>
              <span style={{ fontSize: 16, lineHeight: 1 }}>
                {tokens.emojis.aventureiro.Reconhecimento}
              </span>
            </button>
          ) : recs.length === 0 ? (
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhum reconhecimento.</span>
          ) : null}
        </div>
      </div>

      <div>
        <SectionHead
          title="Registros de Marcas"
          editing={editMarcas}
          onToggle={() => setEditMarcas((v) => !v)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {marcas.map((m, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <span
                style={{ fontSize: 19, lineHeight: 1, width: 24, textAlign: 'center', flex: 'none' }}
              >
                {tokens.emojis.aventureiro.Marca}
              </span>
              {editMarcas ? (
                <input
                  aria-label={`Marca ${i + 1} quantidade`}
                  type="number"
                  min={0}
                  value={m.qtd}
                  onChange={(e) =>
                    setMarcas((list) =>
                      list.map((x, j) =>
                        j === i ? { ...x, qtd: Math.max(0, Number(e.target.value) || 0) } : x,
                      ),
                    )
                  }
                  style={{
                    ...regInput,
                    width: 60,
                    flex: 'none',
                    textAlign: 'center',
                    fontFamily: 'var(--mono)',
                    fontWeight: 700,
                    color: 'var(--blue)',
                  }}
                />
              ) : (
                <span
                  style={{
                    fontFamily: 'var(--mono)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--blue)',
                    width: 26,
                    textAlign: 'center',
                    flex: 'none',
                  }}
                >
                  {m.qtd}
                </span>
              )}
              {editMarcas ? (
                <>
                  <input
                    aria-label={`Marca ${i + 1} texto`}
                    value={m.texto}
                    onChange={(e) =>
                      setMarcas((list) =>
                        list.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)),
                      )
                    }
                    style={regInput}
                  />
                  <DeleteBtn onClick={() => setMarcas((list) => list.filter((_, j) => j !== i))} />
                </>
              ) : (
                <span style={{ flex: 1, color: 'var(--text)', fontSize: 13.5 }}>{m.texto}</span>
              )}
            </div>
          ))}
          {editMarcas ? (
            <button
              onClick={() => setMarcas((list) => [...list, { qtd: 0, texto: '' }])}
              style={{
                width: '100%',
                padding: 11,
                background: 'transparent',
                border: '1px dashed var(--line2)',
                color: 'var(--blue)',
                cursor: 'pointer',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 9,
              }}
            >
              <span style={{ fontSize: 15, lineHeight: 1 }}>+</span>
              <span style={{ fontSize: 16, lineHeight: 1 }}>{tokens.emojis.aventureiro.Marca}</span>
            </button>
          ) : marcas.length === 0 ? (
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhuma marca.</span>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// Botão discreto no molde do "✎ Editar" do grupo (mono, accent, clip) — não
// compete com o retrato.
const uploadBtnStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  fontFamily: 'var(--mono)',
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: '.08em',
  color: 'var(--accent)',
  background: 'transparent',
  border: '1px solid color-mix(in srgb,var(--accent) 45%,var(--line2))',
  padding: '4px 10px',
  cursor: 'pointer',
  clipPath: clip(6),
}

/** Upload de retrato (issue #197) — SÓ entidades locais: a vault é read-only e
 *  o retrato dela já vem do assets.json; pra doc da vault não renderiza nada.
 *  O input file vive escondido dentro do label (acessível pelo texto do botão);
 *  "remover" só aparece quando EXISTE imagem subida (useEntityImageUrl ≠ null),
 *  porque só aí há o que apagar — sem imagem local o retrato já é o fallback.
 *  Usado também pelo GrupoView (mesmo controle, outro slot de retrato). */
export function LocalImageUpload({ id }: { id: string }) {
  const current = useEntityImageUrl(id)
  if (!isLocalId(id)) return null
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <label style={uploadBtnStyle}>
        🖼 Imagem
        <input
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            // Zera o value ANTES do save async: senão re-subir o MESMO arquivo
            // (após remover) não dispara change.
            e.currentTarget.value = ''
            if (file) void saveEntityImage(id, file)
          }}
        />
      </label>
      {current ? (
        <button
          onClick={() => void deleteEntityImage(id)}
          style={{ ...uploadBtnStyle, color: 'var(--muted)' }}
        >
          ✕ Remover
        </button>
      ) : null}
    </div>
  )
}

export function PerfilTab({ doc }: { doc: VaultDoc }) {
  const [bioTab, setBioTab] = useState('identidade')
  const [classeAberta, setClasseAberta] = useState(false)
  const vw = useViewportWidth()
  const model = useHeroModel(doc, 'perfil')
  const fm = model.fm
  const rules = useHeroRules(fm)
  // #309: refs pro painel de classe/subclasse expansível (mesmo das Competências).
  const refs = useHeroRefs(doc, rules?.derivedFm ?? model.fm)
  // Delta por FAMÍLIA (#201) — flags centrais de FICHA_FAMILIA (o CA esconde
  // biografia/experiência e ganha o campo Tutor, como no plugin).
  const caps = fichaFamiliaOf(doc)
  // Metas com ALIAS (Classe/Sintonia/Raça/Tamanho) vivem MATERIALIZADAS no FM
  // DERIVADO (rule-applier + merge-calculated compõem o `[[Base|Display]]`); o
  // display do Perfil lê o MODELO PROJETADO pra que o alias apareça na hora, sem
  // depender de salvar — espelho do modo Editável do plugin. Fallback pro FM cru
  // enquanto a projeção resolve.
  const dfm = rules?.derivedFm ?? fm
  // NOME editável (#7): FM `nome` (overlay), senão basename — regra do plugin.
  const nome = str(fm['nome']) || heroNome(doc)
  // #330: o VALUE do input distingue nome NUNCA definido (mostra o basename) de
  // nome ESVAZIADO na edição (fica vazio, pra retypar do zero). Antes o value
  // usava `nome` (com `|| basename`), então apagar a última letra revertia pro
  // basename e era impossível esvaziar. `nome` segue não-vazio pros cabeçalhos.
  const nomeVal = fm['nome']
  const nomeInput = nomeVal == null ? nome : str(nomeVal)
  const setNome = (v: string) => model.set('nome', v)
  // APELIDO — slot do design (linhas 145-148); fonte FM Biografia.Apelido,
  // editável com persistência no overlay (#2).
  const apelido = str(fmPath(fm, 'Biografia', 'Apelido'))
  const setApelido = (v: string) => model.set('Biografia.Apelido', v)
  // NVL do FM DERIVADO: pro CA o nível é satélite do tutor e chega via
  // calculated["Nível"] (#201, plugin sync-ca-tutor-nivel.ts); pro herói o
  // merge só repassa o FM salvo — mesmo valor.
  const nivel = num(dfm['Nível'])
  const catalog = useCatalog()
  const ci = classeAventureiro(nivel)
  const classe = classeDisplay(catalog, dfm['Classe'])
  const regalia = useRegaliaDaClasse(str(dfm['Classe']))
  const sintonia = sintoniaDisplay(dfm['Sintonia'])
  const sintoniaIc = sintoniaEmojiFromValue(str(dfm['Sintonia']))
  // Valor do FM mapeado pra opção do dropdown (opções vêm com alias curto —
  // match por target do wikilink, como o linkedDropdown do plugin).
  const sintoniaFmValue =
    rules?.sintonias.find((o) => wikiTarget(o.value) === wikiTarget(str(dfm['Sintonia'])))?.value ??
    str(dfm['Sintonia'])
  // TUTOR (família CA, #201) — campo do perfil do CA no plugin (perfil-card.ts:
  // 333-342; header-ca.ts: Classe | Sintonia | Tutor). Valor = FM `Tutor`
  // (wikilink "[[Mera]]"); opções = heróis conhecidos (vault + locais), o
  // mesmo universo da tela HERÓIS.
  const localVersion = useLocalStoreVersion()
  const tutor = str(dfm['Tutor'])
  const tutorOptions = useMemo(() => {
    const nomes = new Set<string>()
    for (const e of catalog.content) if (e.subtype === 'Heroi' && e.basename) nomes.add(e.basename)
    for (const e of localEntriesOfKind('Heroi')) if (e.basename) nomes.add(e.basename)
    return [...nomes]
      .sort((a, b) => a.localeCompare(b, 'pt'))
      .map((n) => ({ value: `[[${n}]]`, label: n }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, localVersion])
  // AFILIAÇÃO (2026-09-12, pedido do mestre): a quem a criatura responde — uma
  // Organização ou um Lugar. É o campo que agrupa o bestiário fora do tier, e
  // o que a ficha mostra logo abaixo da tipagem.
  const afiliacao = str(dfm['Afiliação'])
  const afiliacaoOptions = useMemo(
    () =>
      catalog.content
        .filter((e) => (e.type === 'Organização' || e.type === 'Localização') && e.basename)
        .map((e) => ({ value: `[[${e.basename}]]`, label: e.basename! }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt')),
    [catalog],
  )
  // Retrato local-first (issue #197): imagem subida no app tem precedência,
  // senão hierarquia da vault — combinação centralizada em images.ts.
  const portrait = useCreaturePortrait(doc)
  const [portraitZoom, setPortraitZoom] = useState(false)
  // portW do renderVals (2133): 200 abaixo de 560, senão 262.
  const portW = vw < 560 ? 200 : 262
  // Sub-abas por família (#201): IDENTIDADE = biografia (plugin biografia-
  // card.ts:20, só Heroi) e EXPERIÊNCIA = cluster de aventureiro (mount-
  // interativa.ts:574, sem Extras pro CA) — o CA não renderiza nenhuma.
  const bioTabs = BIO_TABS.filter((t) =>
    t.id === 'identidade' ? caps.biografia : caps.experiencia,
  )
  const index = Math.max(
    0,
    bioTabs.findIndex((t) => t.id === bioTab),
  )

  return (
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
      {/* Banner de classe de aventureiro = conceito de Heroi (plugin
          aventureiro-card, tabs/heroi/tab-perfil) — o CA não tem (#201). */}
      {caps.experiencia ? (
        <div
          style={{
            textAlign: 'center',
            padding: 10,
            background: 'var(--panel)',
            border: '1px solid var(--line)',
            fontFamily: 'var(--mono)',
            fontSize: 12,
            letterSpacing: '.18em',
            color: 'var(--muted)',
            clipPath: clip(10),
          }}
        >
          {reskinUpper('AVENTUREIRO CLASSE')} {ci.classe}
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* Coluna do retrato: o quadro portW×portW do design + os controles de
            upload LOCAL logo abaixo (vazio pra doc da vault — layout intacto). */}
        <div style={{ width: portW, flex: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ position: 'relative', width: '100%', height: portW }}>
          {portrait && portraitZoom ? <Lightbox src={portrait} alt={nome} onClose={() => setPortraitZoom(false)} mural={{ legenda: nome }} /> : null}
          {portrait ? (
            <img
              src={portrait}
              alt=""
              onClick={() => setPortraitZoom(true)}
              style={{
                cursor: 'zoom-in',
                width: '100%',
                height: '100%',
                ...retratoCover,
                clipPath: 'polygon(0 0,100% 0,100% 88%,88% 100%,0 100%)',
                border: '1px solid var(--line2)',
              }}
            />
          ) : (
            <span
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--card)',
                border: '1px solid var(--line2)',
                clipPath: 'polygon(0 0,100% 0,100% 88%,88% 100%,0 100%)',
                fontFamily: 'var(--mono)',
                fontSize: 48,
                color: 'var(--muted)',
              }}
            >
              {initials(nome)}
            </span>
          )}
          <span
            style={{
              position: 'absolute',
              left: 0,
              bottom: 0,
              right: 0,
              height: 34,
              background: 'linear-gradient(180deg,transparent,rgba(8,10,14,.85))',
            }}
          />
          <span
            style={{
              position: 'absolute',
              right: 12,
              bottom: 16,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              background: 'var(--accent)',
              color: 'var(--ink)',
              fontFamily: 'var(--mono)',
              fontWeight: 700,
              fontSize: 14,
              clipPath: 'polygon(0 0,100% 0,100% 100%,7px 100%,0 calc(100% - 7px))',
            }}
          >
            {/* F5/#362: Monstro progride por TIER 0-3 (header-monstro.ts do
                plugin), não por nível. */}
            {caps.tier ? `TIER ${num(dfm['Tier'])}` : `NVL ${nivel || '—'}`}
          </span>
        </div>
        <LocalImageUpload id={doc.id} />
        </div>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="NOME">
            <input
              aria-label="Nome"
              value={nomeInput}
              onChange={(e) => setNome(e.target.value)}
              style={{ ...boxStyle('13px 15px', 16), width: '100%', fontFamily: 'var(--body)' }}
            />
          </Field>
          {/* #2: mesma largura/estilo do NOME, editável e persistido.
              Apelido vive em Biografia.Apelido → só famílias com biografia
              (plugin biografia-card.ts:20; CA não renderiza, #201). */}
          {caps.biografia ? (
            <Field label="APELIDO">
              <input
                aria-label="Apelido"
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                style={{ ...boxStyle('13px 15px', 16), width: '100%', fontFamily: 'var(--body)' }}
              />
            </Field>
          ) : null}
          {/* #7: SINTONIA como dropdown dos Traços Elementais reais —
              opções da projeção de regras (mesmas do Editável do plugin). */}
          <Field label={reskinText('Sintonia').toUpperCase()}>
            <BoxSelect
              ariaLabel={reskinText('Sintonia')}
              display={
                <div style={boxStyle('13px 15px', 15, 'var(--blue)')}>
                  {sintoniaIc} {sintonia || '—'}
                </div>
              }
              options={withCurrent(
                [
                  { value: '', label: '—' },
                  ...(rules?.sintonias ?? []).map((o) => ({ ...o, label: o.value ? sintoniaDisplay(o.value) : o.label })),
                ],
                sintoniaFmValue,
                sintonia,
              )}
              value={sintoniaFmValue}
              onChange={(v) => model.set('Sintonia', v)}
              disabled={rules?.sintoniaRuleLocked}
              infoDocId={refs.refDoc(sintoniaFmValue)?.id}
            />
          </Field>
          {/* TUTOR — campo da família CA (#201): plugin perfil-card.ts:333-342
              e header-ca.ts (info grid Classe | Sintonia | Tutor). Emoji do
              registro central (tokens.emojis.perfil.Tutor). */}
          {caps.tutor ? (
            <Field label={reskinText('Tutor').toUpperCase()}>
              <BoxSelect
                ariaLabel={reskinText('Tutor')}
                display={
                  <div style={boxStyle('13px 15px', 15, 'var(--blue)')}>
                    {tokens.emojis.perfil.Tutor} {linkLabelDisplay(tutor) || '—'}
                  </div>
                }
                options={withCurrent(
                  [{ value: '', label: '—' }, ...tutorOptions],
                  tutor,
                  linkLabel(tutor),
                )}
                value={tutor}
                onChange={(v) => model.set('Tutor', v)}
                infoDocId={refs.refDoc(tutor)?.id}
              />
            </Field>
          ) : null}
          {caps.tier ? (
            <Field label={reskinText('Afiliação').toUpperCase()}>
              <BoxSelect
                ariaLabel="Afiliação"
                display={
                  <div style={boxStyle('13px 15px', 15, 'var(--blue)')}>
                    🏴 {linkLabelDisplay(afiliacao) || '—'}
                  </div>
                }
                options={withCurrent(
                  [{ value: '', label: '—' }, ...afiliacaoOptions],
                  afiliacao,
                  linkLabel(afiliacao),
                )}
                value={afiliacao}
                onChange={(v) => model.set('Afiliação', v)}
                infoDocId={refs.refDoc(afiliacao)?.id}
              />
            </Field>
          ) : null}
          {/* DESCRIÇÃO (2026-09-12, pedido do mestre): criatura não tem
              Biografia, e o que ela É precisa estar no primeiro golpe de
              vista — logo ABAIXO DA TIPAGEM, pra abrir a ficha e já ler.
              Mesmo quadro (e mesmo FM `Descrição`) da aba COMPETÊNCIAS. */}
          {!caps.biografia ? <DescricaoBox doc={doc} origem="perfil" /> : null}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '15px 20px',
          background: 'var(--accent)',
          color: 'var(--ink)',
          fontWeight: 700,
          fontSize: 16,
          textAlign: 'center',
          clipPath: clip(15),
        }}
      >
        {/* #309: sem classe (herói novo) → "Aventureiro"; botão ao lado expande
            os seletores de classe/subclasse (mesmos das Competências).
            #409: pra Monstro sem classe o rótulo é "Criatura". */}
        <span>{classe || (caps.tier ? 'Criatura' : reskinText('Aventureiro'))}</span>
        <button
          onClick={() => setClasseAberta((v) => !v)}
          aria-expanded={classeAberta}
          title="Classe e subclasses"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--ink)',
            cursor: 'pointer',
            fontSize: 15,
            lineHeight: 1,
            padding: '2px 6px',
          }}
        >
          {classeAberta ? '▴' : '▾'}
        </button>
      </div>
      {classeAberta ? (
        <>
          <ClasseNivelPanel doc={doc} refs={refs} hideSintonia />
          {/* CONTEXTO (2026-09-08, movido pra cá em 2026-09-10): o que o MUNDO
              dá à classe deste herói — um eixo do custo de vida pago por
              terceiro, em degraus de nível (nota `recursos.regalias` do
              contexto). Mora DENTRO do colapsável da classe, que é onde a
              classe se explica; mundo sem regalias não renderiza nada. O
              controle é manual: quem marca "pago por" na aba RECURSOS é o
              jogador. Só a Biografia muda — o CUSTO DE VIDA segue com o bloco
              completo dele. */}
          {regalia ? (
            <Field label="CONTEXTO">
              <div style={{ ...boxStyle('11px 15px', 13), width: '100%' }}>
                <RegaliaBloco regalia={regalia.regalia} doc={regalia.doc} nivel={nivel} />
              </div>
            </Field>
          ) : null}
        </>
      ) : null}

      {bioTabs.length > 0 ? (
        <>
          <TabStrip tabs={bioTabs} active={bioTab} onSelect={setBioTab} pad="12px 20px" />
          <PanelTrack index={index}>
            {bioTabs.map((t) => (
              <TrackPanel key={t.id} pad="4px 1px 2px">
                {t.id === 'identidade' ? (
                  <IdentidadePanel doc={doc} />
                ) : t.id === 'planejamento' ? (
                  // Lazy: o PanelTrack monta TODOS os painéis; o Planejamento
                  // roda 10 projeções + sync — só monta com a aba ATIVA.
                  bioTab === 'planejamento' ? (
                    <PlanejamentoPanel doc={doc} refs={refs} />
                  ) : (
                    <div />
                  )
                ) : (
                  <ExperienciaPanel doc={doc} />
                )}
              </TrackPanel>
            ))}
          </PanelTrack>
        </>
      ) : null}
    </div>
  )
}
