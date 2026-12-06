// Registro central da FICHA DO HERÓI — nada disto é inventado em call-site:
//   - Emojis/cores vêm do registro gerado do plugin (src/generated/tokens.ts).
//   - Paletas de medalha/rank e listas de chrome vêm VERBATIM do script do
//     design puxado (design/pulled/Companion App.dc.html, bloco DCLogic:
//     MEDAL/RS em profData/renderVals, INV.armadura.bases, COMBATE.combChips…).
//   - Regras numéricas (bônus de proficiência, classe de aventureiro por
//     nível) espelham o plugin pleitost-autosheet (fonte de verdade).
import { tokens } from '../../generated/tokens'
import { reskinName, reskinPericia } from '../../data/reskin'

export type RankLetter = 'N' | 'A' | 'E' | 'M'
export const RANK_ORDER: RankLetter[] = ['N', 'A', 'E', 'M']

/** Bônus de proficiência por rank — espelha o plugin (e o PB do design). */
export const PROF_BONUS: Record<RankLetter, number> = { N: 0, A: 2, E: 4, M: 6 }

/** Paleta das medalhas de proficiência — VERBATIM do MEDAL do design. */
export const MEDAL: Record<RankLetter, { bg: string; fg: string; bd: string; solid: string }> = {
  N: {
    bg: 'rgba(125,130,142,.16)',
    fg: 'var(--text)',
    bd: 'rgba(125,130,142,.42)',
    solid: 'var(--muted)',
  },
  A: { bg: '#8f5a2b', fg: '#f4f6f8', bd: '#b07a44', solid: '#a4692f' },
  E: { bg: '#646d78', fg: '#f4f6f8', bd: '#828d9a', solid: '#6c7885' },
  M: { bg: '#a07e1f', fg: '#f4f6f8', bd: '#c8a23e', solid: '#ac861f' },
}

/** Estados visuais dos botõezinhos N/A/E/M no modo edição — VERBATIM do RS do design. */
export type RankStateKey =
  | 'selN'
  | 'passN'
  | 'sel'
  | 'selSlot'
  | 'selRule'
  | 'ruleSlot'
  | 'off'
export const RANK_STATES: Record<RankStateKey, { bg: string; fg: string; bd: string }> = {
  selN: { bg: '#313338', fg: '#f2f2f4', bd: '#54565c' },
  passN: {
    bg: 'transparent',
    fg: 'color-mix(in srgb,var(--text) 48%,transparent)',
    bd: 'color-mix(in srgb,var(--muted) 50%,transparent)',
  },
  sel: { bg: '#e23b2f', fg: '#ffffff', bd: '#ff6a5f' },
  selSlot: { bg: 'rgba(226,59,47,.16)', fg: '#e8635a', bd: 'rgba(226,59,47,.55)' },
  selRule: { bg: '#c89a2e', fg: '#1f1804', bd: '#e6c155' },
  ruleSlot: { bg: 'rgba(200,154,46,.17)', fg: '#caa249', bd: 'rgba(200,154,46,.5)' },
  off: {
    bg: 'color-mix(in srgb,var(--muted) 8%,transparent)',
    fg: 'color-mix(in srgb,var(--muted) 78%,transparent)',
    bd: 'color-mix(in srgb,var(--muted) 30%,transparent)',
  },
}

/** Nome do rank de qualidade de item — como o FM salvo grava (Categoria:
 *  "[[Adepto]]"/"[[Experiente]]"/"[[Mestre]]" nas listas de Inventario;
 *  aliases de consumível "(Adepto) (xN)") — fonte: heróis reais da vault
 *  (ex.: Thoren.Inventario.Armas.Lista). Round-trip com tierLetter/
 *  parseItemAlias do hero-model. */
export const TIER_NOME: Record<'A' | 'E' | 'M', string> = {
  A: 'Adepto',
  E: 'Experiente',
  M: 'Mestre',
}

/** Botões A/E/M da qualidade de item — VERBATIM do MED de invData do design. */
export const ITEM_TIER_BTN: Record<'A' | 'E' | 'M', { bg: string; bd: string }> = {
  A: { bg: '#8f5a2b', bd: '#b07a44' },
  E: { bg: '#646d78', bd: '#828d9a' },
  M: { bg: '#a07e1f', bd: '#c8a23e' },
}

