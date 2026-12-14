// Projeção "opções visíveis/elegíveis por slot" pro Editável do app —
// ESPELHO do vm.derived do plugin pleitost-autosheet (src/render/
// view-model.ts:buildViewModel) + dos vault scans que o alimentam
// (src/cola/yaml-block-deps-factory.ts / process-yaml-vault-scans.ts).
// Componentes só leem daqui; nenhum call-site inventa opção/label.
import { aplicarRegrasDeDesarmados } from './desarmados'
import type { Catalog } from '../data/catalog'
import { aplicarRegrasDoMundo } from './mundo-ajustes'
import type { VaultDoc } from '../data/types'
import type { RulesModel, AtributoId } from './rules-model'
import { ATRIBUTOS } from './rules-model'
import type { Deltas } from './rule-applier'
import type { ParsedRule } from './rule-types'
import { mergeCalculatedIntoFm } from './merge-calculated'
import type { ChoiceDescriptor } from './resolve-choices'
import type { HeroRulesResult } from './extract'
import {
  coveredOficios,
  coveredPericias,
  oficiosPassadoOptions,
  periciasPassadoOptions,
  type OficioPassadoValue,
  type OficioPassadoOption,
  type PericiaOption,
} from './passado-options'
import { listLocalizacoes, naturalidadeSelectLines, type NaturalidadeLine } from './naturalidade'
import { linkLabel } from '../markdown/dataview-value'
import { num } from '../components/ficha/hero-model'
import { rankGroupLabel } from '../components/ficha/registry'
// #382: vocabulário do Modificador — o MESMO parser que lê o FM (espelho de
// parseModificador do plugin, frontmatter-helpers.ts:195) filtra quais notas
// da pasta são selecionáveis (exclui "Evolução Básica de Monstro" sem lista
// negra hardcodada).
import { parseModificador } from '../mestre/encounter-compute'

/** Espelho de withAlias (plugin util/wikilink.ts:129-137). */
export function withAlias(wl: string, shortFn: (target: string) => string): string {
  const m = wl.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/)
  if (!m) return wl
  if (m[2]) return wl
  const target = m[1]!
  const short = shortFn(target).trim()
  if (!short || short === target) return wl
  return `[[${target}|${short}]]`
}

/** Espelho de shortSubclassName (plugin util/wikilink.ts:141-144). */
export function shortSubclassName(target: string): string {
  const m = target.match(/\(([^)]+)\)\s*$/)
  return m ? m[1]!.trim() : target
}

/** Espelho de shortSintoniaName (plugin util/wikilink.ts:147-149). */
export function shortSintoniaName(target: string): string {
  const m = target.match(/^Traço Elemental d[aeo]\s+(.+)$/i)
  return m ? m[1]!.trim() : target
}

/** Pasta-fonte das classes de Heroi — espelho de classesPathPrefix
 *  (plugin cola/process-yaml-vault-scans.ts:50-55). */
const CLASSES_PATH_PREFIX = 'Sistema/Criação de Personagem/Classes/'
/** F5/#362: classes de BESTIÁRIO (Soldado, Bruto, …) — fonte do dropdown de
 *  Classe quando a família é Monstro (plugin process-yaml-vault-scans.ts:73). */
const BESTIARIO_CLASSES_PREFIX = 'Sistema/Regras/Bestiário/Classes de Bestiário/'
/** #382: notas de Modificador de bestiário (Competente/Elite/Solo) — fonte do
 *  seletor de Modificador do Monstro (pills do plugin, perfil-card.ts:174-199). */
export const MODIFICADORES_PATH_PREFIX = 'Sistema/Regras/Bestiário/Modificadores/'
/** Habilidades de ESSÊNCIA (concedem magias; o que elas fazem aparece no bloco
 *  de MAGIAS) — pastas das essências cheias e das menores (classe secundária). */
export const ESSENCIAS_PATH_PREFIXES = [
  'Sistema/Criação de Personagem/Habilidades/Essências Elementais/',
  'Sistema/Criação de Personagem/Habilidades/Classes Secundárias/Essências Elementais Menores/',
] as const

// Tipos de COMPANHEIRO ANIMAL (Ave/Canino/Felino/Ursino) — docs de Habilidade
// da pasta; a nota-base "Companheiro Animal" (regras comuns) não é um tipo.
const COMPANHEIRO_TIPOS_PREFIX = 'Sistema/Criação de Personagem/Companheiro Animal/'
/** #395: raças de bestiário (Goblin/Orc/Kobold/…) — fonte do seletor de Raça
 *  do Monstro. As notas são categoria Habilidade / subcategoria Raça. */
const RACAS_PATH_PREFIX = 'Sistema/Regras/Bestiário/Raças/'

/** Scan de notas por categoria via índice do vault-data (type/subtype =
 *  categoria/subcategoria) — espelho de listNotesByCategoria (plugin
 *  cola/yaml-block-deps-factory.ts:172-201): devolve `[[NomeBase]]`
 *  ordenados pt-BR; subcategoria null exige subtype ausente. */
function listNotesByCategoria(
  catalog: Catalog,
  categoria: string,
  opts?: { pathPrefix?: string; subcategoria?: string | null; comAlias?: boolean },
): string[] {
  const out: string[] = []
  for (const entry of catalog.docsByType.get(categoria) ?? []) {
    if (opts?.pathPrefix && !entry.path.startsWith(opts.pathPrefix)) continue
    if (opts && 'subcategoria' in opts) {
      const raw = entry.subtype
      const isNullish = raw == null || String(raw).trim() === '' || String(raw).trim().toLowerCase() === 'null'
      if (opts.subcategoria === null) {
        if (!isNullish) continue
      } else if (String(raw ?? '').trim() !== opts.subcategoria) continue
    }
    const base = entry.basename ?? entry.id.split('/').pop() ?? ''
    if (!base) continue
    // #519: alias do índice no wikilink — o valor gravado no FM carrega o
    // display do mundo ([[Guerreiro|Guerrilheiro]]) e propaga via linkLabel
    if (opts?.comAlias && entry.alias) out.push(`[[${base}|${entry.alias}]]`)
    else out.push(`[[${base}]]`)
  }
  out.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return out
}

/** Slug NFD-strip — mesmo toSlug do plugin (util/display-names.ts), usado
 *  pra converter o display da pasta de especialização ("Sobrevivência") no
 *  PericiaId ("Sobrevivencia") como o bySlug do view-model (plugin
 *  view-model.ts:368). */
