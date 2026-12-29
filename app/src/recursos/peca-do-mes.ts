// PEÇA DO MÊS: a regalia que, a cada mês, põe três opções na mesa (um item, um
// consumível e um dinheiro fixo) e deixa o jogador ficar com UMA. O que pode
// sair vem do degrau da regalia; aqui se sorteia e se guarda a escolha.
// O sorteio é derivado de herói × mês, então abrir a aba de novo mostra o mesmo.
import { rngDe } from './ofertas'
import type { RecursosDoHeroi, Resultado } from './hero-recursos'
import type { RegaliaDeClasse } from './regalias'

/** Uma possibilidade da lista: a nota pelo nome, ou um grupo inteiro de notas. */
export type AlvoDoMes = { nota: string } | { grupo: 'pericia' | 'modulo' }

export interface MesaDoMes {
  item: AlvoDoMes[]
  consumivel: AlvoDoMes[]
  /** Valor na moeda do mundo a partir de cada nível, do menor pro maior. */
  dinheiro: { nivel: number; valor: number }[]
}

export type TipoDaPeca = 'item' | 'consumivel' | 'dinheiro'

export interface EscolhaDoMes {
  mes: number
  tipo: TipoDaPeca
  /** Notas que formam a peça (a arma e o módulo são duas); vazio no dinheiro. */
  notas: string[]
  /** Moeda do mundo; só no dinheiro. */
  valor?: number
  /** Quebrou, ou já foi gasto. */
  acabou?: boolean
}

/** O que existe pra sortear: ids das notas, e as armas DO HERÓI com o que cabe em cada. */
export interface Estoque {
  pericia: string[]
  armas: { id: string; obraPrima: boolean; modulos: string[] }[]
  /** Nome de nota → id; null quando o mundo não tem a nota. */
  resolve: (nome: string) => string | null
}

export const ARMA_OBRA_PRIMA_NOTA = 'Arma Obra-prima'

/** `1.000 (2.000 no nv 4, 5.000 no nv 7)` */
export function lerDinheiro(s: string): MesaDoMes['dinheiro'] {
  const numero = (t: string) => Number(t.replace(/\./g, '')) || 0
  const base = /\d[\d.]*/.exec(s)
  if (!base) return []
  const degraus = [...s.matchAll(/(\d[\d.]*)\s+(?:n[oa]|a partir do)\s+nv\s*(\d+)/g)].map((m) => ({ nivel: Number(m[2]), valor: numero(m[1]!) }))
  return [{ nivel: 1, valor: numero(base[0]) }, ...degraus].sort((a, b) => a.nivel - b.nivel)
}