/** Cores dos pontos de atributo por posição (maior → menor) — VERBATIM de hab.atributos. */
export const ATTR_DOT_COLORS = ['#e0bd55', '#cfd3d8', '#b07a3a', '#5a5a5a']

/** Emojis de atributo (💪💨🧠🗣️) — registro do plugin. */
export const ATTR_EMOJI: Record<string, string> = tokens.emojis.atributo

/** Ícone do monitor de RECURSO DE COMBATE declarado nas notas
 *  (`recurso_combate::` — dados de comando do Comandante). Extensão do app:
 *  o plugin não tem esse monitor, então não há token gerado pra ele. */
export const RECURSO_COMBATE_ICONE = '🎲'

/** Emoji da Especialidade (🎖️ medalha, igual ao autosheet) e da Maestria (🏆
 *  troféu). Centralizado aqui (não hardcodar no call-site) — usado em
 *  Competências/Perícias e Combate/Perícias (#163). */
export const ESPECIALIDADE_EMOJI: string =
  (tokens.emojis.subcategoria as Record<string, string>).Especializacao!
export const MAESTRIA_EMOJI = '🏆'

/** Slug NFD-strip do plugin (util/display-names.ts) — chave dos registros. */
export function slugify(s: string): string {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '')
}

/** Nome de exibição de slug — espelho de SLUG_TO_DISPLAY do plugin. */
const SLUG_TO_DISPLAY: Record<string, string> = {
  Sobrevivencia: 'Sobrevivência',
  Enganacao: 'Enganação',
  Intimidacao: 'Intimidação',
  Oficio: 'Ofício',
  Atuacao: 'Atuação',
  Impeto: 'Ímpeto',
  // A defesa de AGI é "Evasão" na fonte de verdade (vault: Evasão.json); o
  // modelo interno ainda usa o slug legado "Reflexo" (emoji/condições). O NOME
  // exibido — e o que resolve a regra do compêndio — é Evasão.
  Reflexo: 'Evasão',
  Evasao: 'Evasão',
  Percepcao: 'Percepção',
  Intuicao: 'Intuição',
  Aereo: 'Aéreo',
  Aquatico: 'Aquático',
  ArcanaNegra: 'Arcana Negra',
  ArcanaBranca: 'Arcana Branca',
}
/** Nome CANÔNICO (da vault, sem o reskin do mundo) de um slug de perícia —
 *  pra dado gravado ("Ferramenta Obra-prima de Sobrevivência"). */
export function nomeCanonico(slug: string): string {
  return SLUG_TO_DISPLAY[slug] ?? slug
}

export function displayName(slug: string): string {
  // #519: perícias com display próprio do mundo (Arcana → "Trônicos") —
  // aplica DEPOIS da tabela slug→display; no-op sem contexto ativo.
  return reskinPericia(SLUG_TO_DISPLAY[slug] ?? slug)
}

/** Emoji de perícia (registro pericia do plugin, chave slugada). */
export function periciaEmoji(nome: string): string {
  const map = tokens.emojis.pericia as Record<string, string>
  return map[slugify(nome)] ?? ''
}

/** Emoji de defesa/sentido (registros defesa + categoria do plugin). */
export function defesaEmoji(nome: string): string {
  const map = tokens.emojis.defesa as Record<string, string>
  const cat = tokens.emojis.categoria as Record<string, string>
  const key = slugify(nome)
  return map[key] ?? cat[key] ?? ''
}

/** Emoji de grupo de arma via FM `grupo` do doc da arma (registro grupoArma). */
const GRUPO_ARMA_KEY: Record<string, keyof typeof tokens.emojis.grupoArma> = {
  'cac-marcial': 'CaCMarcial',
  'cac-simples': 'CaCSimples',
  'd-marcial': 'DistMarcial',
  'd-simples': 'DistSimples',
  natural: 'Natural',
  especial: 'Especial',
}
/** Grupos que o design-system do plugin ainda não conhece (a categoria
 *  Arcanônica nasceu na vault em 2026-09-10): o ícone mora aqui até o
 *  design-system ganhar a chave — registro, não literal no call site. */
const GRUPO_ARMA_EMOJI_APP: Record<string, string> = { 'd-arcanonico': '🔫' }

export function grupoArmaEmoji(grupo: unknown): string {
  if (typeof grupo !== 'string') return ''
  const g = grupo.toLowerCase()
  const key = GRUPO_ARMA_KEY[g]
  return key ? tokens.emojis.grupoArma[key] : (GRUPO_ARMA_EMOJI_APP[g] ?? '')
}