function slugifyNome(s: string): string {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '')
}

/** Pasta-fonte das especializações/maestrias — espelho do prefixo de
 *  listEspecializacoesByPericia (plugin cola/yaml-block-deps-factory.ts:
 *  222-253). */
const ESPECIALIZACOES_PATH_PREFIX =
  'Sistema/Regras/Perícias e Especializações/Especialização e Maestria/'

/** Scan das notas de Especialização/Maestria agrupadas por perícia —
 *  espelho de listEspecializacoesByPericia: notas `categoria: Regra` sob o
 *  prefixo, agrupadas por `subcategoria` e pela PRIMEIRA pasta após o
 *  prefixo (= display da perícia, convertido pra slug PericiaId); valores
 *  `[[Basename]]` ordenados pt-BR. */
export function listEspecializacoesByPericia(catalog: Catalog): {
  especializacoes: Record<string, string[]>
  maestrias: Record<string, string[]>
  /** #313: maestrias POR especialidade (chave = slug do basename da
   *  especialidade), derivado da hierarquia de pastas
   *  `<Perícia>/<Especialidade>/<Maestria>.md` — cada especialidade libera só as
   *  SUAS 2 matérias, não as 4 da perícia. */
  maestriasByEspecialidade: Record<string, string[]>
} {
  const especializacoes: Record<string, string[]> = {}
  const maestrias: Record<string, string[]> = {}
  const maestriasByEspecialidade: Record<string, string[]> = {}
  // ── DÉBITO TÉCNICO (pendência na vault): algumas perícias são PLANAS — a
  // especialidade e a maestria são irmãs direto na pasta da perícia (ex.:
  // `Arcana/Truque Mágico` + `Arcana/Utensílio Mágico`), sem a subpasta de
  // especialidade que o resto usa (`Atletismo/Impulso/Inércia`). Enquanto a
  // vault não for reestruturada pra `<Perícia>/<Especialidade>/<Maestria>` (e a
  // subcategoria "Especialização" renomeada pra não confundir com o bônus de
  // especialização), pareamos aqui cada maestria plana com as especialidades
  // planas da MESMA perícia. REMOVER este bloco quando a vault normalizar. ──
  const flatEspPorPericia: Record<string, string[]> = {} // periciaDisplay → [espBase]
  const flatMaePorPericia: Record<string, string[]> = {} // periciaDisplay → [maeBase]
  for (const entry of catalog.docsByType.get('Regra') ?? []) {
    if (!entry.path.startsWith(ESPECIALIZACOES_PATH_PREFIX)) continue
    const sub = String(entry.subtype ?? '').trim()
    const bucket =
      sub === 'Especialização' ? especializacoes : sub === 'Maestria' ? maestrias : null
    if (!bucket) continue
    const rest = entry.path.slice(ESPECIALIZACOES_PATH_PREFIX.length)
    const parts = rest.split('/')
    const periciaDisplay = parts[0] ?? ''
    if (!periciaDisplay || !rest.includes('/')) continue
    const base = entry.basename ?? entry.id.split('/').pop() ?? ''
    if (!base) continue
    const slug = slugifyNome(periciaDisplay)
    ;(bucket[slug] ??= []).push(`[[${base}]]`)
    // `<Perícia>/<Especialidade>/<Nota>` (aninhado) tem 3+ partes; `<Perícia>/
    // <Nota>` (plano) tem 2.
    const aninhado = parts.length >= 3
    if (sub === 'Maestria') {
      if (aninhado) {
        // pasta-pai (parts[1]) = a especialidade que a libera. Chave = o BASENAME
        // da especialidade (casa com wikiTarget do pick).
        const especialidadeDisplay = parts[1] ?? ''
        if (especialidadeDisplay) {
          ;(maestriasByEspecialidade[especialidadeDisplay] ??= []).push(`[[${base}]]`)
        }
      } else {
        ;(flatMaePorPericia[periciaDisplay] ??= []).push(base)
      }
    } else if (sub === 'Especialização' && !aninhado) {
      ;(flatEspPorPericia[periciaDisplay] ??= []).push(base)
    }
  }
  // pareia maestrias planas ↔ especialidades planas da mesma perícia (débito).
  for (const [pericia, maes] of Object.entries(flatMaePorPericia)) {
    for (const esp of flatEspPorPericia[pericia] ?? []) {
      for (const mae of maes) (maestriasByEspecialidade[esp] ??= []).push(`[[${mae}]]`)
    }
  }
  for (const map of [especializacoes, maestrias, maestriasByEspecialidade]) {
    for (const key of Object.keys(map)) map[key]!.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }
  return { especializacoes, maestrias, maestriasByEspecialidade }
}

// ───────────────── fontes de regra por path (tooltips de Fonte) ─────────────────

/** Espelho de computeSources (plugin extract/rule-elements-extractor.ts:
 *  756-767): targetRaw → sourceNotes das rules APLICADAS cujo target chegou
 *  aos deltas. Constraints (`escolher`) escrevem em `__constraint__<target>`
 *  — registradas sob essa chave, como o applier do plugin. */
export function computeRuleSources(
  appliedRules: ParsedRule[],
  deltas: Deltas,
): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const r of appliedRules) {
    const a = r.action
    let targetKey = 'targetRaw' in a ? (a as { targetRaw?: string }).targetRaw ?? null : null
    if (!targetKey) continue
    if (!(targetKey in deltas)) {
      const constraintKey = `__constraint__${targetKey}`
      if (!(constraintKey in deltas)) continue
      targetKey = constraintKey
    }
    const cur = out.get(targetKey) ?? []
    if (!cur.includes(r.sourceNote)) cur.push(r.sourceNote)
    out.set(targetKey, cur)
  }
  return out
}

/** Mapeia campo capitalizado do target → campo camelCase do model — espelho
 *  de PERICIA_FIELD/SIMPLE_FIELD (plugin diff/target-to-model-path.ts). */
const TARGET_FIELD: Record<string, string> = {
  Proficiencia: 'proficiencia',
  Atributo: 'atributo',
  Bonus_Item: 'bonusItem',
  Bonus_Especial: 'bonusEspecial',
  Especializacao: 'especializacao',
  Maestria: 'maestria',
  Complemento: 'complemento',
}

