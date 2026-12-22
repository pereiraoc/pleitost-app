// @vitest-environment jsdom
// Envio do registro ao NAS (p6-171): lotes, marcador por mesa, falha sem perda,
// rede que volta, desligado pelo servidor, e o trecho no relato de problema.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __reiniciarRegistroParaTestes,
  definirContexto,
  gravarAgora,
  lerRegistro,
  registrar,
  registroLigado,
  type Armazem,
  type Linha,
} from '../src/data/registro-sessao'
import { LOTE_MAX, aplicarConfigDoServidor, enviarRegistro, type ClienteRegistro } from '../src/data/registro-envio'
import { __setBugSenderForTests, enviarBugReport, type BugReport } from '../src/data/bug-report'

function armazem(): Armazem {
  let lotes: Linha[][] = []
  return {
    async anexar(l) {
      lotes.push(l)
    },
    async lerTudo() {
      return lotes.flat()
    },
    async descartarAte(ate) {
      lotes = lotes.map((l) => l.filter((x) => x.t > ate)).filter((l) => l.length)
    },
  }
}
function storage(): Storage {
  const d = new Map<string, string>()
  return {
    get length() { return d.size },
    clear: () => d.clear(),
    getItem: (k) => d.get(k) ?? null,
    key: (i) => [...d.keys()][i] ?? null,
    removeItem: (k) => void d.delete(k),
    setItem: (k, v) => void d.set(k, String(v)),
  }
}
type Chamada = { nome: string; args: Record<string, unknown> }
function servidor(opts: { falhar?: () => boolean; config?: unknown } = {}) {
  const chamadas: Chamada[] = []
  const sb: ClienteRegistro = {
    async rpc(nome, args) {
      chamadas.push({ nome, args })
      if (nome === 'registro_config_ler') return { data: opts.config ?? { ligado: true }, error: null }
      if (opts.falhar?.()) return { data: null, error: { message: 'Failed to fetch' } }
      return { data: (args.p_linhas as unknown[]).length, error: null }
    },
  }
  return { sb, chamadas }
}

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { value: storage(), configurable: true })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-22T21:00:00Z'))
  __reiniciarRegistroParaTestes(armazem())
})
afterEach(() => {
  vi.useRealTimers()
  __reiniciarRegistroParaTestes(null)
})

describe('envio do registro', () => {
  it('manda por mesa, em lotes de 500, sem texto livre, e tira do aparelho o que subiu', async () => {
    definirContexto({ quem: 'u1', sessao: 'mesa-A' })
    for (let i = 0; i < 1200; i++) registrar('mapa.gesto', { atrasoMs: i })
    definirContexto({ sessao: 'mesa-B' })
    registrar('sessao.abrir')
    await gravarAgora()
    const { sb, chamadas } = servidor()
    const r = await enviarRegistro(sb)
    expect(r).toEqual({ enviadas: 1201, mesas: 2, falhou: false })
    const envios = chamadas.filter((c) => c.nome === 'session_registro_enviar')
    expect(envios.map((c) => (c.args.p_linhas as unknown[]).length)).toEqual([LOTE_MAX, LOTE_MAX, 200, 1])
    const linha = (envios[0]!.args.p_linhas as Array<Record<string, unknown>>)[0]!
    expect(Object.keys(linha).sort()).toEqual(['a', 'd', 'e', 't', 'v'])
    // o que subiu sai do aparelho (o que ficar é só o que já foi marcado como enviado)
    const sobra = await lerRegistro()
    const de2 = await enviarRegistro(sb)
    expect(de2.enviadas).toBe(0)
    expect(sobra.length).toBeLessThanOrEqual(1201)
  })

  it('falha no meio: nada se perde, e o envio seguinte não repete o que já subiu', async () => {
    definirContexto({ quem: 'u1', sessao: 'mesa-A' })
    for (let i = 0; i < 700; i++) registrar('x.y')
    await gravarAgora()
    let n = 0
    const ruim = servidor({ falhar: () => ++n === 2 }) // o segundo lote cai
    const r1 = await enviarRegistro(ruim.sb)
    expect(r1.falhou).toBe(true)
    expect(r1.enviadas).toBe(500)
    expect(await lerRegistro()).toHaveLength(700) // nada foi tirado do aparelho
    const bom = servidor()
    const r2 = await enviarRegistro(bom.sb) // a rede voltou
    expect(r2).toMatchObject({ enviadas: 200, falhou: false })
    expect((await enviarRegistro(bom.sb)).enviadas).toBe(0) // nada repetido
  })

  it('linha sem mesa não vai para o servidor', async () => {
    definirContexto({ quem: 'u1', sessao: null })
    registrar('fora.da.mesa')
    await gravarAgora()
    const { sb, chamadas } = servidor()
    expect((await enviarRegistro(sb)).enviadas).toBe(0)
    expect(chamadas).toHaveLength(0)
  })

  it('o servidor desliga: para de registrar e de enviar', async () => {
    const { sb } = servidor({ config: { ligado: false } })
    await aplicarConfigDoServidor(sb)
    expect(registroLigado()).toBe(false)
    definirContexto({ sessao: 'm' })
    registrar('a.b')
    await gravarAgora()
    expect((await enviarRegistro(sb)).enviadas).toBe(0)
  })

  it('o relato de problema leva o trecho dos últimos minutos, sem o resto', async () => {
    definirContexto({ quem: 'u1', sessao: 'm' })
    registrar('muito.velho')
    vi.setSystemTime(Date.now() + 20 * 60_000)
    registrar('recente.1')
    registrar('recente.2', { atrasoMs: 90 })
    await gravarAgora()
    let enviado: BugReport | null = null
    __setBugSenderForTests(async (r) => {
      enviado = r
    })
    await enviarBugReport('o mapa travou na hora do combate', 'bug')
    __setBugSenderForTests(null)
    expect(enviado!.contexto.registro?.map((l) => l.a)).toEqual(['recente.1', 'recente.2'])
  })
})
