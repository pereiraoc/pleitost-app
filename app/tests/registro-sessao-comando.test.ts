// Comando do registro por hora (p6-171): janela, consulta só de leitura e linha do tempo com seis juntos.
import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem tipos
import { janela, lerHora, linhaDoTempo, montarConsulta, trechoDaHora } from '../../scripts/registro-sessao-lib.mjs'

describe('registro por hora', () => {
  it('lê HH:MM no fuso de São Paulo e a janela fica centrada', () => {
    const t = lerHora('21:15', '2026-12-20')
    expect(new Date(t).toISOString()).toBe('2026-12-21T00:15:00.000Z')
    const j = janela(t, 10)
    expect(j.ate - j.de).toBe(10 * 60_000)
    expect(t - j.de).toBe(5 * 60_000)
    expect(() => lerHora('25x')).toThrow()
    expect(() => janela(t, 0)).toThrow()
  })
  it('a consulta só tem uuid, código ou texto escapado (sem injeção)', () => {
    const q = montarConsulta({ sessao: 'ABC123', de: 1_000_000, ate: 2_000_000, pessoa: "o'brien%" })
    expect(q).toContain("upper(code) = 'ABC123'")
    expect(q).toContain("o''brien\\%")
    expect(q).toMatch(/^select /)
    expect(() => montarConsulta({ sessao: "x'; drop table sessions;--", de: 0, ate: 1 })).toThrow()
    expect(montarConsulta({ sessao: '00000000-0000-4000-8000-00000000c0b1', de: 0, ate: 1, pessoa: '00000000-0000-4000-8000-00000000c0a2' })).toContain("r.user_id = '00000000-0000-4000-8000-00000000c0a2'")
  })
  it('a linha do tempo junta os seis em ordem de hora, com erro e atraso', () => {
    const base = Date.parse('2026-12-21T00:15:00.000Z')
    const nomes = ['Mestre', 'Ana', 'Beto', 'Caio', 'Duda', 'Edu']
    const linhas = nomes.flatMap((nome, i) => [
      { id: i * 2, t: base + i * 1000 + 50, nome, acao: 'sync.refetch', atraso_ms: 100 + i },
      { id: i * 2 + 1, t: base + i * 1000 + 700, nome, acao: i === 3 ? 'sync.refetch.falha' : 'publish.write', erro: i === 3 ? 'TypeError: Failed to fetch' : null },
    ])
    const txt = linhaDoTempo(linhas.reverse())
    const ls = txt.split('\n')
    expect(ls[0]).toContain('21:15:00.050')
    expect(ls[0]).toContain('Mestre')
    expect(ls.findIndex((l) => l.includes('Caio') && l.includes('ERRO: TypeError: Failed to fetch'))).toBeGreaterThan(0)
    expect(ls.at(-1)).toBe('12 linhas, 6 pessoa(s): Mestre, Ana, Beto, Caio, Duda, Edu')
    const ordem = ls.slice(0, 12).map((l) => l.slice(0, 12))
    expect([...ordem].sort()).toEqual(ordem)
  })
  it('o relato leva o trecho da hora', () => {
    const base = Date.parse('2026-12-21T00:15:00.000Z')
    const linhas = [-20, -4, 0, 4, 20].map((m) => ({ t: base + m * 60_000, acao: 'a' }))
    expect(trechoDaHora(linhas, base, 10)).toHaveLength(3)
  })
})
