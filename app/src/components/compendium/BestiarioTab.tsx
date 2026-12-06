// Aba BESTIÁRIO de uma Localização (2026-09-12, pedido do mestre) — o que se
// encontra AQUI, no mesmo desenho da aba Serviços: a criatura declara onde
// aparece (FM `Bairros` → faceta `bairros` do índice) e o lugar herda dos
// ancestrais, então um ponto de interesse mostra o bestiário do bairro e o que
// vale pra cidade aparece em todo lugar dela. Só no MODO MESTRE: é informação
// de quem conduz, não de quem joga.
//
// Abaixo das criaturas, os ENCONTROS prontos (`categoria: Combate`) cujo campo
// `Onde` cita este lugar ou um ancestral — dali o mestre abre o registro com o
// roster e a barra de dificuldade.
import { useMemo, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import type { IndexDocEntry, VaultDoc } from '../../data/types'
import { useCatalog } from '../../data/CatalogContext'
import { useDocs } from '../../data/useDoc'
import { useAssetIndex } from '../../data/assets'
import { creatureImageUrl } from '../../data/creature-image'
import { reskinName, reskinText } from '../../data/reskin'
import { DetailLink } from '../DetailLink'
import { Lightbox } from '../Lightbox'
import { clip } from '../ficha/bits'
import { retratoCover } from '../retrato'
import { EncounterLevelBar } from '../mestre/ui'
import { useAtlasRelations } from './AtlasNav'
import { criaturasEm, escoposDoLugar } from '../../mestre/bestiario-local'
import { rosterComVelocidades, situacaoDe } from '../../mestre/encontro-meta'
import { parseModificador } from '../../mestre/encounter-compute'
import { combatantsFrom, resolveRosterEntries, rosterMonsterIds } from '../../mestre/roster'
import { computeEncounterDifficultyByLevel } from '../../mestre/encounter-compute'

const MONO: CSSProperties = { fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', color: 'var(--muted)' }
const BOX: CSSProperties = { padding: '10px 16px', background: 'var(--panel)', border: '1px solid var(--line2)', clipPath: clip(12) }

/** Figura da criatura ao lado da linha — mesmo desenho da miniatura da aba
 *  Serviços (quadrado, cover, borda fina). Retrato ANCORA NO TERÇO SUPERIOR:
 *  gente cortada mostra a cara, nunca o centro (`retratoCover`). Sem arte, o
 *  quadro fica com o emoji de criatura em vez de buraco. */
function FiguraDaCriatura({ doc, nome }: { doc: VaultDoc | undefined; nome: string }) {
  const assets = useAssetIndex()
  const src = doc ? creatureImageUrl(doc, assets, true) : null
  // CLIQUE AMPLIA (report do mestre, 2026-09-14) — mesmo idioma do RecursoThumb:
  // o `stopPropagation` impede que o clique na miniatura vaze pra linha e abra
  // o painel de detalhes por baixo do lightbox. Sem arte não há o que ampliar,
  // então o quadro do emoji segue decoração (`aria-hidden`, sem role).
  const cheia = doc ? creatureImageUrl(doc, assets, false) : null
  const [aberta, setAberta] = useState(false)
  const abre = (e: ReactMouseEvent | ReactKeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (cheia) setAberta(true)
  }
  const zoom = cheia
    ? {
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': `Ampliar imagem de ${nome}`,
        onClick: abre,
        onKeyDown: (e: ReactKeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') abre(e)
        },
      }
    : { 'aria-hidden': true as const }
  return (
    <span
      data-criatura-figura={src ? 'img' : 'emoji'}
      {...zoom}
      style={{
        display: 'inline-flex', flex: 'none', width: 40, height: 40,
        borderRadius: 8, overflow: 'hidden', border: '1px solid var(--line2)',
        background: 'var(--card)', alignItems: 'center', justifyContent: 'center',
        fontSize: 18, cursor: cheia ? 'zoom-in' : undefined,
      }}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" style={{ ...retratoCover, width: '100%', height: '100%' }} />
      ) : (
        '🐲'
      )}
      {aberta && cheia ? <Lightbox src={cheia} alt={nome} onClose={() => setAberta(false)} mural={{ legenda: nome }} /> : null}
    </span>
  )
}