/** Ordem/rótulos dos grupos de arma no dropdown — VERBATIM do GRUPO_ORDER do
 *  plugin (render/groups/inventario/equipamentos-section.ts:74-81); o emoji
 *  do label vem do registro grupoArma via grupoArmaEmoji. */
export const GRUPO_ARMA_ORDER: { key: string; label: string }[] = [
  { key: 'cac-simples', label: 'Corpo-a-Corpo Simples' },
  { key: 'cac-marcial', label: 'Corpo-a-Corpo Marcial' },
  { key: 'd-simples', label: 'Distância Simples' },
  { key: 'd-marcial', label: 'Distância Marcial' },
  { key: 'd-arcanonico', label: 'Armas Arcanônicas' },
  { key: 'especial', label: 'Armas Especiais' },
  { key: 'natural', label: 'Armas Naturais' },
]

/** Rótulo do grupo de arma NO MUNDO ATIVO. Os rótulos de GRUPO_ARMA_ORDER são
 *  os da fantasia (verbatim do plugin); o nome do grupo que tem nota própria
 *  passa pelo reskin — na POA "Armas Arcanônicas" é "Armas de Fogo" (report
 *  2026-09-10: "em todos os lugares quando está em POA 1987"). */
export function rotuloGrupoArma(g: { label: string }): string {
  return reskinName(g.label)
}

/** Grupos de arma que NÃO são mercadoria — a loja da localização nunca os
 *  oferece. Naturais/especiais porque só vêm por regra (garra de bicho, arma
 *  de habilidade); `d-arcanonico` porque as Armas Arcanônicas/de Fogo estão
 *  SEM ACESSO por decisão do mundo (2026-09-10): existem como regra e podem
 *  estar na ficha de um monstro, mas não se compram em lugar nenhum — nem na
 *  fantasia nem na POA. */
export const GRUPOS_ARMA_SEM_LOJA: ReadonlySet<string> = new Set([
  'natural',
  'especial',
  'd-arcanonico',
])

/** A arma é mercadoria de loja? Grupo vendável + tem mão pra segurar (o
 *  "Ataque Desarmado", mãos 0, não vai pra vitrine). */
export function armaEhMercadoria(grupo: unknown, maos: unknown): boolean {
  const g = (typeof grupo === 'string' ? grupo : '').toLowerCase()
  return !GRUPOS_ARMA_SEM_LOJA.has(g) && maos !== 0
}

/** Ordena entradas de arma pela ordem canônica dos grupos (GRUPO_ARMA_ORDER:
 *  naturais/especiais SEMPRE por último, #298) e alfabético pt-BR dentro do
 *  grupo. Grupo desconhecido/vazio cai depois dos conhecidos (o picker precisa
 *  listar TODAS as armas, então não descarta como o dropdown agrupado). Puro e
 *  estável — genérico sobre qualquer entrada com `grupo`/`basename`. */
export function orderArmasByGrupo<
  T extends { grupo?: string | string[] | null; basename?: string | null },
>(entries: readonly T[]): T[] {
  const rank = new Map(GRUPO_ARMA_ORDER.map((g, i) => [g.key, i]))
  const rankOf = (e: T) =>
    rank.get((typeof e.grupo === 'string' ? e.grupo : '').toLowerCase()) ?? GRUPO_ARMA_ORDER.length
  return [...entries].sort(
    (a, b) => rankOf(a) - rankOf(b) || (a.basename ?? '').localeCompare(b.basename ?? '', 'pt-BR'),
  )
}

/** Emoji de imbuição/propriedade via inline `propriedades::` do doc do tesouro
 *  ("[[Traço Elemental do Vento|Vento]]" → registro propriedadeImbuicao.Vento). */
export function imbuicaoEmoji(propriedades: unknown): string {
  if (typeof propriedades !== 'string') return ''
  const map = tokens.emojis.propriedadeImbuicao as Record<string, string>
  const re = /\[\[[^\]|]+(?:\|([^\]]+))?\]\]|([^,\s][^,]*)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(propriedades)) !== null) {
    const label = (m[1] ?? m[2] ?? '').trim()
    if (label && map[label]) return map[label]
  }
  return ''
}

