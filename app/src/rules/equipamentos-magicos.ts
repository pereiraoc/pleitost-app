// LIMITE DE EQUIPAMENTOS MÁGICOS VESTIDOS + estado "inativo" (pedido do dono,
// 2026-12). Fonte da regra: vault, Sistema/Equipamento/Tesouros/Tesouros.md —
//   "### Equipamentos Mágicos: Equipamentos mágicos são vestidos pelo
//    personagem, garantido seus efeitos passivamente. Um herói pode ter um
//    máximo de 3 + PRE equipamentos mágicos vestidos, esse número aumenta para
//    5 + PRE no 4º nível e 7 + PRE no 7º nível."
//   "### Imbuições: … Caso você queira usar os efeitos ativáveis de um item com
//    imbuição (e não somente o bônus numérico para Ataques, etc), ela conta
//    para seu limite de equipamentos mágicos vestidos."
//
// A tabela 3/5/7 + atributo é LIDA da nota (FM `limite_equipamentos_magicos`);
// artefato vestido ocupa vaga (com botão); imbuição PASSIVA (usos: passivo —
// Aço Solar, Ferro Frio) não ocupa vaga. Decisões do dono, 2026-12.
//
// O QUE É "equipamento mágico" vem da TAXONOMIA central de itens (item-taxonomy:
// a subpasta do doc é a categoria) — nunca de lista de nomes. A POLÍTICA abaixo
// diz o que cada categoria faz com o limite.
//
// ESTADO "INATIVO" (não vestido): não conta no limite E não concede seus
// efeitos. Onde vive (padrão por tipo de linha do FM):
//   - Inventario.Tesouros é lista de ALIASES (string, sem onde pendurar um
//     campo) → lista paralela `Inventario.Tesouros_Inativos` de chaves
//     (alias, ou "alias #N" na N-ésima repetição idêntica);
//   - linhas-objeto (Implementos, Armas.Lista[i], Armadura, Escudo) → campo
//     `Inativo: true` na própria linha (viaja com a linha).
// Tesouro/implemento inativo é RETIRADO do FM que o motor de regras lê
// (aplicarInativos) — some do bônus, das magias concedidas, dos usos e dos
// efeitos interativos. Imbuição inativa (gear) mantém o bônus numérico e só
// deixa de contar no limite (os efeitos ativáveis ficam indisponíveis na UI).
import type { VaultDoc } from '../data/types'
import { fmPath, num, str, wikiTarget } from '../components/ficha/hero-model'
import { itemCategoria, type ItemCategoria } from '../components/compendium/item-taxonomy'
import { linkLabel } from '../markdown/dataview-value'

/** Regra do limite como a NOTA declara (Tesouros.md, FM `limite_equipamentos_magicos`:
 *  `atributo: PRE`, `nivel_1: 3`, `nivel_4: 5`, `nivel_7: 7`). Faixas do maior
 *  nível pro menor. */
export interface RegraLimite {
  atributo: string
  faixas: Array<{ aPartirDoNivel: number; base: number }>
}

/** Lê a regra do doc da nota Tesouros; `undefined` se o campo faltar/estiver
 *  inválido (aí vale a tabela de reserva abaixo). */
export function lerRegraLimite(doc: VaultDoc | undefined): RegraLimite | undefined {
  const raw = (doc?.frontmatter as Record<string, unknown> | undefined)?.['limite_equipamentos_magicos']
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const faixas: RegraLimite['faixas'] = []
  for (const [k, v] of Object.entries(o)) {
    const m = /^nivel_(\d+)$/.exec(k)
    const base = Number(v)
    if (m && Number.isFinite(base)) faixas.push({ aPartirDoNivel: Number(m[1]), base })
  }
  if (!faixas.length) return undefined
  faixas.sort((a, b) => b.aPartirDoNivel - a.aPartirDoNivel)
  return { atributo: str(o['atributo']).trim() || 'PRE', faixas }
}

/** Nota que declara a regra (basename único na vault). */
export const NOTA_REGRA_LIMITE = '[[Tesouros]]'

/** TABELA DE RESERVA — só vale se a nota não trouxer `limite_equipamentos_magicos`.
 *  A fonte é a nota; ordem do maior nível pro menor. */
