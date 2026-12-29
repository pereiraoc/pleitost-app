// ÁGUA NO MAPA: a nota declara as formas; o ponto cai no nível de cima.
import { describe, expect, it } from 'vitest'
import { areasDeAgua, nivelNoPonto, suavizar } from '../src/map/agua'

const FM = {
  Alagamento: [
    { Área: 'Guaíba', Nível: 'Guaíba e arroios', Cor_de: '[[Lago Guaíba]]' },
    { Área: 'Centro', Nível: 'Submerso', Contorno: ['0 0', '0 40', '40 40', '40 0', '/', '60 60', '60 80', '80 80', '80 60'] },
    { Área: 'Alto da rua', Nível: 'Seco', Contorno: ['15 15', '15 25', '25 25', '25 15'] },
    { Área: 'Várzea', Nível: 'Alagável', Contorno: ['0 0', '0 100', '50 100', '50 0'] },
    { Área: 'Arroio', Nível: 'Guaíba e arroios', Curso: ['30 100', '30 50', '20 20'], Largura: 4 },
    { Área: 'Delta', Nível: 'Pântano radioativo', Contorno: ['90 0', '90 10', '99 10', '99 0'] },
    { Área: 'sem forma', Nível: 'Submerso' },
  ],
}
const areas = areasDeAgua(FM)
const em = (lat: number, long: number) => nivelNoPonto(areas, { lat, long })

describe('áreas de água', () => {
  it('lê contorno, curso e cor; área sem forma não entra', () => {
    expect(areas.map((a) => [a.nivel, a.contornos.length, a.curso.length, a.corDe])).toEqual([
      ['rio', 0, 0, 'Lago Guaíba'],
      ['submerso', 2, 0, null],
      ['seco', 1, 0, null],
      ['alagavel', 1, 0, null],
      ['rio', 0, 3, null],
      ['pantano', 1, 0, null],
    ])
    expect(areasDeAgua({})).toEqual([])
  })

  it('o submerso vence a várzea, a ilha seca fica fora e o arroio passa por cima', () => {
    expect([em(5, 30), em(70, 70), em(20, 17), em(10, 80), em(30, 80), em(95, 5), em(70, 20)]).toEqual([
      'submerso', 'submerso', 'seco', 'alagavel', 'rio', 'pantano', 'seco',
    ])
  })

  it('arredonda os cantos e mantém as pontas do curso', () => {
    const l = suavizar([{ lat: 0, long: 0 }, { lat: 0, long: 10 }, { lat: 10, long: 10 }], false)
    expect(l[0]).toEqual({ lat: 0, long: 0 })
    expect(l.at(-1)).toEqual({ lat: 10, long: 10 })
    expect(l.some((p) => p.lat === 0 && p.long === 10)).toBe(false)
  })
})
