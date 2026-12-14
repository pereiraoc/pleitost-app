// Hook React: carrega as fontes (docs das Condições + refs do herói) e
// computa o ConditionContext espelhado sobre o FM COM overlay (useHeroModel)
// — recomputa a cada toggle persistido. Fontes/semântica: ver hero-context.ts.
import { useMemo } from 'react'
import type { VaultDoc } from '../data/types'
import { useCatalog } from '../data/CatalogContext'
import { useDocs } from '../data/useDoc'
import { useHeroModel } from '../data/useHeroModel'
import { useHeroRules } from '../rules/useHeroRules'
import type { HeroRefs } from '../components/ficha/useHeroRefs'
import { docField, fmOf, fmPath, str, wikiTarget } from '../components/ficha/hero-model'
import { wikiStrip } from '../components/ficha/local-tip'
import { magiaEmoji } from '../components/ficha/registry'
import {
  CONDICOES_FOLDER,
  ERGUER_ESCUDO_ID,
  computeInterativaCtx,
  isCondicaoDoc,
  propsDeArmasCustom,
  type InterativaComputed,
} from './hero-context'
import type { EffectDescriptor } from './descriptor'
import { useSharedAllyDescriptors } from './aliados'
import { armasDaForma, fmNaForma, formaAtiva, type FormaFeral } from './forma-feral'
import { armasDoEspirito, formaCheia, formasDoEspirito } from './espirito-feral'
import { composeStateKey } from './state'
import { tesourosComImplementos } from '../data/implementos'

/** Docs universais da engine além das condições (toggle ERGUER do design). */
const EXTRA_EFFECT_IDS = [ERGUER_ESCUDO_ID]

/** Ids dos docs da pasta de condições no catálogo. */
export function useCondicaoDocs(): { docs: VaultDoc[]; loaded: boolean } {
  const catalog = useCatalog()
  const ids = useMemo(
    () =>
      catalog.content
        .filter((e) => e.id.startsWith(CONDICOES_FOLDER) && e.basename !== 'Condições')
        .map((e) => e.id)
        .concat(EXTRA_EFFECT_IDS.filter((id) => catalog.content.some((e) => e.id === id))),
    [catalog],
  )
  const docs = useDocs(ids)
  return useMemo(
    () => ({ docs: docs ? [...docs.values()] : [], loaded: docs !== undefined }),
    [docs],
  )
}

export interface InterativaCtxState extends InterativaComputed {
  /** Forma Feral ligada (null fora de forma). */
  forma: FormaFeral | null
  /** Docs do herói MAIS os carregados aqui (propriedades e armas naturais). */
  refDoc: (value: unknown) => VaultDoc | undefined
  loaded: boolean
  /** Docs da pasta de condições (fonte dos chips do popover CONDIÇÕES). */
  condicaoDocs: VaultDoc[]
}

/** ConditionContext do herói (condições ativas + efeitos ligados) sobre o
 *  FM overlaid. `refs` deve ser o HeroRefs da ficha (mesmos docs). */