export const LIMITE_EQUIPAMENTOS_MAGICOS = {
  fonte: 'Sistema/Equipamento/Tesouros/Tesouros.md (### Equipamentos Mágicos)',
  faixas: [
    { aPartirDoNivel: 7, base: 7 },
    { aPartirDoNivel: 4, base: 5 },
    { aPartirDoNivel: 1, base: 3 },
  ],
} as const

/** Como cada categoria de item se relaciona com o limite:
 *  - 'veste'    → equipamento mágico vestido: conta enquanto ATIVO;
 *  - 'ativavel' → imbuição: o bônus numérico é sempre dado; só conta se o
 *                 jogador quer usar os efeitos ativáveis (ATIVO);
 *  - 'nao'      → fora do limite. */
export type PoliticaLimite = 'veste' | 'ativavel' | 'nao'

export const POLITICA_POR_CATEGORIA: Record<ItemCategoria, PoliticaLimite> = {
  equipamento: 'veste',
  // Implemento (+ foco) é peça vestida/empunhada que dá bônus passivo; a nota
  // não o cita no limite de forma explícita → decisão a confirmar com o dono.
  implemento: 'veste',
  imbuicao: 'ativavel',
  qualidade: 'nao',
  consumivel: 'nao',
  // Artefato vestido ocupa vaga (decisão do dono, 2026-12), com VESTIDO/INATIVO.
  artefato: 'veste',
  arma: 'nao',
  escudo: 'nao',
  armadura: 'nao',
  outro: 'nao',
}

/** Implemento (fundamental) só entra no limite quando traz FOCO trabalhado
 *  (decisão do dono, 2026-12): o foco é o que o torna equipamento mágico. */
export const IMPLEMENTO_CONTA_SOMENTE_COM_FOCO = true

/** Textos dos motivos — fonte única (o call-site nunca inventa). */
export const MOTIVO = {
  vestido: 'vestido',
  imbuicaoAtiva: 'imbuição com efeitos ativáveis em uso',
  inativo: 'inativo (não vestido)',
  imbuicaoInativa: 'só o bônus numérico (efeitos ativáveis fora de uso)',
  qualidade: 'qualidade obra-prima (mundana)',
  consumivel: 'consumível (não é vestido)',
  imbuicaoPassiva: 'imbuição passiva (não ocupa vaga)',
  peca: 'peça de armadura/arma (não é equipamento mágico)',
  desconhecido: 'item sem nota na vault',
  semFoco: 'implemento sem foco (só conta com foco)',
} as const

/** Rótulos de UI — fonte única (passam pelo reskin do mundo no render). */
export const ROTULO = {
  indicador: 'Equipamentos mágicos',
  vestido: 'VESTIDO',
  inativo: 'INATIVO',
  efeitosEmUso: 'EFEITOS EM USO',
  soBonus: 'SÓ O BÔNUS',
  contam: 'CONTAM NO LIMITE',
  naoContam: 'NÃO CONTAM',
  limite: 'LIMITE',
  acima: 'Acima do limite — desative itens que não quer vestir.',
} as const

export type FonteItem = 'tesouro' | 'implemento' | 'arma' | 'armadura' | 'escudo'

export interface ItemLimite {
  /** Nome mostrado (rótulo do alias / combo implemento+foco / arma + imbuição). */
  nome: string
  /** Nota principal (pro hover). */
  alvo: string
  categoria: ItemCategoria
  fonte: FonteItem
  /** Índice na lista de origem (tesouro/implemento/arma); 0 em armadura/escudo. */
  indice: number
  ativo: boolean
  motivo: string
  /** Tem botão de ativo/inativo (a regra limita este item). */
  controle: boolean
}

export interface ResultadoLimite {
  limite: number
  /** De onde veio: "3 (nível 1–3) + PRE 2". */
  origem: { base: number; aPartirDoNivel: number; nivel: number; pre: number; atributo: string }
  contam: ItemLimite[]
  naoContam: ItemLimite[]
  /** Quanto está ACIMA do limite (0 se dentro). */
  excesso: number
}

