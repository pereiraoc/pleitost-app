// @vitest-environment jsdom
// Registro leve da sessão (p6-170): campos fixos, sem texto livre, gravação em
// lote a cada 10 s, teto de 2 MB, queda no meio e modo privado.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  INTERVALO_GRAVACAO_MS,
  TETO_BYTES,
  __reiniciarRegistroParaTestes,
  configurarRegistro,
  definirContexto,
  descartarEnviadas,
  gravarAgora,
  lerRegistro,
  lotesParaApagar,
  registrar,
  registroLigado,
  registroPersistente,
  type Armazem,
  type Linha,
} from '../src/data/registro-sessao'

/** Armazém em memória que aplica a MESMA regra de teto do IndexedDB. */
function armazemFalso(): Armazem & { lotes: Array<{ linhas: Linha[]; bytes: number }>; falhar: boolean } {
  const a = {
    lotes: [] as Array<{ linhas: Linha[]; bytes: number }>,
    falhar: false,
    async anexar(lote: Linha[], teto: number) {
      if (a.falhar) throw new Error('cota cheia')
      a.lotes.push({ linhas: lote, bytes: JSON.stringify(lote).length * 2 })
      const apagar = new Set(lotesParaApagar(a.lotes.map((l, i) => ({ chave: i, bytes: l.bytes })), teto))
      a.lotes = a.lotes.filter((_, i) => !apagar.has(i))
    },
    async lerTudo() {
      return a.lotes.flatMap((l) => l.linhas)
    },
    async descartarAte(ate: number) {
      a.lotes = a.lotes
        .map((l) => ({ linhas: l.linhas.filter((x) => x.t > ate), bytes: l.bytes }))
        .filter((l) => l.linhas.length)
    },
  }
  return a
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-22T20:00:00Z'))
  window.localStorage?.clear?.()
})
afterEach(() => {
  vi.useRealTimers()
  __reiniciarRegistroParaTestes(null)
})