// Grupos de arma elegíveis a Ataque de Oportunidade — espelho de
// isArmaAdoEligible/GRUPOS_POR_TERMO do plugin (util/grupo-arma.ts):
// corpo-a-corpo (cac-* e natural) e especial; distância (d-*) fica fora.
export const ADO_GRUPOS = ['cac-simples', 'cac-marcial', 'natural', 'especial']

/** Emoji do tipo de dano da arma (inline `tipo::`) — espelho do tipoIcon
 *  do plugin (interativa/panel/internal-helpers.ts) sobre o registro
 *  tipoDano (🪡/💥/🔪). */
export function tipoDanoEmoji(tipo: unknown): string {
  if (typeof tipo !== 'string' || !tipo) return ''
  const t = tipo.toLowerCase()
  if (t.includes('perfu')) return tokens.emojis.tipoDano.Perfuracao
  if (t.includes('contu')) return tokens.emojis.tipoDano.Contusao
  if (t.includes('cort')) return tokens.emojis.tipoDano.Corte
  return ''
}

/** Emoji de custo de ação ("2A" → 2️⃣; L/R/etc do registro custo). */
export function custoEmoji(custo: unknown): string {
  if (typeof custo !== 'string' || !custo.trim()) return ''
  const map = tokens.emojis.custo as Record<string, string>
  return map[custo.trim()] ?? ''
}

/** Custo de técnica em slots — casos do design: 2️⃣/🆓/↩️, senão ▫️ (Empty). */
export function tecnicaCustoEmoji(custo: unknown): string {
  const c = typeof custo === 'string' ? custo.trim() : ''
  if (/^([2-9])A$/.test(c)) return tokens.emojiCostExtra.digits[c[0] as '2']
  if (c === 'L') return tokens.emojiCostExtra.Livre
  if (c === 'R') return tokens.emojiCostExtra.Reacao
  return tokens.emojiCostExtra.Empty
}

/** Emoji da magia: elemento (FM elemento) senão escola (FM escola) — registros do plugin. */
export function magiaEmoji(fm: Record<string, unknown>): string {
  const elemento = fm['elemento']
  if (typeof elemento === 'string') {
    const el = (tokens.emojis.elemento as Record<string, string>)[slugify(elemento)]
    if (el) return el
  }
  const escola = fm['escola'] ?? fm['Escola']
  if (typeof escola === 'string') {
    const es = (tokens.emojis.escola as Record<string, string>)[slugify(escola)]
    if (es) return es
  }
  return tokens.emojis.escola.Especial
}

/** Cor do diamante de NÍVEL por classe — VERBATIM do pfTierColor do design
 *  (renderVals recuperado: ≤3 '#cd7f32' · ≤6 '#94a3b8' · ≤9 '#d4af37' ·
 *  senão '#8fd3ff'); os emojis 🥉🥈🥇🏅 (pfTier) coincidem com
 *  tokens.emojis.tier. */
export const PF_TIER_COLORS: Record<'C' | 'B' | 'A' | 'S', string> = {
  C: '#cd7f32',
  B: '#94a3b8',
  A: '#d4af37',
  S: '#8fd3ff',
}

/** Cor de cada ELEMENTO na Roda das Essências — a paleta do diagrama do
 *  Ciclo Elemental da vault (hub Essências Elementais: fogo vermelho, terra
 *  amarela, água azul, vento verde; universal cinza). Chave = elemento da pasta
 *  "Essências Elementais de <Elemento>". */
export const ELEMENTO_COR: Record<string, string> = {
  Fogo: '#e53935',
  Terra: '#d9a400',
  Água: '#1e88e5',
  Vento: '#43a047',
  Universal: '#9e9e9e',
}

/** Símbolo alquímico de cada elemento no Círculo das Essências — o do
 *  diagrama de referência da vault: △ fogo, ▽ água, ▽ com barra terra,
 *  △ com barra vento; `tinta` = cor do traço sobre o disco (preto nos da
 *  Destruição, branco nos da Criação). */
export const ELEMENTO_SIMBOLO: Record<string, { ponta: 'cima' | 'baixo'; barra: boolean; tinta: string }> = {
  // tinta: Destruição (Fogo, Vento) em PRETO; Criação (Terra, Água) em BRANCO
  Fogo: { ponta: 'cima', barra: false, tinta: '#111' },
  Água: { ponta: 'baixo', barra: false, tinta: '#fff' },
  Terra: { ponta: 'baixo', barra: true, tinta: '#fff' },
  Vento: { ponta: 'cima', barra: true, tinta: '#111' },
}