export function baseDoNivel(nivel: number, regra?: RegraLimite): { base: number; aPartirDoNivel: number } {
  const n = Number.isFinite(nivel) ? nivel : 1
  const faixas: ReadonlyArray<{ aPartirDoNivel: number; base: number }> = regra?.faixas ?? LIMITE_EQUIPAMENTOS_MAGICOS.faixas
  const f = faixas.find((x) => n >= x.aPartirDoNivel)
  const ultima = faixas[faixas.length - 1]!
  const faixa = f ?? ultima
  return { base: faixa.base, aPartirDoNivel: faixa.aPartirDoNivel }
}

// ───────────────────────── estado inativo no FM ─────────────────────────

const CAMPO_TESOUROS_INATIVOS = 'Tesouros_Inativos'

function inventario(fm: Record<string, unknown>): Record<string, unknown> {
  const inv = fm['Inventario']
  return inv && typeof inv === 'object' ? (inv as Record<string, unknown>) : {}
}

function listaTesouros(fm: Record<string, unknown>): unknown[] {
  const t = inventario(fm)['Tesouros']
  return Array.isArray(t) ? t : []
}

/** Chave de cada tesouro: o alias; a repetição idêntica ganha " #N" (N ≥ 2) —
 *  dois Colares iguais continuam distinguíveis. */
export function chavesDeTesouros(lista: readonly unknown[]): string[] {
  const vistos = new Map<string, number>()
  return lista.map((raw) => {
    const alias = str(raw)
    const n = (vistos.get(alias) ?? 0) + 1
    vistos.set(alias, n)
    return n === 1 ? alias : `${alias} #${n}`
  })
}

/** Flag de inativo por índice de `Inventario.Tesouros`. */
export function flagsInativosTesouros(fm: Record<string, unknown>): boolean[] {
  const inativos = inventario(fm)[CAMPO_TESOUROS_INATIVOS]
  const set = new Set(Array.isArray(inativos) ? inativos.map(str) : [])
  return chavesDeTesouros(listaTesouros(fm)).map((k) => set.has(k))
}

/** Escritas ({path, value}) pra um NOVO conjunto de tesouros + flags por índice
 *  (usado por toggle, remover, trocar qualidade/escolha: o chamador manipula o
 *  array de flags junto com a lista e esta função regrava as chaves). */
export function escreverTesouros(
  novaLista: unknown[],
  flags: boolean[],
): Array<[string, unknown]> {
  const chaves = chavesDeTesouros(novaLista)
  return [
    ['Inventario.Tesouros', novaLista],
    [`Inventario.${CAMPO_TESOUROS_INATIVOS}`, chaves.filter((_, i) => flags[i])],
  ]
}

/** Liga/desliga o tesouro `indice` → escritas prontas. */
export function alternarTesouro(fm: Record<string, unknown>, indice: number): Array<[string, unknown]> {
  const flags = flagsInativosTesouros(fm)
  flags[indice] = !flags[indice]
  return escreverTesouros(listaTesouros(fm).slice(), flags)
}

/** Lista nova de tesouros por `edicao` mantendo os flags alinhados: `edicao`
 *  recebe (lista, flags) e devolve ambos já editados. */
export function editarTesouros(
  fm: Record<string, unknown>,
  edicao: (lista: unknown[], flags: boolean[]) => { lista: unknown[]; flags: boolean[] },
): Array<[string, unknown]> {
  const { lista, flags } = edicao(listaTesouros(fm).slice(), flagsInativosTesouros(fm))
  return escreverTesouros(lista, flags)
}

/** Linha-objeto (implemento/arma/armadura/escudo) com o estado trocado:
 *  `Inativo: true` só existe enquanto inativo. */
export function alternarInativoDaLinha(row: Record<string, unknown>): Record<string, unknown> {
  const { Inativo, ...resto } = row
  return Inativo === true ? resto : { ...resto, Inativo: true }
}

/** Os efeitos ATIVÁVEIS da imbuição de uma peça (arma/armadura/escudo) estão
 *  disponíveis? Distinção que os DADOS já dão: o bônus numérico mora na linha
 *  da peça (Bonus_Item/Defesa…), os ativáveis moram na NOTA da imbuição
 *  (`Efeitos_Interativos` e `usos`). Imbuição em "SÓ O BÔNUS" (`Inativo: true`)
 *  não alcança a nota pra esses fins (coleta de efeitos, usos, descanso, PDF);
 *  o resto (nome, bônus, hover/resumo) segue. Ponto único pros consumers. */
