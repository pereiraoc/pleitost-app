// ÁGUA NO MAPA: a nota declara, o mapa pinta só o que foi declarado.
import { describe, expect, it } from 'vitest'
import { areasDeAgua, CORES_DA_AGUA, pintarAgua } from '../src/map/agua'
import type { IndiceBairros } from '../src/map/bairros-cor'

const FM = {
  Alagamento: [
    { Área: 'Centro', Bairro: '[[Centro Histórico]]', Nível: 'Submerso' },
    { Área: 'Delta', Nível: 'Pântano radioativo', Contorno: ['10 6', '10 10', '6 10', '6 6', '/', '3 4', '3 6', '1 6', '1 4'] },
    { Área: 'Zona', Bairro: '[[Zona Deserta|Zona]]', Nível: 'Alagável' },
    { Área: 'sem lugar', Nível: 'Submerso' },
  ],
}
// 10×10: as 3 primeiras colunas são o Centro, a última linha é a Zona
const indice = new Int16Array(100).fill(9)
for (let y = 0; y < 10; y++) for (let x = 0; x < 3; x++) indice[y * 10 + x] = 0
for (let x = 0; x < 10; x++) indice[90 + x] = 1
const idx = { largura: 10, altura: 10, indice, areas: [{ nome: 'Centro Histórico' }, { nome: 'Zona Deserta' }], semArea: [] } as unknown as IndiceBairros

describe('áreas alagadas', () => {
  it('lê bairro ou contorno e o nível; área sem lugar não entra', () => {
    expect(areasDeAgua(FM).map((a) => [a.nome, a.nivel, a.bairro, a.contornos.length])).toEqual([
      ['Centro', 'submerso', 'Centro Histórico', 0],
      ['Delta', 'pantano', null, 2],
      ['Zona', 'alagavel', 'Zona Deserta', 0],
    ])
    expect(areasDeAgua({})).toEqual([])
  })

  it('pinta a mancha do bairro e o contorno; o resto fica limpo', () => {
    const px = pintarAgua(areasDeAgua(FM), idx, 10, 10)
    const em = (x: number, y: number) => [...px.slice((y * 10 + x) * 4, (y * 10 + x) * 4 + 4)]
    const cor = (n: keyof typeof CORES_DA_AGUA) => Object.values(CORES_DA_AGUA[n]).map((c) => [...c])
    expect(cor('submerso')).toContainEqual(em(1, 4))
    expect(cor('pantano')).toContainEqual(em(8, 1))
    expect(cor('pantano')).toContainEqual(em(5, 8))
    expect(cor('alagavel')).toContainEqual(em(5, 9))
    expect(em(5, 5)).toEqual([0, 0, 0, 0])
  })
})