export function useInterativaCtx(doc: VaultDoc, refs: HeroRefs): InterativaCtxState {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // BASE da engine da Interativa = FM DERIVADO (atributos/armas/defesas já
  // cascateados pelas regras). O merge preserva TODO o estado volátil
  // (Recursos_Restantes/Condicoes_Ativas/Efeitos_Ativos/Seletores) intacto, então
  // as condições/toggles seguem lidas do salvo; só a base reflete a cascata.
  const fm = rules?.derivedFm ?? model.fm
  const catalog = useCatalog()
  const { docs: allExtra, loaded } = useCondicaoDocs()
  // F2 (#347): efeitos compartilhados pelos aliados de grupo (sharedFrom).
  const shared = useSharedAllyDescriptors(doc, fm)

  // Forma Feral ligada: as armas naturais dela entram no lugar das empunhadas —
  // os docs delas não estão nos refs do herói (não são do FM salvo).
  const forma = useMemo(() => formaAtiva(fm, refs.refDoc), [fm, refs])
  const naturalIds = useMemo(() => {
    // Xamã: armas naturais de cada forma do espírito (e a forma cheia das
    // Menores, de onde sai a resistência).
    const doEspirito = formasDoEspirito(fm, refs.refDoc).flatMap((f) => [...armasDoEspirito(f), formaCheia(f.label)])
    return [...(forma ? armasDaForma(fm, forma) : []), ...doEspirito].flatMap((nome) => {
      const res = catalog.resolve(nome)
      return res.kind === 'doc' ? [res.id] : []
    })
  }, [fm, forma, catalog, refs])
  const naturalDocs = useDocs(naturalIds)

  // 2ª fase de carga: propriedades INTRÍNSECAS das armas equipadas (inline
  // `propriedades::` do doc da arma — Apunhalante etc.) declaram efeitos e
  // não estão nos targets do useHeroRefs (que só vê o FM do herói). Deriva
  // os alvos dos docs das armas já carregados e carrega esses docs também.
  const propIds = useMemo(() => {
    const out = new Set<string>()
    const armas = fmPath(fm, 'Inventario', 'Armas', 'Lista')
    if (Array.isArray(armas)) {
      for (const arma of armas as Record<string, unknown>[]) {
        const armaDoc = refs.refDoc(arma['Nome'])
        const rawVal = docField(armaDoc, 'propriedades')
        const raw = Array.isArray(rawVal) ? rawVal.map(str).join(' ') : str(rawVal)
        const re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
        let m: RegExpExecArray | null
        while ((m = re.exec(raw)) !== null) {
          const res = catalog.resolve(m[1]!.trim())
          if (res.kind === 'doc') out.add(res.id)
        }
      }
    }
    for (const doc of naturalDocs?.values() ?? []) {
      const raw = docField(doc, 'propriedades')
      for (const p of Array.isArray(raw) ? raw : []) {
        const res = catalog.resolve(wikiTarget(str(p)))
        if (res.kind === 'doc') out.add(res.id)
      }
    }
    // Report 362a7f82: propriedades das armas CUSTOM (tipo: Arma) dos tesouros.
    for (const t of tesourosComImplementos(fm)) {
      for (const raw of propsDeArmasCustom(fmOf(refs.refDoc(t))['Efeitos_Interativos'])) {
        const res = catalog.resolve(wikiTarget(raw))
        if (res.kind === 'doc') out.add(res.id)
      }
    }
    return [...out]
  }, [fm, refs, catalog, naturalDocs])
  const propDocs = useDocs(propIds)

  return useMemo(() => {
    const condicaoDocs = allExtra.filter((d) => isCondicaoDoc(d))
    const extraDocs = allExtra.filter((d) => !isCondicaoDoc(d))
    // refDoc estendido: docs de propriedade primeiro, HeroRefs depois.
    const refDoc = (value: unknown): VaultDoc | undefined => {
      const fromRefs = refs.refDoc(value)
      if (fromRefs) return fromRefs
      const target = str(value).replace(/^\[\[|\]\]$/g, '').split('|')[0]!.trim()
      if (target) {
        const res = catalog.resolve(target)
        if (res.kind === 'doc') return propDocs?.get(res.id) ?? naturalDocs?.get(res.id)
      }
      return undefined
    }
    // fora de forma a ficha é a salva; na forma, a dos ataques naturais
    const fmEfetivo = forma ? fmNaForma(fm, forma, refDoc) : fm
    const computed = computeInterativaCtx({
      fm: fmEfetivo,
      emForma: forma !== null,
      refDoc,
      condicaoDocs,
      extraDocs,
      sharedDescriptors: shared.descriptors,
    })
    return {
      ...computed,
      condicaoDocs,
      forma,
      refDoc,
      loaded:
        loaded && refs.loaded && propDocs !== undefined && naturalDocs !== undefined && shared.loaded,
    }
  }, [fm, refs, catalog, allExtra, loaded, propDocs, naturalDocs, forma, shared])
}

// ──────────────────────────────────────────────────────────────────────────
// Chips de condição (popover CONDIÇÕES do design)
// ──────────────────────────────────────────────────────────────────────────