export function efeitosAtivaveisEmUso(row: unknown): boolean {
  return !(row && typeof row === 'object' && (row as Record<string, unknown>)['Inativo'] === true)
}

/** FM que o MOTOR DE REGRAS enxerga: sem os tesouros e implementos inativos.
 *  Idempotente (a lista de chaves some depois de aplicada). Gear (arma/
 *  armadura/escudo) NÃO é tocado: imbuição inativa só perde os efeitos
 *  ativáveis, o bônus numérico fica. */
export function aplicarInativos(fm: Record<string, unknown>): Record<string, unknown> {
  const inv = inventario(fm)
  const temChaves = Array.isArray(inv[CAMPO_TESOUROS_INATIVOS])
  const imps = inv['Implementos']
  const temImpInativo =
    Array.isArray(imps) && imps.some((r) => r && typeof r === 'object' && (r as Record<string, unknown>)['Inativo'] === true)
  if (!temChaves && !temImpInativo) return fm
  const flags = flagsInativosTesouros(fm)
  const novoInv: Record<string, unknown> = { ...inv }
  delete novoInv[CAMPO_TESOUROS_INATIVOS]
  novoInv['Tesouros'] = listaTesouros(fm).filter((_, i) => !flags[i])
  if (Array.isArray(imps)) {
    novoInv['Implementos'] = imps.filter(
      (r) => !(r && typeof r === 'object' && (r as Record<string, unknown>)['Inativo'] === true),
    )
  }
  return { ...fm, Inventario: novoInv }
}

// ───────────────────────── cálculo ─────────────────────────

export type DocDe = (raw: unknown) => VaultDoc | undefined

function rotuloDoAlias(raw: unknown): string {
  return linkLabel(str(raw)).replace(/\s*\((Adepto|Adepta|Experiente|Mestre)\)\s*$/, '').trim() || str(raw)
}

/** Imbuição PASSIVA: `usos` = "passivo" nos três tiers da nota (sem efeito a
 *  ativar/recarregar — só dano/bônus contínuo). Hoje: Aço Solar e Ferro Frio.
 *  Não ocupa vaga e não tem botão (decisão do dono, 2026-12). Critério vem do
 *  DADO, nunca de nome. */
export function imbuicaoPassiva(doc: VaultDoc | undefined): boolean {
  const usos = (doc?.frontmatter as Record<string, unknown> | undefined)?.['usos']
  if (!usos || typeof usos !== 'object') return false
  const vals = Object.values(usos as Record<string, unknown>)
  return vals.length > 0 && vals.every((v) => /^passivo$/i.test(str(v).trim()))
}

function motivoDe(
  politica: PoliticaLimite,
  categoria: ItemCategoria,
  ativo: boolean,
  temDoc: boolean,
): { conta: boolean; motivo: string } {
  if (!temDoc) return { conta: false, motivo: MOTIVO.desconhecido }
  if (politica === 'veste') return ativo ? { conta: true, motivo: MOTIVO.vestido } : { conta: false, motivo: MOTIVO.inativo }
  if (politica === 'ativavel')
    return ativo
      ? { conta: true, motivo: MOTIVO.imbuicaoAtiva }
      : { conta: false, motivo: MOTIVO.imbuicaoInativa }
  const porCat: Partial<Record<ItemCategoria, string>> = {
    qualidade: MOTIVO.qualidade,
    consumivel: MOTIVO.consumivel,
    arma: MOTIVO.peca,
    armadura: MOTIVO.peca,
    escudo: MOTIVO.peca,
  }
  return { conta: false, motivo: porCat[categoria] ?? MOTIVO.desconhecido }
}

/** Calcula o limite e o que conta. `fm` = FM SALVO (com os flags); `nivel`/`pre`
 *  vêm da ficha derivada (o PRE já com bônus de regra). */