const LISTA_TARGET_RX =
  /^(Pericias|Oficios|Defesas_Resistencias|Sentidos|Movimento)\.Lista\.([^.*[\]]+)\.([^.]+)$/

const LISTA_NAMESPACE: Record<string, string> = {
  Pericias: 'pericias',
  Oficios: 'oficios',
  Defesas_Resistencias: 'defesasResistencias',
  Sentidos: 'sentidos',
  Movimento: 'movimento',
}

/** Espelho (subset usado pelos tooltips da ficha) de targetToModelPath
 *  (plugin diff/target-to-model-path.ts): targets das 5 listas de
 *  proficiência + Ataques.Proficiencia + proficiências de equipamento. */
export function targetToModelPath(targetRaw: string): string | null {
  const lista = LISTA_TARGET_RX.exec(targetRaw)
  if (lista) {
    const [, ns, nome, field] = lista as unknown as [string, string, string, string]
    return `${LISTA_NAMESPACE[ns]}.${nome}.${TARGET_FIELD[field] ?? field}`
  }
  if (targetRaw === 'Ataques.Proficiencia') return 'ataques.proficiencia'
  // Espelho do case "atributo" do plugin (target-to-model-path.ts:92-95):
  // `Definir Atributos.Principal X` também alimenta o path do tooltip.
  if (targetRaw === 'Atributos.Principal') return 'atributoPrincipal'
  const armadura = /^Inventario\.Armadura\.Proficiencia\.([^.]+)$/.exec(targetRaw)
  if (armadura) return `inventario.armadura.proficiencias.${armadura[1]}`
  if (targetRaw === 'Inventario.Escudo.Proficiencia') return 'inventario.escudo.proficiencia'
  // Segmento MINÚSCULO (simples/marciais/especificas) — espelho de
  // resolveInventario (plugin rule-target-registry.ts:246-252:
  // `armasProf[1].toLowerCase()`).
  const armas = /^Inventario\.Armas\.Proficiencia\.(Simples|Marciais|Especificas)$/.exec(targetRaw)
  if (armas) return `inventario.armas.proficiencia.${armas[1]!.toLowerCase()}`
  // Potência Mágica e EM Máximo (Definir Magias.Potencia/EM) — pro tooltip das
  // FONTES de elementos de regra no número (#145).
  if (targetRaw === 'Magias.Potencia') return 'magias.potencia'
  if (targetRaw === 'Magias.EM') return 'magias.em'
  if (targetRaw === 'Magias.Secundaria.Potencia') return 'magias.secundaria.potencia'
  if (targetRaw === 'Magias.Secundaria.EM') return 'magias.secundaria.em'
  // slots de magia (pool Arcana e por escola — rules/slots-magia.ts), pra
  // rastrear a FONTE de cada slot
  const slot = /^Magias\.(Secundaria\.)?(?:Lista\.([^.]+)\.)?Slots\.([BAEMU])$/.exec(targetRaw)
  if (slot) return `magias.${slot[1] ? 'secundaria.' : ''}${slot[2] ? `escolas.${slot[2]}.` : ''}slots.${slot[3]}`
  return null
}

/** Espelho de typeForPath (plugin view-model.ts:400-408): `.bonusItem` vem
 *  SEMPRE de equipamento/tesouro; o resto é Regra. */
function typeForPath(modelPath: string): 'Tesouro' | 'Regra' {
  return modelPath.endsWith('.bonusItem') ? 'Tesouro' : 'Regra'
}

/** Espelho de deriveRuleSourcesByPath (plugin view-model.ts:410-455):
 *  source canônico `Tipo.[[<basename>]]` por path do model; a restrição de
 *  Atributo Principal sai sob `atributoPrincipal`. */
export function deriveRuleSourcesByPath(sources: Map<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const append = (path: string, sourceNotes: string[]): void => {
    const type = typeForPath(path)
    const builds = sourceNotes.map((n) => {
      const last = n.split('/').pop() ?? n
      const base = last.replace(/\.md$/i, '')
      return `${type}.[[${base}]]`
    })
    const seen = new Set<string>(out[path] ?? [])
    const merged = [...(out[path] ?? [])]
    for (const b of builds) {
      if (seen.has(b)) continue
      seen.add(b)
      merged.push(b)
    }
    out[path] = merged
  }
  for (const [targetRaw, sourceNotes] of sources) {
    if (targetRaw === '__constraint__Atributos.Principal') {
      append('atributoPrincipal', sourceNotes)
      continue
    }
    const path = targetToModelPath(targetRaw)
    if (!path) continue
    append(path, sourceNotes)
  }
  return out
}

const NAEM = new Set(['N', 'A', 'E', 'M'])

/** Espelho de deriveSourcesPerRank (plugin view-model.ts:461-495) com o
 *  byRank derivado das rules aplicadas: pra cada `Definir <X>.Proficiencia
 *  <rank>` aplicado, registra `[[basename]]` no rank — inclui TODAS as
 *  tentativas (mesmo perdedoras do max-merge), como o deltaSources.byRank
 *  do plugin. */
export function deriveSourcesPerRank(
  appliedRules: ParsedRule[],
): Record<string, Partial<Record<'N' | 'A' | 'E' | 'M', string[]>>> {
  const out: Record<string, Partial<Record<'N' | 'A' | 'E' | 'M', string[]>>> = {}
  for (const r of appliedRules) {
    const a = r.action
    if (a.kind !== 'definir') continue
    if (!a.targetRaw.endsWith('.Proficiencia') && a.targetRaw !== 'Ataques.Proficiencia') continue
    const rank = a.valueRaw.trim().toUpperCase()
    if (!NAEM.has(rank)) continue
    const path = targetToModelPath(a.targetRaw)
    if (!path) continue
    const base = `[[${(r.sourceNote.split('/').pop() ?? r.sourceNote).replace(/\.md$/i, '')}]]`
    const entry = (out[path] ??= {})
    const list = (entry[rank as 'N' | 'A' | 'E' | 'M'] ??= [])
    if (!list.includes(base)) list.push(base)
  }
  return out
}

/** Célula da linha de Atributos do Editável — espelho de renderAttrBox
 *  (plugin render/groups/perfil-card.ts:598-700): ranks 3-1 com cascata
 *  (rank N exclui atributos usados em ranks > N), rank 3 respeita
 *  `principalAllowed`, editável só com 2+ opções; rank 0 residual readonly. */
