// FORMAS FERAIS do Druida — porte do plugin autosheet
// (runtime/condicoes/feral-form.ts + extract/inject-feral-weapons.ts). As regras
// são as da nota Tradição Druídica (Guardião); os dados de cada forma vêm do
// bloco `forma:` da nota da ação (Forma Brutal etc.), escolhida em Acoes.Lista.
import type { VaultDoc } from '../data/types'
import {
  docField,
  fmOf,
  fmPath,
  heroAtributos,
  listaEntries,
  num,
  profLetter,
  str,
  wikiTarget,
  type ProfRow,
} from '../components/ficha/hero-model'
import { isEfeitoOn } from './state'

export interface FormaFeral {
  label: string
  iconeLigado: string
  iconeDesligado: string
  movimento: number
  /** Categorias de ataque natural (Presas, Garras, Mordida, Pancada). */
  ataques: string[]
  manobras: string[]
  /** 'Vigor' | 'Evasão' — null nas Formas Menores. */
  resistencia: string | null
  /** Ações de perícia em que a forma se especializa. */
  pericias: string[]
  habilidades: string[]
  beneficios: string
}

type RefDoc = (value: unknown) => VaultDoc | undefined

/** Arma natural por categoria, indexada pela FOR (plugin FERAL_NATURAL_WEAPONS,
 *  que é a tabela "Ataques Naturais" da nota Forma Feral). */
const ARMAS_NATURAIS: Record<string, readonly string[]> = {
  presas: ['Presas', 'Presas Letais', 'Presas Grandes'],
  garras: ['Garras', 'Garras Afiadas', 'Garras Grandes'],
  mordida: ['Mandíbula', 'Mandíbula Afiada', 'Mandíbula Grande'],
  pancada: ['Chifres', 'Chifres Letais', 'Chifres Grandes'],
}

export function armaNatural(categoria: string, forca: number): string {
  const tabela = ARMAS_NATURAIS[categoria.trim().toLowerCase()]
  if (!tabela) return categoria
  return tabela[Math.max(0, Math.min(tabela.length - 1, forca))]!
}

const semColchetes = (s: unknown): string => wikiTarget(str(s)) || str(s).trim()
const lista = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v == null ? [] : [v]).map(semColchetes).filter(Boolean)

function formaDoBloco(bloco: Record<string, unknown>): FormaFeral | null {
  const forma = bloco['forma'] as Record<string, unknown> | undefined
  if (str(bloco['tipo']) !== 'Forma' || !forma) return null
  const visual = (bloco['visual'] ?? {}) as Record<string, unknown>
  return {
    label: str(bloco['label']),
    iconeLigado: str(visual['iconeLigado']) || '🐾',
    iconeDesligado: str(visual['iconeDesligado']) || '🚫',
    movimento: num(forma['movimento']),
    ataques: lista(forma['ataques']),
    // as notas usam `manobras: []` ou `manobra: "[[X]]"`
    manobras: lista(forma['manobras'] ?? forma['manobra']),
    resistencia: semColchetes(forma['resistencia']) || null,
    pericias: lista(forma['pericias']),
    habilidades: lista(forma['habilidades']),
    beneficios: str(forma['beneficios']),
  }
}

/** O Xamã (e o Espírito Feral Menor) escolhe formas pro ESPÍRITO que invoca —
 *  o personagem não se transforma. */
export function soInvocaEspirito(fm: Record<string, unknown>): boolean {
  const nomes = listaEntries(fmPath(fm, 'Habilidades', 'Lista')).map((e) => e.target.split('/').pop()!)
  const xama = nomes.some((n) => n === 'Tradição Druídica (Xamã)' || n === 'Espírito Feral Menor')
  const muda = nomes.some((n) => n === 'Tradição Druídica (Guardião)' || n === 'Forma Feral Menor')
  return xama && !muda
}

/** Formas que o herói assume (as escolhidas entre as ações). */
export function formasDoHeroi(fm: Record<string, unknown>, refDoc: RefDoc): FormaFeral[] {
  return soInvocaEspirito(fm) ? [] : formasDasAcoes(fm, refDoc)
}