export interface CondChipDef {
  /** CHAVE DE ESTADO em Condicoes_Ativas — compartilhado usa `label::aliado`. */
  nome: string
  /** F2: rótulo de exibição quando difere da chave ("Inspiração (de Carlos)"). */
  rotulo?: string
  grupo: 'Positiva' | 'Negativa'
  ic: string
  /** #12: resumo da condição (do doc `resumo`) pro tooltip no chip. */
  resumo?: string
}

/** Split pedido pelo usuário (2026-07-21): o popover CONDIÇÕES fica SÓ com as
 *  condições básicas do SISTEMA (Sistema/Regras/Condições); tudo que é efeito
 *  `tipo: Condição` de habilidade/magia/grupo (Inspiração, Encantar Arma,
 *  Celeridade, "(de X)") vai pro popover EFEITOS. Emojis dos efeitos:
 *  `visual.iconeLigado` do bloco (convenção do plugin) → efeito de MAGIA usa o
 *  emoji DA MAGIA (magiaEmoji do doc da sourceNote) → fallback do registro. */
export function chipDefsSplit(
  condicaoDocs: readonly VaultDoc[],
  descriptors: readonly EffectDescriptor[],
  opts: {
    /** Fallback das condições do sistema (💫 subcategoria.Condicao). */
    condIcon: string
    /** Fallback dos efeitos (🌟 subcategoria.EfeitoInterativo). */
    efeitoIcon: string
    /** Doc da sourceNote de um descriptor (pro emoji da magia). */
    resolveSourceDoc?: (id: string) => VaultDoc | undefined
  },
): { condicoes: CondChipDef[]; efeitos: CondChipDef[] } {
  const cond = new Map<string, CondChipDef>()
  for (const doc of condicaoDocs) {
    if (!isCondicaoDoc(doc)) continue
    const fm = fmOf(doc)
    const nome = doc.basename ?? doc.id
    const grupo = str(fm['grupo']) === 'Positiva' ? 'Positiva' : 'Negativa'
    // Ícone do bloco Efeitos_Interativos da própria condição, se houver.
    const blocos = fm['Efeitos_Interativos']
    let ic = opts.condIcon
    if (Array.isArray(blocos)) {
      const own = blocos.find(
        (b) => b && typeof b === 'object' && str((b as Record<string, unknown>)['label']) === nome,
      ) as Record<string, unknown> | undefined
      const visual = (own?.['visual'] ?? {}) as Record<string, unknown>
      if (str(visual['iconeLigado'])) ic = str(visual['iconeLigado'])
    }
    const resumo = wikiStrip(str(fm['resumo']).replace(/^"|"$/g, '')).trim() || undefined
    cond.set(nome, { nome, grupo, ic, resumo })
  }
  const efeitos = new Map<string, CondChipDef>()
  const efeitoIcone = (desc: EffectDescriptor): string => {
    const visual = desc.parameters['IconeLigado']
    if (visual) return visual
    if (desc.origem === 'Magia') {
      const doc = opts.resolveSourceDoc?.(desc.sourceNote)
      if (doc) return magiaEmoji(fmOf(doc))
    }
    return opts.efeitoIcon
  }
  for (const desc of descriptors) {
    if (desc.tipo !== 'Condição' || desc.sharedFrom) continue
    if (cond.has(desc.label) || efeitos.has(desc.label)) continue
    efeitos.set(desc.label, {
      nome: desc.label,
      grupo: desc.grupo === 'Negativa' ? 'Negativa' : 'Positiva',
      ic: efeitoIcone(desc),
    })
  }
  // F2 (#347): CONDIÇÕES compartilhadas pelos aliados — "(de X)" (plugin
  // condicoes-catalog.ts:42-48 filtra tipo Condição; AçãoLocal compartilhada
  // vive no rail de chips do painel Ataques). Chave composta `label::aliado`.
  for (const desc of descriptors) {
    if (!desc.sharedFrom || desc.tipo !== 'Condição') continue
    const key = composeStateKey(desc.label, desc.sharedFrom)
    if (efeitos.has(key)) continue
    efeitos.set(key, {
      nome: key,
      rotulo: `${desc.label} (de ${desc.sharedFrom})`,
      grupo: desc.grupo === 'Negativa' ? 'Negativa' : 'Positiva',
      ic: efeitoIcone(desc),
    })
  }
  const ordena = (m: Map<string, CondChipDef>) =>
    [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return { condicoes: ordena(cond), efeitos: ordena(efeitos) }
}

/** União (paridade com a Lista de Condições ÚNICA do plugin — o teste golden
 *  valida o CONJUNTO; a UI do app separa em dois popovers via chipDefsSplit). */
export function condChipDefs(
  condicaoDocs: readonly VaultDoc[],
  descriptors: readonly EffectDescriptor[],
  fallbackIcon: string,
): CondChipDef[] {
  const { condicoes, efeitos } = chipDefsSplit(condicaoDocs, descriptors, {
    condIcon: fallbackIcon,
    efeitoIcon: fallbackIcon,
  })
  return [...condicoes, ...efeitos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

// ──────────────────────────────────────────────────────────────────────────
// Ativação de condição com selectores (#29)
// ──────────────────────────────────────────────────────────────────────────

/** True quando o label é o seletor de Potência Mágica (plugin
 *  condicoes-selectors.ts:29-30 — aceita com e sem acento). */
export function isPotenciaLabel(label: string): boolean {
  const l = label.trim().toLowerCase()
  return l === 'potência mágica' || l === 'potencia magica'
}

/** Default do numericSelector de um descritor: Potência Mágica → potência do
 *  herói clampada em [min,max]; outros labels → min (plugin
 *  condicoes-catalog.ts:104-120 defaultStateFor; sharedFrom fora do escopo —
 *  app é single-hero). */
export function defaultNumericSelector(
  desc: EffectDescriptor,
  magiasPotencia: number,
): number | undefined {
  const sel = desc.numericSelector
  if (!sel) return undefined
  if (!isPotenciaLabel(sel.label)) return sel.min
  // F2: efeito de ALIADO usa a potência do CONJURADOR (sharedFromMeta), não a
  // do herói que ativa (plugin condicoes-catalog.ts:104-120).
  const pot = desc.sharedFromMeta?.potenciaMagica ?? magiasPotencia
  return Math.max(sel.min, Math.min(sel.max, pot))
}

/** Estado inicial ao ATIVAR uma condição do popover — espelha defaultStateFor
 *  do plugin (tab-recursos/sections/condicoes-catalog.ts:104-123): `{value:1}`
 *  + numericSelector default + weaponSelector = primeira arma
 *  (armasOptions[0].id = Nome raw da arma, internal-helpers.ts:89-96). */
export function defaultCondState(
  desc: EffectDescriptor | undefined,
  magiasPotencia: number,
  armas: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = { value: 1 }
  if (desc) {
    const ns = defaultNumericSelector(desc, magiasPotencia)
    if (ns !== undefined) out['numericSelector'] = ns
    if (desc.selectsWeapon && armas.length > 0) out['weaponSelector'] = armas[0]
  }
  return out
}

/** Semeia os selectores DISCRETOS (incluindo `oculto:true`) no container
 *  `Interativa.Seletores` ao ativar — sem isso, modifiers `porSeletor`
 *  expandidos ficam silenciosos (guard Seletor lê undefined). Espelho do
 *  plugin condicoes-catalog.ts:124-141; opção normalizada como na Expansão B
 *  do tradutor (wikilink → alias/basename). Retorna o MESMO objeto quando
 *  nada muda. */
export function seedSelectores(
  desc: EffectDescriptor | undefined,
  id: string,
  seletores: Record<string, unknown>,
): Record<string, unknown> {
  if (!desc || desc.selectors.length === 0) return seletores
  let next: Record<string, unknown> | null = null
  for (const sel of desc.selectors) {
    if (sel.options.length === 0) continue
    const key = `${id}::${sel.label}`
    if (seletores[key] != null) continue
    const optClean = String(sel.options[0]).replace(/^\[\[|\]\]$/g, '').split('|').pop()!.trim()
    next = next ?? { ...seletores }
    next[key] = optClean
  }
  return next ?? seletores
}