export interface AtributoCell {
  rank: 3 | 2 | 1 | 0
  /** Atributo atual do slot (null = FM incompleto). */
  current: AtributoId | null
  /** Opções elegíveis; select só quando length >= 2 (canChoose do plugin). */
  options: AtributoId[]
  isPrincipal: boolean
}

export function atributoCells(
  atributos: Record<AtributoId, number>,
  principal: AtributoId | null,
  principalAllowed: AtributoId[] | null,
  /** Restrição do slot de rank 2 (`Restringir Atributos.Secundario`, ex.: Luta
   *  Artística do Bardo exige FOR ou AGI 2). Divergência consciente do plugin,
   *  que ainda não lê essa chave. */
  secundarioAllowed: AtributoId[] | null = null,
): AtributoCell[] {
  const attrByRank = (rank: number): AtributoId | null =>
    ATRIBUTOS.find((a) => atributos[a] === rank) ?? null
  const out: AtributoCell[] = []
  for (const rank of [3, 2, 1] as const) {
    const currentAttr = attrByRank(rank)
    const excluded = new Set<AtributoId>()
    for (const r of [3, 2, 1] as const) {
      if (r <= rank) break
      const a = attrByRank(r)
      if (a) excluded.add(a)
    }
    const allowed =
      rank === 3 && principalAllowed && principalAllowed.length > 0
        ? new Set(principalAllowed)
        : rank === 2 && secundarioAllowed && secundarioAllowed.length > 0
          ? new Set(secundarioAllowed)
          : null
    const options = ATRIBUTOS.filter((a) => !excluded.has(a) && (!allowed || allowed.has(a)))
    out.push({
      rank,
      current: currentAttr ?? options[0] ?? null,
      options,
      isPrincipal: rank === 3 && currentAttr !== null && currentAttr === principal,
    })
  }
  // Rank 0 residual — sempre readonly (perfil-card.ts:689-699).
  const used = new Set(out.map((c) => c.current).filter(Boolean) as AtributoId[])
  const rem = ATRIBUTOS.find((a) => !used.has(a)) ?? null
  out.push({ rank: 0, current: rem, options: [], isPrincipal: false })
  return out
}

/** Troca de atributo com SWAP determinístico — espelho de applyChange
 *  (plugin perfil-card.ts:621-634). Devolve o novo mapa + principal. */
export function swapAtributo(
  atributos: Record<AtributoId, number>,
  rank: 1 | 2 | 3,
  newAttr: AtributoId,
): { atributos: Record<AtributoId, number>; principal: AtributoId } {
  const next: Record<AtributoId, number> = { ...atributos }
  const oldAttr = ATRIBUTOS.find((a) => atributos[a] === rank) ?? null
  if (oldAttr !== newAttr) {
    const oldRankOfNewAttr = next[newAttr]
    next[newAttr] = rank
    if (oldAttr) next[oldAttr] = oldRankOfNewAttr
  }
  const principal = ATRIBUTOS.find((a) => next[a] === 3) ?? newAttr
  return { atributos: next, principal }
}

/** Espelho de deriveprincipalAllowed (plugin view-model.ts:768-775). */
function derivePrincipalAllowed(calculated: Deltas): AtributoId[] | null {
  return deriveAttrAllowed(calculated, 'Principal')
}

/** Atributos permitidos num slot restrito (`__constraint__Atributos.<slot>`). */
function deriveAttrAllowed(calculated: Deltas, slot: 'Principal' | 'Secundario'): AtributoId[] | null {
  const raw = calculated[`__constraint__Atributos.${slot}`]
  if (!Array.isArray(raw)) return null
  const allowed = raw.filter((a): a is AtributoId => a === 'FOR' || a === 'AGI' || a === 'INT' || a === 'PRE')
  return allowed.length > 0 ? allowed : null
}

/** Espelho de annotateSubclassChoices (plugin cola/enrichments.ts:152-164):
 *  isSubclass quando a SOURCE NOTE (pai) tem `subcategoria: Subclasse`. */
function annotateSubclassChoices(
  choices: ChoiceDescriptor[],
  visitedDocs: Map<string, VaultDoc>,
): ChoiceDescriptor[] {
  return choices.map((c) => {
    const baseName = c.sourceNote.split('/').pop()?.replace(/\.md$/i, '') ?? ''
    const doc = visitedDocs.get(baseName)
    const subcat = String(doc?.frontmatter?.['subcategoria'] ?? doc?.subtype ?? '').trim()
    return { ...c, isSubclass: subcat === 'Subclasse' }
  })
}

/** Opção de dropdown pronta pro render (valor FM + rótulo de exibição). */
export interface LinkedOption {
  /** Valor como o FM grava (wikilink com alias curto quando aplicável). */
  value: string
  label: string
}