/** Formas escolhidas entre as ações — pra assumir ou pra dar ao espírito. */
export function formasDasAcoes(fm: Record<string, unknown>, refDoc: RefDoc): FormaFeral[] {
  const out = new Map<string, FormaFeral>()
  for (const acao of listaEntries(fmPath(fm, 'Acoes', 'Lista'))) {
    const blocos = fmOf(refDoc(`[[${acao.target}]]`))['Efeitos_Interativos']
    if (!Array.isArray(blocos)) continue
    for (const bloco of blocos as Record<string, unknown>[]) {
      const forma = formaDoBloco(bloco)
      if (forma) out.set(forma.label, forma)
    }
  }
  return [...out.values()]
}

export function formaAtiva(fm: Record<string, unknown>, refDoc: RefDoc): FormaFeral | null {
  const efeitos = (fmPath(fm, 'Interativa', 'Efeitos_Ativos') ?? {}) as Record<string, unknown>
  return formasDoHeroi(fm, refDoc).find((f) => isEfeitoOn(efeitos[f.label])) ?? null
}

/** Os dados de arma natural que a forma usa com a FOR do herói. */
export function armasDaForma(fm: Record<string, unknown>, forma: FormaFeral): string[] {
  const forca = heroAtributos(fm).values['FOR'] ?? 0
  return forma.ataques.map((c) => armaNatural(c, forca))
}

/** A ficha "na forma": só os ataques naturais (as armas empunhadas fundem com
 *  o corpo) e as manobras; INT no lugar de FOR/AGI quando for maior. */
export function fmNaForma(
  fm: Record<string, unknown>,
  forma: FormaFeral,
  refDoc: RefDoc,
): Record<string, unknown> {
  const { values: at } = heroAtributos(fm)
  const melhor = (base: string): string => ((at['INT'] ?? 0) > (at[base] ?? 0) ? 'INT' : base)
  const linhas = ((fmPath(fm, 'Ataques', 'Lista') ?? []) as Record<string, unknown>[]).filter(
    (r) => str(r['Nome']) === 'Manobras',
  )
  const naturais = armasDaForma(fm, forma).map((nome) => {
    const props = docField(refDoc(`[[${nome}]]`), 'propriedades')
    const precisa = (Array.isArray(props) ? props.map(str).join(' ') : str(props)).includes('Precisa')
    const base = precisa && (at['AGI'] ?? 0) > (at['FOR'] ?? 0) ? 'AGI' : 'FOR'
    return {
      Nome: `[[${nome}]]`,
      Fonte: 'Forma',
      Atributo: melhor(base),
      Categoria: null,
      Bonus_Item: 0,
      Propriedade: null,
      Bonus_Especial: 0,
    }
  })
  const ataques = (fm['Ataques'] ?? {}) as Record<string, unknown>
  const inventario = (fm['Inventario'] ?? {}) as Record<string, unknown>
  const armas = (inventario['Armas'] ?? {}) as Record<string, unknown>
  return {
    ...fm,
    Ataques: { ...ataques, Lista: linhas.map((r) => ({ ...r, Atributo: melhor('FOR') })) },
    // na lista de ARMAS: é dela que o motor lê grupo e propriedades (Aspectos,
    // Apunhalante…)
    Inventario: { ...inventario, Armas: { ...armas, Lista: naturais } },
  }
}

type Rank = 'N' | 'A' | 'E' | 'M'
const ORDEM: Record<Rank, number> = { N: 0, A: 1, E: 2, M: 3 }
export const maiorRank = (a: Rank, b: Rank): Rank => (ORDEM[b] > ORDEM[a] ? b : a)

/** Proficiência druídica: Adepto de partida; Experiente com a Tradição
 *  Duradoura (ou no 7º nível do Treinamento de Druida); Mestre com a Tradição
 *  Eterna. As notas dizem isso em texto — esta é a única tabela disso no app. */
