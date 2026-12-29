// CARTAS DE OBJETIVO da aventura: todo callout das notas do mestre com um par
// `**Público:**` + `**Secreto:**` (ou `**Privado:**`). Carta simples = título
// do callout; dupla = um callout com vários `**Nome**` em linha própria, cada
// um com o seu par. `**Ícone:**` é opcional.
import { iconeSugerido } from '../data/objetivos'
import { calloutBody, extractCallouts } from './callouts'
import { slugify } from './slug'

export interface CartaObjetivo {
  /** `<docId>#<slug>`: a mesma carta em qualquer aparelho. */
  id: string
  nome: string
  icone: string
  publico: string
  privado: string
  /** Título do callout que a carta divide com outra; null = carta simples. */
  dupla: string | null
}

const CAMPO_RE = /^\*\*(Público|Secreto|Privado|Ícone):\*\*\s*(.*)$/i
const NOME_RE = /^\*\*([^*:]+)\*\*$/

/** `[[#X|rótulo]]` → rótulo: quem recebe a carta não tem a nota aberta. */
function semLinks(s: string): string {
  return s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, alvo: string, rotulo?: string) => rotulo ?? alvo.replace(/^#/, ''))
}

export function cartasDeObjetivo(md: string | null, docId: string): CartaObjetivo[] {
  const out: CartaObjetivo[] = []
  for (const bloco of extractCallouts((md ?? '').split('\n'))) {
    const cartas: { nome: string; publico: string; privado: string; icone: string }[] = []
    let atual = { nome: bloco.titulo, publico: '', privado: '', icone: '' }
    let campo: 'publico' | 'privado' | null = null
    const fechar = () => {
      if (atual.nome && atual.publico && atual.privado) cartas.push(atual)
    }
    for (const linha of calloutBody(bloco).split('\n').map((l) => l.trim())) {
      const nome = NOME_RE.exec(linha)
      const c = CAMPO_RE.exec(linha)
      if (nome) {
        fechar()
        atual = { nome: nome[1]!.trim(), publico: '', privado: '', icone: '' }
        campo = null
      } else if (c) {
        const k = c[1]!.toLowerCase()
        if (k === 'ícone') {
          atual.icone = c[2]!.trim()
          campo = null
        } else {
          campo = k === 'público' ? 'publico' : 'privado'
          atual[campo] = c[2]!.trim()
        }
      } else if (!linha) campo = null
      else if (campo) atual[campo] += ` ${linha}`
    }
    fechar()
    for (const c of cartas) {
      out.push({
        id: `${docId}#${slugify(c.nome)}`,
        nome: c.nome,
        icone: c.icone || iconeSugerido(c.nome),
        publico: semLinks(c.publico),
        privado: semLinks(c.privado),
        dupla: cartas.length > 1 ? bloco.titulo : null,
      })
    }
  }
  return out
}