export interface HeroProjection {
  /** #452 r9: a extração desta projeção veio de um SEED antigo (ex.: a classe
   *  acabou de trocar e o BFS fresco ainda não aterrissou) — consumidores que
   *  listam ESCOLHAS derivadas (subclasses do wizard) escondem em vez de
   *  mostrar as da classe anterior por um frame. Setado pelo useHeroRules. */
  stale?: boolean
  /** Dropdown de Classe — vault scan (process-yaml-vault-scans.ts:50-55). */
  classes: LinkedOption[]
  /** #382: opções de Modificador do MONSTRO (Competente/Elite/Solo) — notas
   *  reais de Sistema/Regras/Bestiário/Modificadores/ filtradas pelo
   *  vocabulário do parseModificador (paridade com as pills do plugin,
   *  perfil-card.ts:176-180). `value` é o valor PLANO que o FM grava
   *  (serialize-to-fm.ts:182 do plugin). Vazio fora da família Monstro. */
  modificadores: LinkedOption[]
  /** #395: opções de Raça do MONSTRO (Goblin/Orc/Kobold/…) — notas de
   *  Sistema/Regras/Bestiário/Raças/. Vazio fora da família Monstro. */
  racas: LinkedOption[]
  /** Tipos de COMPANHEIRO ANIMAL (o FM.Classe do CA aponta pro doc do tipo,
   *  ex.: [[Companheiro Animal Canino]]) — CA criado no app escolhe por aqui
   *  (na vault o QuickAdd preenchia). Vazio fora da família CA. */
  tiposCompanheiro: LinkedOption[]
  /** Dropdown de Sintonia — Traços raiz com alias curto (perfil-card.ts:514-522). */
  sintonias: LinkedOption[]
  /** True quando uma rule define Sintonia (metaRuleLocked, view-model.ts:362-364). */
  sintoniaRuleLocked: boolean
  /** Escolhas de subclasse (isSubclass) pro cartão de perfil (tab-perfil.ts:78). */
  subclassChoices: Array<{
    choiceKey: string
    /** Basename da nota pai (label da seção — perfil-card.ts:439). */
    parent: string
    /** Opções com alias curto (perfil-card.ts:441). */
    options: LinkedOption[]
    /** Pick atual (alias curto aplicado) ou null. */
    pick: string | null
    pickSource: ChoiceDescriptor['source']
  }>
  /** Demais escolhas (aba Habilidades) — mantidas pra consumo futuro. */
  habilidadeChoices: ChoiceDescriptor[]
  /** Restrição do Atributo Principal (`Escolher Atributos.Principal ...`). */
  principalAllowed: AtributoId[] | null
  /** Restrição do atributo de rank 2 (`Restringir Atributos.Secundario ...`). */
  secundarioAllowed: AtributoId[] | null
  /** Células da linha de Atributos (cascata + principal). */
  atributos: AtributoCell[]
  /** Opções de Perícia pelo Passado (passado-options.ts). */
  periciasPassado: PericiaOption[]
  passadoPericiaPick: string | null
  /** Opções de Ofício pelo Passado. */
  oficiosPassado: OficioPassadoOption[]
  passadoOficioPick: OficioPassadoValue | null
  /** Linhas do dropdown de Naturalidade (árvore do Atlas). */
  naturalidadeLines: NaturalidadeLine[]
  /** Fontes canônicas `Tipo.[[base]]` por path do model (tooltips de Fonte)
   *  — espelho de vm.derived.ruleSourcesByPath do plugin. */
  ruleSourcesByPath: Record<string, string[]>
  /** Fontes `[[base]]` por rank pros NAEM rule-driven (defesas/sentidos/
   *  ataque) — espelho de vm.derived.sourcesPerRank do plugin. */
  sourcesPerRank: Record<string, Partial<Record<'N' | 'A' | 'E' | 'M', string[]>>>
  /** Opções de Especialização por PericiaId (`[[Nome]]`) — espelho de
   *  vm.derived.especializacaoOptions (scan da vault). */
  especializacaoOptions: Record<string, string[]>
  /** Opções de Maestria por PericiaId — espelho de maestriaOptions. */
  maestriaOptions: Record<string, string[]>
  /** #313: maestrias por ESPECIALIDADE (slug do basename) — cada especialidade
   *  libera só as suas 2 matérias. */
  maestriasByEspecialidade: Record<string, string[]>
  /** #417: proficiência da escola OCULTA ArcanaEssencial — gate das magias
   *  Essenciais (plugin view-model.ts:609-628: "gateia pela proficiência
   *  oculta ArcanaEssencial, não mais Arcanista"). Concedida por Truque
   *  Mágico/Utensílio Mágico (especialização/maestria de Arcana, qualquer
   *  classe) e pelas notas-base do Arcanista. O merge NÃO materializa a
   *  escola no FM (oculta — o display das aprendidas segue Negra/Branca). */
  profEssencial: 'N' | 'A' | 'E' | 'M'
  /** #417: idem no escopo SECUNDÁRIO (Treinamento de Arcanista —
   *  Magias.Secundaria.Lista.ArcanaEssencial). */
  profEssencialSec: 'N' | 'A' | 'E' | 'M'
  /** Deltas convergidos (debug/testes). */
  calculated: Deltas
  /** FM DERIVADO = FM salvo + calculated mesclado (mesmo shape do FM). As abas
   *  leem daqui pra render LIVE com cascata — espelho de vm.model do Editável
   *  (finalVolatile.sheetVolatile = propMem ⊕ calculated ⊕ userEdits). */
  derivedFm: Record<string, unknown>
}

/** Nome do grupo de escola no FM (com espaços, como o save do plugin) por
 *  destino resolvido — espelho do escolaId→label do serialize-to-fm. */
export const MAGIA_ESCOLA_NOME: Record<string, string> = {
  Anima: 'Anima',
  Tesouros: 'Tesouros',
  ArcanaNegra: 'Arcana Negra',
  ArcanaBranca: 'Arcana Branca',
}

/** Escolas cujas magias vêm das ESSÊNCIAS (habilidades compradas com o slot
 *  da escola — rules/essencia-slots.ts, rules/slots-magia.ts): o slot dela é
 *  gasto no Círculo das Essências; não há magia avulsa dessas escolas. */
export const ESCOLAS_POR_ESSENCIA: ReadonlySet<string> = new Set([MAGIA_ESCOLA_NOME.Anima!])

const WIKI_BASE_RX = /^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/
function wikiBase(s: string): string {
  const m = s.match(WIKI_BASE_RX)
  return (m ? m[1]! : s).trim()
}

/** Arcana genérica (Especial/Essencial ou nota sem `escola`): roteia pra escola
 *  Arcana onde o herói tem proficiência (≥A). Espelho de pickArcanaEspecial
 *  (enrichments.ts:438-443); sem prof → Branca (caso degenerado). `grupos` =
 *  escolas do escopo (Magias.Lista OU Magias.Secundaria.Lista). */
export function pickArcanaEspecial(grupos: Array<Record<string, unknown>>): string {
  const negra = grupos.find((g) => String(g?.Nome) === 'Arcana Negra')
  const prof = String(negra?.Proficiencia ?? 'N').trim().toUpperCase()
  return prof && prof !== 'N' ? MAGIA_ESCOLA_NOME.ArcanaNegra! : MAGIA_ESCOLA_NOME.ArcanaBranca!
}

/** #417 (era #296): as Magias Arcanas ESSENCIAIS entram no catálogo de
 *  não-aprendidas quando a proficiência OCULTA ArcanaEssencial ≥ A — espelho do
 *  isAllowed do plugin (view-model.ts:625-628: "Essencial gateia pela
 *  proficiência oculta ArcanaEssencial, NÃO MAIS Arcanista"). Truque Mágico/
 *  Utensílio Mágico concedem a qualquer classe; as notas-base do Arcanista e o
 *  Treinamento de Arcanista (secundária) concedem as deles. O trap do #296
 *  segue de pé: Bardo sem concessão tem prof N → nada de Essencial. O gate por
 *  RANK (prof ≥ rank da magia) fica no caller (escolaCobreRank com esta prof). */