function tierDe(e: IndexDocEntry, docs: Map<string, VaultDoc> | undefined): number {
  const t = docs?.get(e.id)?.frontmatter?.['Tier']
  return typeof t === 'number' ? t : 0
}

function descricaoDe(e: IndexDocEntry, docs: Map<string, VaultDoc> | undefined): string {
  const d = docs?.get(e.id)?.frontmatter?.['Descrição']
  return typeof d === 'string' ? d : ''
}

function classeDe(e: IndexDocEntry, docs: Map<string, VaultDoc> | undefined): string {
  const c = docs?.get(e.id)?.frontmatter?.['Classe']
  if (typeof c !== 'string') return ''
  const m = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(c)
  return reskinText(m ? (m[2] ?? m[1]!) : c)
}

export function BestiarioTab({ doc }: { doc: VaultDoc }) {
  const catalog = useCatalog()
  const rel = useAtlasRelations(doc)
  const nome = doc.basename ?? doc.id.split('/').pop() ?? doc.id
  const escopos = useMemo(
    () => escoposDoLugar(nome, rel.crumbs.map((c) => c.basename)),
    [nome, rel.crumbs],
  )

  const criaturas = useMemo(
    () => criaturasEm(catalog.docsByType.get('Criatura') ?? [], escopos),
    [catalog, escopos],
  )
  const docsCriaturas = useDocs(useMemo(() => criaturas.map((c) => c.id), [criaturas]))

  // Encontros prontos daqui: o FM `Onde` do Combate cita este lugar ou um
  // ancestral (o campo é texto com wikilinks, então basta conter o nome).
  const idsCombate = useMemo(() => (catalog.docsByType.get('Combate') ?? []).map((e) => e.id), [catalog])
  const docsCombate = useDocs(idsCombate)
  const combatesAqui = useMemo(() => {
    const alvo = [...new Set(escopos)]
    return (catalog.docsByType.get('Combate') ?? []).filter((e) => {
      const onde = String(docsCombate?.get(e.id)?.frontmatter?.['Onde'] ?? '')
      return alvo.some((x) => onde.includes(x))
    })
  }, [catalog, docsCombate, escopos])

  // DIFICULDADE POR NÍVEL (pedido do mestre, 2026-09-13): as mesmas barrinhas
  // do Compêndio/Campanhas/Combates, pelo MESMO pipeline
  // (rosterMonsterIds → resolveRosterEntries → combatantsFrom →
  // computeEncounterDifficultyByLevel). Nada reimplementado aqui: o encontro
  // tem que classificar igual nos dois lugares.
  const rosters = useMemo(
    () => combatesAqui.map((e) => ({ id: e.id, roster: rosterComVelocidades(docsCombate?.get(e.id)?.body) })),
    [combatesAqui, docsCombate],
  )
  const monsterIds = useMemo(
    () => [...new Set(rosters.flatMap((r) => rosterMonsterIds(r.roster, catalog)))],
    [rosters, catalog],
  )
  const monsterDocs = useDocs(monsterIds)
  const dificuldadeDe = useMemo(() => {
    const m = new Map<string, ReturnType<typeof computeEncounterDifficultyByLevel>>()
    for (const r of rosters) {
      const itens = resolveRosterEntries(r.roster, catalog, monsterDocs).flatMap((x) => (x.item ? [x.item] : []))
      m.set(r.id, computeEncounterDifficultyByLevel(combatantsFrom(itens, [])))
    }
    return m
  }, [rosters, catalog, monsterDocs])

  const porTier = useMemo(() => {
    const m = new Map<number, IndexDocEntry[]>()
    for (const c of criaturas) {
      const t = tierDe(c, docsCriaturas)
      m.set(t, [...(m.get(t) ?? []), c])
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0])
  }, [criaturas, docsCriaturas])

  if (criaturas.length === 0) {
    return <p style={{ ...MONO, padding: '12px 0' }}>{'// NENHUMA CRIATURA MAPEADA AQUI'}</p>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-bestiario-local={nome}>
      <div style={{ ...BOX, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ ...MONO, color: 'var(--text)' }}>{'// O QUE SE ENCONTRA AQUI'}</span>
        <span style={{ flex: 1 }} />
        <span style={MONO}>{criaturas.length} CRIATURAS</span>
      </div>

      {porTier.map(([tier, lista]) => (
        <div key={tier} style={BOX}>
          {/* Só o TIER: o "· RANK Y" que ficava aqui atrapalhava e estava
              errado (report do mestre, 2026-09-13). A régua tier→rank é do
              ENCONTRO, não da criatura. */}
          <div style={{ ...MONO, marginBottom: 8 }}>TIER {tier}</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {lista.map((c) => (
              <div
                key={c.id}
                data-criatura={c.basename}
                data-criatura-id={c.id}
                style={{
                  display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr) auto', gap: 10,
                  alignItems: 'start', padding: '8px 0', borderTop: '1px solid var(--line)',
                }}
              >
                <FiguraDaCriatura doc={docsCriaturas?.get(c.id)} nome={reskinName(c.basename ?? c.id)} />
                <div style={{ minWidth: 0 }}>
                  <DetailLink id={c.id} detailKind="resumo">{reskinName(c.basename ?? c.id)}</DetailLink>
                  {/* Tarja do Modificador com as MESMAS classes da aba de
                      Criaturas (.combate-monstro-mod, app.css) — competente,
                      elite e solo na mesma cor dos dois lados, nada de cor
                      nova inventada aqui. */}
                  {parseModificador(docsCriaturas?.get(c.id)?.frontmatter ?? {}) ? (
                    <span
                      className={`combate-monstro-mod is-${parseModificador(docsCriaturas?.get(c.id)?.frontmatter ?? {})!.toLowerCase()}`}
                      title="Modificador"
                      style={{ marginLeft: 6, verticalAlign: 'middle' }}
                    >
                      {parseModificador(docsCriaturas?.get(c.id)?.frontmatter ?? {})}
                    </span>
                  ) : null}
                  {descricaoDe(c, docsCriaturas) ? (
                    <div style={{ fontSize: 11, lineHeight: 1.35, color: 'var(--muted)', marginTop: 2 }}>
                      {reskinText(descricaoDe(c, docsCriaturas))}
                    </div>
                  ) : null}
                </div>
                <span style={{ ...MONO, fontSize: 10, whiteSpace: 'nowrap' }}>{classeDe(c, docsCriaturas)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}

      {combatesAqui.length ? (
        <div style={BOX}>
          <div style={{ ...MONO, marginBottom: 8 }}>ENCONTROS PRONTOS</div>
          {combatesAqui.map((e) => (
            <div key={e.id} data-encontro={e.basename} style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
              <DetailLink id={e.id}>{reskinName(e.basename ?? e.id)}</DetailLink>
              {/* Descrição breve do encontro (FM `Situação`): o mestre escolhe
                  pelo que acontece, não pelo nome. */}
              {situacaoDe(docsCombate?.get(e.id)) ? (
                <div style={{ fontSize: 11, lineHeight: 1.35, color: 'var(--muted)', marginTop: 2 }}>
                  {reskinText(situacaoDe(docsCombate?.get(e.id)))}
                </div>
              ) : null}
              {dificuldadeDe.get(e.id)?.length ? (
                <div style={{ marginTop: 4 }}>
                  <EncounterLevelBar byLevel={dificuldadeDe.get(e.id)!} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