/** Emoji do elemento (registro central tokens.emojis.elemento). */
export function elementoEmoji(elemento: string): string {
  const k = elemento === 'Água' ? 'Agua' : elemento
  return (tokens.emojis.elemento as Record<string, string>)[k] ?? ''
}

/** Classe de aventureiro por nível — espelha classeInfo do plugin (aventureiro-card.ts). */
export function classeAventureiro(nivel: number): {
  classe: string
  emoji: string
  color: string
} {
  const t = tokens.emojis.tier
  const c = tokens.colors.tier
  if (nivel <= 3) return { classe: 'C', emoji: t.Bronze, color: c.Bronze }
  if (nivel <= 6) return { classe: 'B', emoji: t.Silver, color: c.Silver }
  if (nivel <= 9) return { classe: 'A', emoji: t.Gold, color: c.Gold }
  return { classe: 'S', emoji: t.Platina, color: c.Platina }
}

/** Tier visual do MONSTRO (0-3) — espelha tierForMonstro + medalForTier do
 *  plugin (perfil-card.ts:73-88): ≥4 platina, 3 gold, 2 silver, senão bronze. */
export function classeMonstro(tier: number): { emoji: string; color: string } {
  const t = tokens.emojis.tier
  const c = tokens.colors.tier
  if (tier >= 4) return { emoji: t.Platina, color: c.Platina }
  if (tier === 3) return { emoji: t.Gold, color: c.Gold }
  if (tier === 2) return { emoji: t.Silver, color: c.Silver }
  return { emoji: t.Bronze, color: c.Bronze }
}

/** Rank de habilidade/técnica → rótulo dos grupos do design (Adepta/Experiente/Mestre). */
export function rankGroupLabel(raw: string): string {
  const key = slugify(raw).toLowerCase()
  if (key.startsWith('adept')) return 'Adepta'
  if (key.startsWith('experiente')) return 'Experiente'
  if (key.startsWith('mestre')) return 'Mestre'
  if (key.startsWith('basica')) return 'Básica'
  return raw
}
export const RANK_GROUP_ORDER = ['Básica', 'Adepta', 'Experiente', 'Mestre']

/** Slot letter → grupo de técnica (Slot.A → Adepta), como no mock do design. */
export const SLOT_GROUP: Record<string, string> = { B: 'Básica', A: 'Adepta', E: 'Experiente', M: 'Mestre' }

/** Títulos dos grupos de magia na aba COMBATE (BÁSICAS/ADEPTAS/TESOUROS do design). */
export const MAGIA_GRUPO_TITULO: Record<string, string> = {
  Básica: 'BÁSICAS',
  Adepta: 'ADEPTAS',
  Experiente: 'EXPERIENTES',
  Mestre: 'MESTRES',
  Tesouro: 'TESOUROS',
}

/** EM consumido por rank de magia — fonte: nota Conjuração Mágica ("Adepta custa
 *  2, Experiente 3, Mestre 5"; Básica é grátis). Tesouros não consomem EM (#149). */
export const RANK_EM_CUSTO: Record<string, number> = {
  Básica: 0,
  Adepta: 2,
  Experiente: 3,
  Mestre: 5,
  Tesouro: 0,
}

/** Chrome do design (strings verbatim do script do Companion App). */
export const COMB_CHIPS = [
  { id: 'vant', n: 'Vantagem de Combate', ic: '🗡️', cor: '#5aa563' },
  { id: 'acerto', n: 'Acerto Decisivo', ic: '🎯', cor: '#c98b3a' },
]
export const MANOBRAS = ['Derrubar', 'Agarrar', 'Desarmar']
// Bases de armadura/escudo NÃO ficam aqui: são derivadas dos docs reais das
// pastas Sistema/Equipamento/{Armaduras,Escudos} (equipment-bases.ts, issue #63).
export const COND_GRUPOS = [
  { id: 'Positiva', titulo: 'POSITIVAS', cor: '#5aa563' },
  { id: 'Negativa', titulo: 'NEGATIVAS', cor: '#c85a4a' },
]

/** Condições ACUMULÁVEIS por contagem (Lento/Acelerado X) — VERBATIM do
 *  catálogo hardcoded do plugin (data/condicoes-catalog.ts:77 e :86,
 *  `acumulavel: true`); a UI mostra `− N +`. Condições ESCALÁVEIS
 *  (Escalavel N nas Elementos_de_Regra) ganham o mesmo stepper via
 *  `scaleMax > 1` do catálogo runtime — a fonte que o próprio plugin
 *  documenta como ideal (data/condicoes-catalog.ts:17). */