export function shouldOfferEssenciais(profEssencial: 'N' | 'A' | 'E' | 'M'): boolean {
  return profEssencial !== 'N'
}

/** Escola-destino (Nome do grupo no FM) de uma magia concedida por regra —
 *  espelho de enrichMagias (cola/enrichments.ts:417-488). subcategoria da nota
 *  decide (FM visitado senão subtype do índice); Arcana usa `escola` (Negra/
 *  Branca) senão roteia por proficiência. `null` = escola não resolvível. */
export function escolaDestinoDaMagia(
  base: string,
  catalog: Catalog,
  visited: Map<string, VaultDoc>,
  grupos: Array<Record<string, unknown>>,
): string | null {
  const fm = visited.get(base)?.frontmatter as Record<string, unknown> | undefined
  let subcat = fm ? String(fm.subcategoria ?? '').trim() : ''
  if (!subcat) {
    const r = catalog.resolve(base)
    if (r.kind === 'doc') subcat = String(catalog.entryById.get(r.id)?.subtype ?? '').trim()
  }
  if (subcat === 'Anima') return MAGIA_ESCOLA_NOME.Anima!
  if (subcat === 'Tesouros') return MAGIA_ESCOLA_NOME.Tesouros!
  if (subcat === 'Arcana') {
    const esc = fm ? String(fm.escola ?? fm.Escola ?? '').trim() : ''
    if (esc === 'Negra') return MAGIA_ESCOLA_NOME.ArcanaNegra!
    if (esc === 'Branca') return MAGIA_ESCOLA_NOME.ArcanaBranca!
    return pickArcanaEspecial(grupos)
  }
  return null
}

/** #297: aplica o pick de uma `Escolha_Habilidades … Complementar Magias.Lista`
 *  na estrutura de escolas de `Magias(.Secundaria).Lista` (a lista é aninhada
 *  POR escola, não plana). Remove o pick ANTIGO (`oldTarget`) e qualquer
 *  duplicata do NOVO de TODOS os grupos, e adiciona a nova magia
 *  (`{[[X]]: source}`) no grupo `escolaDestino`. Puro: recebe/retorna os grupos
 *  de escola. O merge dedupa por link (appendMergeFmList) e o prune limpa o pick
 *  antigo órfão, então a regra reaplicada não duplica.  */
export function placeMagiaChoicePick(
  grupos: Array<Record<string, unknown>>,
  oldTarget: string | null,
  newTarget: string,
  escolaDestino: string,
  source: string,
): Array<Record<string, unknown>> {
  const keyBasename = (k: string): string =>
    ((k.replace(/^\[\[|\]\]$/g, '').split('|')[0] ?? '').split('/').pop() ?? '').trim()
  const strip = (lista: unknown): Array<Record<string, unknown>> =>
    (Array.isArray(lista) ? lista : []).filter((row) => {
      const t = keyBasename(Object.keys(row as Record<string, unknown>)[0] ?? '')
      return t !== newTarget && (oldTarget == null || t !== oldTarget)
    })
  const out: Array<Record<string, unknown>> = grupos.map((g) => ({ ...g, Lista: strip(g.Lista) }))
  const dest = out.find((g) => String(g.Nome) === escolaDestino)
  if (dest) (dest.Lista as Array<Record<string, unknown>>).push({ [`[[${newTarget}]]`]: source })
  return out
}

/** Distribui os deltas PLANOS `Magias.Lista` e `Magias.Secundaria.Lista`
 *  (magias concedidas por `Complementar Magias[.Secundaria].Lista [[X]]`,
 *  ex.: essências plenas/Menores) nos deltas POR ESCOLA
 *  `Magias[.Secundaria].Lista.<Escola>.Lista`, que o merge já sabe aninhar sob
 *  o grupo certo preservando a fonte por item. Sem isto, o delta plano não
 *  tinha handler no merge e as magias sumiam em chars criados no app (#bug4).
 *  Mirror do enrichMagias(escola) + serialize-to-fm (distribuição por escola).
 *  Na Secundária não existe Tesouros (plugin: lista nem existe) — cai no warn. */
function distributeMagiasCalculated(
  calculated: Deltas,
  catalog: Catalog,
  visited: Map<string, VaultDoc>,
  savedFm: Record<string, unknown>,
): Deltas {
  const magiasFm = (savedFm.Magias ?? {}) as Record<string, unknown>
  const scopes = [
    {
      flatKey: 'Magias.Lista',
      keyOf: (escola: string) => `Magias.Lista.${escola}.Lista`,
      grupos: (magiasFm.Lista ?? []) as Array<Record<string, unknown>>,
      temTesouros: true,
    },
    {
      flatKey: 'Magias.Secundaria.Lista',
      keyOf: (escola: string) => `Magias.Secundaria.Lista.${escola}.Lista`,
      grupos: ((magiasFm.Secundaria as Record<string, unknown> | undefined)?.Lista ?? []) as Array<
        Record<string, unknown>
      >,
      temTesouros: false,
    },
  ]
  let out: Deltas | null = null
  for (const scope of scopes) {
    const flat = (calculated as Record<string, unknown>)[scope.flatKey]
    if (!Array.isArray(flat)) continue
    out ??= { ...calculated }
    delete (out as Record<string, unknown>)[scope.flatKey]
    for (const item of flat) {
      const link =
        typeof item === 'string'
          ? item
          : item && typeof item === 'object' && 'link' in item
            ? String((item as { link: unknown }).link)
            : null
      if (!link) continue
      const escola = escolaDestinoDaMagia(wikiBase(link), catalog, visited, scope.grupos)
      if (!escola || (!scope.temTesouros && escola === MAGIA_ESCOLA_NOME.Tesouros)) {
        console.warn(`[pleitost-app] projeção: magia sem escola resolvível dropada — ${link}`)
        continue
      }
      const key = scope.keyOf(escola)
      const arr = ((out as Record<string, unknown>)[key] as unknown[]) ?? []
      arr.push(item)
      ;(out as Record<string, unknown>)[key] = arr
    }
  }
  return out ?? calculated
}

const LINEAGE_PREV_RANK: Record<string, string> = {
  // Só estes ranks têm PRÉ-REQUISITO de linha (pedido do usuário, bug #5):
  // Experiente exige a Adepta da mesma pasta; Mestre exige a Experiente.
  // Adepta/Básica/sem rank ficam livres (Treinamentos etc. não têm rank).
  Experiente: 'Adepta',
  Mestre: 'Experiente',
}

