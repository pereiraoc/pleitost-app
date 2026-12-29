import { describe, expect, it } from 'vitest'
import { parseRegalias } from '../src/recursos/regalias'
import { RECURSOS_VAZIO, abrirMes, recursosDoFm, type RecursosDoHeroi } from '../src/recursos/hero-recursos'
import { acabar, desfazerDoMes, desgastar, escolhaDoMes, escolherDoMes, mesaDoNivel, ofertaDoMes, type Estoque } from '../src/recursos/peca-do-mes'
import type { RecursosCfg } from '../src/recursos/types'

const corpo = `
#### Pirata ([[Mago]]) — a bancada
- **nv 1:** a peça em teste. *Item do mês:* [[Ferramenta Obra-prima]], prótese de perícia, [[Arma Obra-prima]] ou módulo, na arma que tu já tem. *Consumível do mês:* [[Poção da Coragem]] ou [[Poção de Cura]]. *Dinheiro do mês:* Cz$ 1.000 (2.000 no nv 4, 5.000 no nv 7). *Preço:* sem perguntar.
- **nv 4:** o módulo. *Preço:* a arma.
`
const regalia = parseRegalias(corpo).get('Mago')!
const mesa = mesaDoNivel(regalia, 5)!
const estoque: Estoque = {
  pericia: ['Capa', 'Anel'],
  armas: [
    { id: 'Adaga', obraPrima: true, modulos: ['Fogo', 'Gelo'] },
    { id: 'Punho', obraPrima: false, modulos: [] },
  ],
  resolve: (n) => n,
}

describe('peça do mês', () => {
  it('lê as três opções sem deixar nada delas no texto nem no preço', () => {
    expect(mesa.item).toEqual([{ nota: 'Ferramenta Obra-prima' }, { grupo: 'pericia' }, { nota: 'Arma Obra-prima' }, { grupo: 'modulo' }])
    expect(mesa.consumivel).toEqual([{ nota: 'Poção da Coragem' }, { nota: 'Poção de Cura' }])
    expect(regalia.degraus[0]!.texto).toBe('a peça em teste.')
    expect(regalia.degraus[0]!.preco).toBe('sem perguntar.')
    expect(regalia.degraus[1]!.doMes).toBeUndefined()
  })

  it('o dinheiro sobe com o nível, e o degrau de cima não apaga a mesa do de baixo', () => {
    expect([1, 3, 4, 7, 9].map((n) => ofertaDoMes(mesaDoNivel(regalia, n)!, estoque, n, 'h', 1).dinheiro)).toEqual([1000, 1000, 2000, 5000, 5000])
    expect(mesaDoNivel(null, 5)).toBeNull()
  })

  it('o mesmo mês sorteia sempre o mesmo, e os meses variam', () => {
    const rola = (mes: number) => ofertaDoMes(mesa, estoque, 1, 'h', mes)
    expect(rola(3)).toEqual(rola(3))
    expect(new Set(Array.from({ length: 40 }, (_, m) => JSON.stringify(rola(m).item))).size).toBeGreaterThan(4)
  })

  it('arma só sai das do herói, e só com o que cabe nela', () => {
    const itens = Array.from({ length: 300 }, (_, m) => ofertaDoMes(mesa, estoque, 1, 'h', m).item!)
    const deArma = itens.filter((i) => i.length === 2)
    expect(deArma.length).toBeGreaterThan(90)
    expect(new Set(deArma.map((i) => i[0]))).toEqual(new Set(['Adaga']))
    const semArma = Array.from({ length: 100 }, (_, m) => ofertaDoMes(mesa, { ...estoque, armas: [] }, 1, 'h', m).item!)
    expect(semArma.every((i) => i.length === 1)).toBe(true)
  })

  it('fica com UMA; o dinheiro entra no saldo e desfazer devolve', () => {
    const r: RecursosDoHeroi = { ...RECURSOS_VAZIO, mes: 2 }
    const pego = escolherDoMes(r, { tipo: 'dinheiro', notas: [], valor: 2000 }, 10, 1000)!
    expect(pego.ouro).toBe(12)
    expect(escolherDoMes(pego.recursos, { tipo: 'item', notas: ['Capa'] }, 12, 1000)).toBeNull()
    const volta = desfazerDoMes(pego.recursos, 12, 1000)!
    expect(volta.ouro).toBe(10)
    expect(escolhaDoMes(volta.recursos)).toBeNull()
    expect(desfazerDoMes(pego.recursos, 1, 1000)).toBeNull()
  })

  it('só o 1 estraga; a escolha sobrevive à gravação e vence quando o mês vira', () => {
    const r = escolherDoMes({ ...RECURSOS_VAZIO, mes: 2 }, { tipo: 'item', notas: ['Capa'] }, 0, 1000)!.recursos
    for (const d of [2, 3, 4, 5, 6]) expect(escolhaDoMes(desgastar(r, d).recursos)!.acabou).toBeUndefined()
    const quebrada = desgastar(r, 1).recursos
    expect(quebrada).toEqual(acabar(r).recursos)
    expect(desfazerDoMes(quebrada, 0, 1000)).toBeNull()
    const lida = recursosDoFm({ Recursos_do_Mundo: JSON.parse(JSON.stringify(quebrada)) })
    expect(escolhaDoMes(lida)).toEqual({ mes: 2, tipo: 'item', notas: ['Capa'], acabou: true })
    const cfg = { abas: [], tipos: {}, niveis: [] } as unknown as RecursosCfg
    expect(escolhaDoMes(abrirMes(lida, new Map(), cfg, 0, 1000, 'h')!.recursos)).toBeNull()
  })
})