export const COND_ACUMULAVEIS: ReadonlySet<string> = new Set(['Lento', 'Acelerado'])

/** Categoria SEMÂNTICA de cada condição — VERBATIM do catálogo hardcoded do
 *  plugin (data/condicoes-catalog.ts): agrupa as Negativas/Positivas por
 *  efeito (Ataque/Defesa/Sentidos/Mobilidade/Conjuração/Ações/Consciência).
 *  Usado na ficha de papel (agrupamento pedido 2026-08-16). */
export const COND_CATEGORIAS_ORDEM = [
  // Ações e Defesa primeiro (decisão do usuário 2026-08-16: os subgrupos das
  // POSITIVAS são Ações/Defesa e ficam lado a lado com os das negativas).
  'Ações',
  'Defesa',
  'Ataque',
  'Sentidos',
  'Mobilidade',
  'Conjuração',
  'Consciência',
] as const
export const COND_CATEGORIA_POR_ID: Record<string, (typeof COND_CATEGORIAS_ORDEM)[number]> = {
  Abalado: 'Ataque',
  Enfraquecido: 'Ataque',
  Fadigado: 'Ataque',
  Nervoso: 'Ataque',
  Desajeitado: 'Defesa',
  Desprevenido: 'Defesa',
  Cego: 'Sentidos',
  Ensurdecido: 'Sentidos',
  Escondido: 'Sentidos',
  Agarrado: 'Mobilidade',
  'Caído': 'Mobilidade',
  Imobilizado: 'Mobilidade',
  Preso: 'Mobilidade',
  Pasmo: 'Conjuração',
  Atordoado: 'Ações',
  Lento: 'Ações',
  Inconsciente: 'Consciência',
  Morrendo: 'Consciência',
  'Vantagem de Combate': 'Ataque',
  // Invisível: o catálogo do plugin diz Sentidos; na FICHA DE PAPEL o usuário
  // decidiu Defesa (2026-08-16) — par com o subgrupo Defesa das negativas.
  'Invisível': 'Defesa',
  Acelerado: 'Ações',
}

/** Equipamentos com proficiência (aba COMPETÊNCIAS) — nomes do design, emojis
 *  do registro. `srcPath` = chave do ruleSourcesByPath pro tooltip de Fonte
 *  dos toggles N/P — VERBATIM dos equipRows do plugin
 *  (render/groups/prof-equipamentos-card.ts:77-82). */
export const EQUIP_TYPES: { nm: string; ic: string; path: string[]; srcPath: string }[] = [
  { nm: 'Armas Simples', ic: tokens.emojis.equipProf.ArmasSimples, path: ['Armas', 'Proficiencia', 'Simples'], srcPath: 'ataques.proficiencia.armasSimples' },
  { nm: 'Armas Marciais', ic: tokens.emojis.equipProf.ArmasMarciais, path: ['Armas', 'Proficiencia', 'Marciais'], srcPath: 'ataques.proficiencia.armasMarciais' },
  { nm: 'Escudos', ic: tokens.emojis.equipProf.Escudo, path: ['Escudo', 'Proficiencia'], srcPath: 'inventario.escudo.proficiencia' },
  { nm: 'Sem Armadura', ic: tokens.emojis.equipProf.Armadura, path: ['Armadura', 'Proficiencia', 'Sem'], srcPath: 'inventario.armadura.proficiencias.Sem' },
  { nm: 'Armadura Leve', ic: tokens.emojis.equipProf.Armadura, path: ['Armadura', 'Proficiencia', 'Leve'], srcPath: 'inventario.armadura.proficiencias.Leve' },
  { nm: 'Armadura Pesada', ic: tokens.emojis.equipProf.Armadura, path: ['Armadura', 'Proficiencia', 'Pesada'], srcPath: 'inventario.armadura.proficiencias.Pesada' },
]

/** Chave de fonte da proficiência das armas ESPECÍFICAS (coluna direita do
 *  card Equipamentos) — espelho de prof-equipamentos-card.ts:101. */
export const EQUIP_ARMA_ESPECIFICA_SRC_PATH = 'ataques.proficiencia.armasEspecificas'

export { tokens }