const RANK_GROUPS = new Set(['Básica', 'Adepta', 'Experiente', 'Mestre'])

/** Predicado "a pasta é uma LINHA?" pro filtro de linhagem (bug #5/#216).
 *  A convenção estrutural da vault é uma pasta POR linha de essência —
 *  Essência Flamejante/{base, Adepta, Experiente} (variantes Menores idem,
 *  sem a nota-base) — onde "a irmã da mesma pasta com o rank anterior"
 *  identifica uma progressão: no máximo UMA nota por estágio de rank.
 *  Pastas de CLASSE (Técnicas/Mago etc.) têm VÁRIAS notas por rank
 *  (subcategoria do índice), então não são linhas e o pré-requisito de
 *  linhagem NÃO se aplica — a lista do Selecionar da regra é a fonte de
 *  verdade, como no plugin (que não filtra essas options). Era esse filtro
 *  aplicado a Técnicas/Mago que reduzia a escolha da Maestria em Classe
 *  Secundária a uma só técnica (#216). */
function lineageFolderPredicate(catalog: Catalog): (folder: string) => boolean {
  const countsByFolder = new Map<string, Map<string, number>>()
  for (const e of catalog.content) {
    const folder = e.id.includes('/') ? e.id.slice(0, e.id.lastIndexOf('/')) : ''
    const rank = rankGroupLabel(String(e.subtype ?? '').trim())
    if (!folder || !RANK_GROUPS.has(rank)) continue
    const counts = countsByFolder.get(folder) ?? new Map<string, number>()
    counts.set(rank, (counts.get(rank) ?? 0) + 1)
    countsByFolder.set(folder, counts)
  }
  return (folder: string): boolean => {
    const counts = countsByFolder.get(folder)
    if (!counts) return true
    for (const n of counts.values()) if (n >= 2) return false
    return true
  }
}

/** Filtro de elegibilidade por LINHAGEM nas options dos Selecionar (app-side,
 *  bug #5): cada linha de essência é uma PASTA da vault (Essência Flamejante/
 *  {base, Adepta, Experiente}); opção Experiente/Mestre só aparece se o herói
 *  POSSUI a irmã da mesma pasta com o rank anterior. Tudo data-driven: pasta
 *  do id + `rank::` da nota (optionsMeta, anotado no extract) — nada de parse
 *  de nome. Só constrange options cuja pasta É uma linha (isLineageFolder);
 *  nas demais a lista do Selecionar vale inteira (#216). O pick atual sempre
 *  permanece (o select precisa exibi-lo). */
function filterChoiceOptionsByLineage(
  choices: ChoiceDescriptor[],
  visited: Map<string, VaultDoc>,
  ownedTargets: Set<string>,
  isLineageFolder: (folder: string) => boolean,
): ChoiceDescriptor[] {
  // pasta+rank de cada habilidade POSSUÍDA (docs já visitados pelo BFS —
  // itens de lista salvos são seeds).
  const ownedByFolder = new Map<string, Set<string>>()
  for (const t of ownedTargets) {
    const doc = visited.get(t)
    if (!doc) continue
    const folder = doc.id.includes('/') ? doc.id.slice(0, doc.id.lastIndexOf('/')) : ''
    const inline = linkLabel(String((doc.inlineFields ?? {})['rank'] ?? ''))
    const rank = rankGroupLabel(inline || String(doc.subtype ?? ''))
    if (!folder || !rank) continue
    const set = ownedByFolder.get(folder) ?? new Set<string>()
    set.add(rank)
    ownedByFolder.set(folder, set)
  }
  return choices.map((c) => {
    if (c.kind !== 'complementar-sel' || !c.optionsMeta) return c
    const eligible = (opt: string): boolean => {
      if (opt === c.pick) return true
      const meta = c.optionsMeta!.find((m) => m.option === opt)
      // Requisito explícito na nota (Mestre composta): vale ELE, não a pasta.
      if (meta?.requer?.length) {
        if (!meta.requer.every((t) => ownedTargets.has(t))) return false
        // Mestre composta: as duas Adeptas (requisitos) E ao menos uma delas
        // na forma Experiente (o "ou" que a gramática não expressa).
        if (meta.rank === 'Mestre') {
          const bases = meta.requer.filter((t) => / Adepta$/.test(t)).map((t) => t.replace(/ Adepta$/, ''))
          if (bases.length && !bases.some((b) => ownedTargets.has(`${b} Experiente`))) return false
        }
        return true
      }
      const prev = meta ? LINEAGE_PREV_RANK[meta.rank] : undefined
      if (!meta || !prev) return true
      if (!isLineageFolder(meta.folder)) return true
      return ownedByFolder.get(meta.folder)?.has(prev) ?? false
    }
    const options = c.options.filter(eligible)
    if (options.length === c.options.length) return c
    return { ...c, options, optionsMeta: c.optionsMeta.filter((m) => eligible(m.option)) }
  })
}

/** Monta a projeção a partir do resultado do extract + catálogo — espelho
 *  do miolo de buildViewModel (plugin view-model.ts:342-390). */