describe('registro leve da sessão', () => {
  it('guarda só campos fixos e nunca texto livre', async () => {
    const a = armazemFalso()
    __reiniciarRegistroParaTestes(a)
    definirContexto({ quem: 'u-1', sessao: 's-1' })
    // quem chama só passa um código; qualquer coisa fora do alfabeto de código vira "_"
    registrar('mapa: arrastou "Meu Herói Secreto"!')
    registrar('sync.refetch', { atrasoMs: 123.7 })
    registrar('sync.refetch.falha', { erro: new Error('JWT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY.abcdefgh falhou'), atrasoMs: 5 })
    await gravarAgora()
    const linhas = await lerRegistro()
    expect(linhas).toHaveLength(3)
    for (const l of linhas) {
      expect(Object.keys(l).every((k) => ['t', 'a', 'q', 's', 'v', 'e', 'd', 'i'].includes(k))).toBe(true)
      expect(l.q).toBe('u-1')
      expect(l.s).toBe('s-1')
      expect(typeof l.v).toBe('string')
    }
    expect(linhas[0]!.a).toBe('mapa:_arrastou__Meu_Her_i_Secreto__')
    expect(linhas[0]!.a).not.toContain(' ')
    expect(linhas[1]!.d).toBe(124)
    expect(linhas[2]!.e).toContain('[REDACTED]')
    expect(linhas[2]!.e).not.toContain('eyJ')
  })

  it('grava em lote a cada 10 s, não a cada linha', async () => {
    const a = armazemFalso()
    const anexar = vi.spyOn(a, 'anexar')
    __reiniciarRegistroParaTestes(a)
    for (let i = 0; i < 50; i++) registrar('x.y')
    await vi.advanceTimersByTimeAsync(INTERVALO_GRAVACAO_MS - 1)
    expect(anexar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2)
    expect(anexar).toHaveBeenCalledTimes(1)
    expect(anexar.mock.calls[0]![0]).toHaveLength(50)
  })

  it('fechar no meio perde no máximo 10 s', async () => {
    const a = armazemFalso()
    __reiniciarRegistroParaTestes(a)
    const t0 = Date.now()
    // um evento por segundo durante 25 s; o app "morre" aos 25 s (sem pagehide)
    for (let s = 0; s < 25; s++) {
      registrar(`ev.${s}`)
      await vi.advanceTimersByTimeAsync(1000)
    }
    const guardado = await a.lerTudo()
    const maisNovo = Math.max(...guardado.map((l) => l.t))
    expect(Date.now() - maisNovo).toBeLessThanOrEqual(INTERVALO_GRAVACAO_MS + 1000)
    expect(guardado.length).toBeGreaterThanOrEqual(15)
    expect(guardado[0]!.t).toBe(t0)
  })

  it('o teto de 2 MB tira o mais antigo e guarda o mais novo', async () => {
    const lotes = Array.from({ length: 10 }, (_, i) => ({ chave: i, bytes: 400_000 }))
    const apagar = lotesParaApagar(lotes, TETO_BYTES)
    expect(apagar).toEqual([4, 3, 2, 1, 0].slice(0)) // cabem 5 lotes (2.000.000 <= 2.097.152)
    expect(lotesParaApagar([{ chave: 'só', bytes: 9_000_000 }], TETO_BYTES)).toEqual([])
    expect(lotesParaApagar([{ chave: 'a', bytes: 9_000_000 }, { chave: 'b', bytes: 10 }], TETO_BYTES)).toEqual(['a'])
  })

  it('enche o armazém de verdade e fica sempre no teto', async () => {
    const a = armazemFalso()
    __reiniciarRegistroParaTestes(a)
    for (let lote = 0; lote < 40; lote++) {
      for (let i = 0; i < 2000; i++) registrar('mapa.gesto')
      await gravarAgora()
      vi.setSystemTime(Date.now() + 1000)
    }
    const total = a.lotes.reduce((s, l) => s + l.bytes, 0)
    expect(total).toBeLessThanOrEqual(TETO_BYTES + a.lotes.at(-1)!.bytes)
    expect(a.lotes.length).toBeGreaterThan(0)
  })

  it('armazém que falha (cota cheia): segue em memória e não perde a leitura', async () => {
    const a = armazemFalso()
    a.falhar = true
    __reiniciarRegistroParaTestes(a)
    registrar('a.b')
    await gravarAgora()
    expect(await lerRegistro()).toHaveLength(1)
    expect(registroPersistente()).toBe(false)
  })

  it('modo privado (sem IndexedDB): só memória, sem erro', async () => {
    __reiniciarRegistroParaTestes(null)
    // jsdom não tem indexedDB → cai no anel de memória
    registrar('a.b')
    registrar('c.d')
    await gravarAgora()
    expect((await lerRegistro()).map((l) => l.a)).toEqual(['a.b', 'c.d'])
    expect(registroPersistente()).toBe(false)
  })

  it('desligável pelo servidor e pelo aparelho', async () => {
    const a = armazemFalso()
    __reiniciarRegistroParaTestes(a)
    registrar('um')
    configurarRegistro({ ligado: false })
    expect(registroLigado()).toBe(false)
    registrar('dois')
    await gravarAgora()
    expect(await lerRegistro()).toHaveLength(0)
    configurarRegistro({ ligado: true })
    window.localStorage?.setItem?.('pleitost.registro', '0')
    if (window.localStorage?.getItem?.('pleitost.registro') === '0') expect(registroLigado()).toBe(false)
  })

  it('descartar o que foi enviado tira só o antigo', async () => {
    const a = armazemFalso()
    __reiniciarRegistroParaTestes(a)
    registrar('velho')
    await gravarAgora()
    vi.setSystemTime(Date.now() + 5000)
    const corte = Date.now() - 1
    registrar('novo')
    await descartarEnviadas(corte)
    expect((await lerRegistro()).map((l) => l.a)).toEqual(['novo'])
  })
})

describe('aviso para quem joga', () => {
  it('diz o que é guardado, por quanto tempo e quem lê', async () => {
    const { AVISO_REGISTRO } = await import('../src/data/registro-sessao')
    for (const palavra of ['ação', 'hora', 'versão', 'nunca o que você digita', '90 dias', 'só o mestre']) {
      expect(AVISO_REGISTRO).toContain(palavra)
    }
    expect(AVISO_REGISTRO.length).toBeLessThan(200)
  })
})