/** `[[Ferramenta Obra-prima]], prótese de perícia, [[Arma Obra-prima]] ou módulo` */
export function lerAlvos(s: string): AlvoDoMes[] {
  const out: AlvoDoMes[] = []
  for (const parte of s.split(/\s*[,;]\s*|\s+ou\s+/)) {
    const link = /\[\[([^\]|#]+)/.exec(parte)
    if (link) out.push({ nota: link[1]!.trim() })
    else if (/de per[íi]cia/i.test(parte)) out.push({ grupo: 'pericia' })
    else if (/m[óo]dulo|imbui[çc][ãa]o/i.test(parte)) out.push({ grupo: 'modulo' })
  }
  return out
}

/** A mesa que vale no nível: a do degrau mais alto já alcançado que declara uma. */
export function mesaDoNivel(regalia: RegaliaDeClasse | null, nivel: number): MesaDoMes | null {
  return regalia?.degraus.filter((d) => d.doMes && d.nivel <= nivel).at(-1)?.doMes ?? null
}

function umDe<T>(lista: T[], rng: () => number): T {
  return lista[Math.floor(rng() * lista.length)]!
}

/** Todas as peças que um alvo pode virar com o que o herói tem. */
function pecasDe(alvo: AlvoDoMes, estoque: Estoque): string[][][] {
  if ('grupo' in alvo) {
    if (alvo.grupo === 'pericia') return estoque.pericia.map((id) => [[id]])
    // agrupado por arma: a que aceita mais módulos não sai mais vezes por isso
    return estoque.armas.filter((a) => a.modulos.length).map((a) => a.modulos.map((m) => [a.id, m]))
  }
  const id = estoque.resolve(alvo.nota)
  if (!id) return []
  if (alvo.nota === ARMA_OBRA_PRIMA_NOTA) return estoque.armas.filter((a) => a.obraPrima).map((a) => [[a.id, id]])
  return [[[id]]]
}

/** Sorteia primeiro o TIPO de peça, com a mesma chance pra cada, e depois qual. */
function sortear(alvos: AlvoDoMes[], estoque: Estoque, seed: string): string[] | null {
  const possiveis = alvos.map((a) => pecasDe(a, estoque)).filter((p) => p.length)
  if (!possiveis.length) return null
  const rng = rngDe(seed)
  return umDe(umDe(umDe(possiveis, rng), rng), rng)
}

export interface OfertaDoMes {
  item: string[] | null
  consumivel: string[] | null
  dinheiro: number
}

export function ofertaDoMes(mesa: MesaDoMes, estoque: Estoque, nivel: number, heroi: string, mes: number): OfertaDoMes {
  return {
    item: sortear(mesa.item, estoque, `${heroi}|${mes}|item`),
    consumivel: sortear(mesa.consumivel, estoque, `${heroi}|${mes}|consumivel`),
    dinheiro: mesa.dinheiro.filter((d) => d.nivel <= nivel).at(-1)?.valor ?? 0,
  }
}

/** A escolha DESTE mês; a de um mês que passou não conta. */
export function escolhaDoMes(r: RecursosDoHeroi): EscolhaDoMes | null {
  return r.doMes?.mes === r.mes ? r.doMes : null
}

/** Fica com uma das três. O dinheiro entra no saldo na hora. */
export function escolherDoMes(r: RecursosDoHeroi, e: Omit<EscolhaDoMes, 'mes' | 'acabou'>, ouro: number, fator: number): Resultado | null {
  if (escolhaDoMes(r)) return null
  const recursos = { ...r, doMes: { ...e, mes: r.mes } }
  return e.tipo === 'dinheiro' ? { recursos, ouro: ouro + Math.floor((e.valor ?? 0) / fator) } : { recursos }
}

/** Desfaz um toque errado: volta às três, e o dinheiro sai do saldo. */
export function desfazerDoMes(r: RecursosDoHeroi, ouro: number, fator: number): Resultado | null {
  const e = escolhaDoMes(r)
  if (!e || e.acabou) return null
  const { doMes: _, ...recursos } = r
  if (e.tipo !== 'dinheiro') return { recursos }
  const volta = Math.floor((e.valor ?? 0) / fator)
  return ouro < volta ? null : { recursos, ouro: ouro - volta }
}

/** O d6 do desgaste: no 1, a peça acabou. */
export function desgastar(r: RecursosDoHeroi, dado: number): Resultado {
  return dado === 1 ? acabar(r) : { recursos: r }
}

export function acabar(r: RecursosDoHeroi): Resultado {
  const e = escolhaDoMes(r)
  return { recursos: e ? { ...r, doMes: { ...e, acabou: true } } : r }
}

/** Lê a escolha salva; qualquer coisa fora do formato vira ausência. */
export function lerEscolhaSalva(v: unknown): EscolhaDoMes | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (o.tipo !== 'item' && o.tipo !== 'consumivel' && o.tipo !== 'dinheiro') return null
  const e: EscolhaDoMes = {
    mes: Number(o.mes) || 0,
    tipo: o.tipo,
    notas: Array.isArray(o.notas) ? o.notas.filter((n): n is string => typeof n === 'string') : [],
  }
  if (Number(o.valor) > 0) e.valor = Number(o.valor)
  if (o.acabou === true) e.acabou = true
  return e
}