export function buildHeroProjection(
  model: RulesModel,
  result: HeroRulesResult,
  catalog: Catalog,
  savedFm: Record<string, unknown>,
): HeroProjection {
  const calculated = distributeMagiasCalculated(result.calculated, catalog, result.visitedDocs, savedFm)
  // Habilidades POSSUÍDAS (salvas + concedidas por regra) pro filtro de
  // linhagem das options (bug #5).
  const ownedHabTargets = new Set<string>()
  const savedHab = ((savedFm.Habilidades as Record<string, unknown> | undefined)?.Lista ?? []) as Array<
    Record<string, unknown>
  >
  for (const row of savedHab) {
    const k = Object.keys(row)[0]
    if (k) ownedHabTargets.add(wikiBase(k))
  }
  const calcHab = (calculated as Record<string, unknown>)['Habilidades.Lista']
  if (Array.isArray(calcHab)) {
    for (const it of calcHab) {
      const link = typeof it === 'string' ? it : (it as { link?: unknown })?.link
      if (typeof link === 'string') ownedHabTargets.add(wikiBase(link))
    }
  }
  const choicesFiltered = filterChoiceOptionsByLineage(
    result.choices,
    result.visitedDocs,
    ownedHabTargets,
    lineageFolderPredicate(catalog),
  )
  const periciasCov = coveredPericias(calculated)
  const oficiosCov = coveredOficios(calculated)
  const principalAllowed = derivePrincipalAllowed(calculated)
  const secundarioAllowed = deriveAttrAllowed(calculated, 'Secundario')
  const annotated = annotateSubclassChoices(choicesFiltered, result.visitedDocs)

  const linked = (wl: string): LinkedOption => ({ value: wl, label: linkLabel(wl) })

  const passadoOficioPick = (model.meta.passadoOficio ?? null) as OficioPassadoValue | null

  const ruleSources = computeRuleSources(result.appliedRules, calculated)
  const espMaes = listEspecializacoesByPericia(catalog)

  // FM DERIVADO (FM salvo + cascata) — base de leitura LIVE das abas. Os
  // Atributos vêm DAQUI (não do model salvo): `Definir/Escolher Atributos.
  // Principal` já rodou o swap em mergeCalculatedIntoFm, então o rank 3 e o
  // Principal refletem a classe AO VIVO — espelho de renderAttrBox lendo
  // vm.model (derivado), não o FM salvo (issue #58).
  const derivedFm = mergeCalculatedIntoFm(savedFm, calculated, result.appliedRules, result.orphanPicks)
  aplicarRegrasDeDesarmados(derivedFm as Record<string, unknown>, calculated, result.desarmadas)
  // #544: ajustes de REGRA do mundo ativo (Contexto-Def `regras`) — pós-
  // processo puro no derivado; fantasia (sem bloco) passa reto.
  aplicarRegrasDoMundo(derivedFm as Record<string, unknown>, catalog)
  const dAt = (derivedFm.Atributos ?? {}) as Record<string, unknown>
  const derivedAtributos: Record<AtributoId, number> = {
    FOR: num(dAt.FOR),
    AGI: num(dAt.AGI),
    INT: num(dAt.INT),
    PRE: num(dAt.PRE),
  }
  const dPrincipal = String(dAt.Principal ?? '').toUpperCase()
  const derivedPrincipal = (ATRIBUTOS as readonly string[]).includes(dPrincipal)
    ? (dPrincipal as AtributoId)
    : null

  const isMonstro = String(savedFm['subcategoria'] ?? '').trim() === 'Monstro'
  const isCompanheiro = String(savedFm['subcategoria'] ?? '').trim() === 'Companheiro Animal'

  return {
    // F5/#362: a família decide a FONTE das classes — Monstro usa as 8 classes
    // de bestiário; demais, as classes de aventureiro.
    classes: listNotesByCategoria(catalog, 'Classe', {
      pathPrefix: isMonstro ? BESTIARIO_CLASSES_PREFIX : CLASSES_PATH_PREFIX,
      comAlias: true,
    }).map(linked),
    tiposCompanheiro: isCompanheiro
      ? listNotesByCategoria(catalog, 'Habilidade', { pathPrefix: COMPANHEIRO_TIPOS_PREFIX })
          .filter((wl) => wl !== '[[Companheiro Animal]]')
          .map(linked)
      : [],
    // #382: Modificadores selecionáveis do Monstro — scan das notas da pasta
    // (categoria Habilidade) ∩ valores que o parseModificador aceita.
    modificadores: isMonstro
      ? listNotesByCategoria(catalog, 'Habilidade', { pathPrefix: MODIFICADORES_PATH_PREFIX })
          .map((wl) => parseModificador({ Modificador: wl }))
          .filter((m): m is NonNullable<typeof m> => m !== null)
          .map((m) => ({ value: m, label: m }))
      : [],
    // #395: Raças selecionáveis do Monstro — scan das notas de Raças (a raça
    // concede habilidades raciais + Sintonia/Tamanho/Movimento pela cascata).
    racas: isMonstro
      ? listNotesByCategoria(catalog, 'Habilidade', {
          pathPrefix: RACAS_PATH_PREFIX,
          subcategoria: 'Raça',
        }).map(linked)
      : [],
    sintonias: listNotesByCategoria(catalog, 'Sintonia', { subcategoria: null })
      .map((wl) => withAlias(wl, shortSintoniaName))
      .map(linked),
    sintoniaRuleLocked: calculated['Sintonia'] !== undefined,
    subclassChoices: annotated
      .filter((c) => c.isSubclass)
      .map((c) => ({
        choiceKey: c.choiceKey,
        parent: c.sourceNote.split('/').pop()?.replace(/\.md$/i, '') ?? '',
        options: c.options.map((o) => linked(withAlias(o, shortSubclassName))),
        pick: c.pick ? withAlias(c.pick, shortSubclassName) : null,
        pickSource: c.source,
      })),
    habilidadeChoices: annotated.filter((c) => !c.isSubclass),
    principalAllowed,
    secundarioAllowed,
    atributos: atributoCells(derivedAtributos, derivedPrincipal, principalAllowed, secundarioAllowed),
    periciasPassado: periciasPassadoOptions(model.meta.passadoPericia, periciasCov),
    passadoPericiaPick: model.meta.passadoPericia,
    oficiosPassado: oficiosPassadoOptions(passadoOficioPick, oficiosCov),
    passadoOficioPick,
    naturalidadeLines: naturalidadeSelectLines(listLocalizacoes(catalog)),
    ruleSourcesByPath: deriveRuleSourcesByPath(ruleSources),
    sourcesPerRank: deriveSourcesPerRank(result.appliedRules),
    especializacaoOptions: espMaes.especializacoes,
    maestriaOptions: espMaes.maestrias,
    maestriasByEspecialidade: espMaes.maestriasByEspecialidade,
    // #417: a escola oculta não entra no FM — a proficiência vem direto dos
    // deltas (Definir Magias[.Secundaria].Lista.ArcanaEssencial.Proficiencia).
    profEssencial: profRankOf(calculated['Magias.Lista.ArcanaEssencial.Proficiencia']),
    profEssencialSec: profRankOf(
      calculated['Magias.Secundaria.Lista.ArcanaEssencial.Proficiencia'],
    ),
    calculated,
    derivedFm,
  }
}

/** #417: valor de proficiência dos deltas → rank válido (senão N). */
function profRankOf(v: unknown): 'N' | 'A' | 'E' | 'M' {
  return v === 'A' || v === 'E' || v === 'M' ? v : 'N'
}
