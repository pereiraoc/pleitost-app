// CARTAS DE OBJETIVO do personagem: nome, ícone, objetivo público e privado.
// Moram na ficha, em `Biografia.Objetivos`, ao lado das anotações de campanha
// (`Biografia.Anotacoes`): sem coluna nem tabela nova. O texto privado nunca
// vai pra mesa — `extractFmBlob` tira a lista antes de publicar a ficha.
import { getAtPath } from './hero-store'

export interface Objetivo {
  id: string
  nome: string
  icone: string
  publico: string
  privado: string
  /** ISO da criação/edição: a versão mais nova vence entre aparelhos. */
  addedAt: string
}

export const OBJETIVOS_PATH = 'Biografia.Objetivos'
/** id → ISO da remoção: sem ela, outro aparelho traria a carta de volta. */
export const OBJETIVOS_REMOVIDOS_PATH = 'Biografia.ObjetivosRemovidos'

export const ICONES_OBJETIVO = [
  '🎯', '💰', '🤝', '❤️', '🕵️', '🎶', '🧾', '💊', '🔮', '👊', '🛡️', '🎲', '📢',
  '🗝️', '⚔️', '🩸', '👑', '📜', '🔥', '🌙', '🐍', '🎭', '⚙️', '🏆',
]

/** Ícone sugerido pelo nome da carta. Quem escreve a aventura (`**Ícone:**`)
 *  ou a carta à mão escolhe outro. */
const SUGESTOES: [RegExp, string][] = [
  [/dupla|protetor|guarda/i, '🛡️'],
  [/apost|jogad|cassino/i, '🎲'],
  [/polític|purista|protest/i, '📢'],
  [/brig|lut|solda/i, '👊'],
  [/profeta|vident|orácul/i, '🔮'],
  [/lênico|viciad|droga|alquim/i, '💊'],
  [/endivid|dívida|cobrad/i, '🧾'],
  [/torced|canto|músic|bardo/i, '🎶'],
  [/aproveit|ladr|roub|espi/i, '🕵️'],
  [/românt|amor|paix/i, '❤️'],
  [/negoci|comerc|acord/i, '🤝'],
  [/malandr|dinheir|ouro|ganân/i, '💰'],
  [/vingan|sangue/i, '🩸'],
  [/segredo|chave|mistér/i, '🗝️'],
]

export function iconeSugerido(nome: string): string {
  return SUGESTOES.find(([re]) => re.test(nome))?.[1] ?? '🎯'
}

export function objetivosDe(fm: Record<string, unknown>): Objetivo[] {
  const raw = getAtPath(fm, OBJETIVOS_PATH)
  if (!Array.isArray(raw)) return []
  return raw
    .filter((o): o is Record<string, unknown> => !!o && typeof o === 'object' && typeof (o as { id?: unknown }).id === 'string')
    .map((o) => {
      const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '')
      return { id: s('id'), nome: s('nome'), icone: s('icone') || iconeSugerido(s('nome')), publico: s('publico'), privado: s('privado'), addedAt: s('addedAt') }
    })
}

type Edicao = [string, unknown][]

/** Põe ou troca uma carta (mesmo id). */
export function comObjetivo(fm: Record<string, unknown>, o: Omit<Objetivo, 'addedAt'>, agora = new Date()): Edicao {
  const lista = objetivosDe(fm)
  const nova: Objetivo = { ...o, addedAt: agora.toISOString() }
  return [[OBJETIVOS_PATH, lista.some((x) => x.id === o.id) ? lista.map((x) => (x.id === o.id ? nova : x)) : [...lista, nova]]]
}

export function semObjetivo(fm: Record<string, unknown>, id: string, agora = new Date()): Edicao {
  const cur = getAtPath(fm, OBJETIVOS_REMOVIDOS_PATH)
  const rem = cur && typeof cur === 'object' && !Array.isArray(cur) ? (cur as Record<string, string>) : {}
  return [
    [OBJETIVOS_PATH, objetivosDe(fm).filter((x) => x.id !== id)],
    [OBJETIVOS_REMOVIDOS_PATH, { ...rem, [id]: agora.toISOString() }],
  ]
}