export function calcularEquipamentosMagicos(input: {
  fm: Record<string, unknown>
  nivel: number
  pre: number
  docDe: DocDe
  /** Regra lida da nota; omitida, é lida de `docDe(NOTA_REGRA_LIMITE)`. */
  regra?: RegraLimite
}): ResultadoLimite {
  const { fm, nivel, pre, docDe } = input
  const regra = input.regra ?? lerRegraLimite(docDe(NOTA_REGRA_LIMITE))
  const { base, aPartirDoNivel } = baseDoNivel(nivel, regra)
  const contam: ItemLimite[] = []
  const naoContam: ItemLimite[] = []

  const empurra = (
    fonte: FonteItem,
    indice: number,
    nome: string,
    alvo: string,
    doc: VaultDoc | undefined,
    ativo: boolean,
    semRequisito?: string,
  ): void => {
    const categoria = doc ? itemCategoria(doc) : 'outro'
    const politica = POLITICA_POR_CATEGORIA[categoria]
    const passiva = categoria === 'imbuicao' && imbuicaoPassiva(doc)
    const base = passiva ? { conta: false, motivo: MOTIVO.imbuicaoPassiva } : motivoDe(politica, categoria, ativo, Boolean(doc))
    const barrado = semRequisito !== undefined && base.conta
    const conta = base.conta && !barrado
    const motivo = barrado ? semRequisito : base.motivo
    const controle = politica !== 'nao' && !barrado && !passiva
    ;(conta ? contam : naoContam).push({ nome, alvo, categoria, fonte, indice, ativo, motivo, controle })
  }

  // Tesouros (lista de aliases)
  const tesouros = listaTesouros(fm)
  const flags = flagsInativosTesouros(fm)
  tesouros.forEach((raw, i) => {
    empurra('tesouro', i, rotuloDoAlias(raw), wikiTarget(raw), docDe(raw), !flags[i])
  })

  // Implementos (linha = implemento + foco, um item só)
  const imps = inventario(fm)['Implementos']
  if (Array.isArray(imps)) {
    imps.forEach((r, i) => {
      if (!r || typeof r !== 'object') return
      const row = r as Record<string, unknown>
      const nome = linkLabel(str(row['Nome']))
      const foco = linkLabel(str(row['Propriedade']))
      if (!nome && !foco) return
      // foco de ficha antiga ainda sem implemento: conta pelo doc do foco
      const rotulo = !nome ? foco : foco ? `${nome} ${foco.replace(/^Foco\s+/i, '')}` : nome
      const ref = nome ? row['Nome'] : row['Propriedade']
      empurra(
        'implemento',
        i,
        rotulo,
        wikiTarget(ref),
        docDe(ref),
        row['Inativo'] !== true,
        IMPLEMENTO_CONTA_SOMENTE_COM_FOCO && !foco ? MOTIVO.semFoco : undefined,
      )
    })
  }

  // Imbuições em arma/armadura/escudo (só quando a Propriedade é imbuição)
  const gear: Array<{ fonte: FonteItem; indice: number; row: Record<string, unknown> }> = []
  const armas = fmPath(fm, 'Inventario', 'Armas', 'Lista')
  if (Array.isArray(armas))
    armas.forEach((a, i) => {
      if (a && typeof a === 'object') gear.push({ fonte: 'arma', indice: i, row: a as Record<string, unknown> })
    })
  for (const [fonte, chave] of [['armadura', 'Armadura'], ['escudo', 'Escudo']] as const) {
    const g = fmPath(fm, 'Inventario', chave)
    if (g && typeof g === 'object') gear.push({ fonte, indice: 0, row: g as Record<string, unknown> })
  }
  for (const g of gear) {
    const prop = g.row['Propriedade']
    if (!str(prop)) continue
    const doc = docDe(prop)
    if (!doc || itemCategoria(doc) !== 'imbuicao') continue
    const nomeBase = linkLabel(str(g.row['Nome']))
    const nomeProp = linkLabel(str(prop))
    empurra(g.fonte, g.indice, nomeBase ? `${nomeBase} — ${nomeProp}` : nomeProp, wikiTarget(prop), doc, g.row['Inativo'] !== true)
  }

  const limite = Math.max(0, base + Math.trunc(pre))
  return {
    limite,
    origem: { base, aPartirDoNivel, nivel, pre, atributo: regra?.atributo ?? 'PRE' },
    contam,
    naoContam,
    excesso: Math.max(0, contam.length - limite),
  }
}

/** Nível e PRE de um FM (derivado, de preferência). */
export function nivelEPre(fm: Record<string, unknown>, atributo = 'PRE'): { nivel: number; pre: number } {
  return {
    nivel: num(fm['Nível'] ?? fm['Nivel']) || 1,
    pre: num(fmPath(fm, 'Atributos', atributo)),
  }
}