export function profDruidica(fm: Record<string, unknown>): Rank {
  const nomes = listaEntries(fmPath(fm, 'Habilidades', 'Lista')).map((e) => e.target.split('/').pop()!)
  const tem = (inicio: string) => nomes.some((n) => n.startsWith(inicio))
  if (tem('Tradição Eterna')) return 'M'
  if (tem('Tradição Duradoura')) return 'E'
  if (tem('Treinamento de Druida') && num(fm['Nível']) >= 7) return 'E'
  return 'A'
}

/** Linha de Defesa/Resistência dentro da forma: a Defesa pode usar INT no lugar
 *  de AGI; a resistência da forma pode usar a proficiência druídica. */
export function defesaNaForma(row: ProfRow, forma: FormaFeral | null, fm: Record<string, unknown>): ProfRow {
  if (!forma) return row
  const nome = str(row.Nome)
  if (nome === 'Defesa') {
    const { values: at } = heroAtributos(fm)
    return (at['INT'] ?? 0) > (at[str(row.Atributo)] ?? 0) ? { ...row, Atributo: 'INT' } : row
  }
  // a nota chama Reflexo de Evasão
  const alvo = forma.resistencia === 'Evasão' ? 'Reflexo' : forma.resistencia
  if (nome !== alvo) return row
  return { ...row, Proficiencia: maiorRank(profLetter(row) as Rank, profDruidica(fm)) }
}

/** Ação de perícia em que a forma se especializa: proficiência druídica com
 *  INT. Devolve a linha a usar (null se a forma não cobre a ação). */
export function periciaNaForma(
  row: ProfRow,
  acao: string,
  forma: FormaFeral | null,
  fm: Record<string, unknown>,
): ProfRow | null {
  if (!forma?.pericias.includes(acao)) return null
  return { ...row, Atributo: 'INT', Proficiencia: maiorRank(profLetter(row) as Rank, profDruidica(fm)) }
}

/** Nome do efeito-pai que as notas usam pra dizer "em qualquer Forma Feral". */
export const FORMA_FERAL = 'Forma Feral'

/** Efeito que a nota faz depender de estar em Forma Feral (`links.requer`) —
 *  não tem botão: vale sozinho enquanto houver forma ligada. */
export function dependeDeForma(d: { parameters: Record<string, string> }): boolean {
  return (d.parameters['Requer'] ?? '').split('|').includes(FORMA_FERAL)
}

/** Aspecto: estado que encanta os ataques naturais — só existe em forma. */
export function ehAspecto(d: { tipo?: string; aplicacao?: string; sharedFrom?: string }): boolean {
  return d.tipo === 'Estado' && d.aplicacao === 'AtaqueNatural' && !d.sharedFrom
}

/** Elementos do Círculo Druídico do herói — "Círculo do Oceano (Água e Terra)". */
export function elementosDoCirculo(fm: Record<string, unknown>): string[] {
  for (const e of listaEntries(fmPath(fm, 'Habilidades', 'Lista'))) {
    const nome = e.target.split('/').pop()!
    const par = /^C[íi]rculo do [^(]*\(([^)]+)\)/.exec(nome)
    if (par) return par[1]!.split(/\s+e\s+/i).map((s) => s.trim())
  }
  return []
}

/** A EM investida em Aspectos é repartida entre eles (nota Aspecto Feral): a
 *  soma não passa da EM máxima do nível. Devolve quanto vale cada aspecto
 *  ligado; quem não couber (nem com o mínimo dele) fica de fora. */
export function repartirEmDosAspectos(
  aspectos: readonly { label: string; numericSelector?: { label: string; min: number; max: number } }[],
  efeitos: Record<string, unknown>,
  seletores: Record<string, unknown>,
  emMax: number,
): { porAspecto: Map<string, number>; usado: number } {
  const porAspecto = new Map<string, number>()
  let usado = 0
  for (const a of aspectos) {
    const em = a.numericSelector
    if (!em || porAspecto.has(a.label) || !isEfeitoOn(efeitos[a.label])) continue
    const pedido = num(seletores[`${a.label}::${em.label}`] ?? em.min)
    const vale = Math.min(Math.max(pedido, em.min), em.max, emMax - usado)
    if (vale < em.min) continue
    porAspecto.set(a.label, vale)
    usado += vale
  }
  return { porAspecto, usado }
}
