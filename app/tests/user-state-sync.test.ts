// @vitest-environment jsdom
// DADOS ENTRE DISPOSITIVOS (#239) — req do usuário: "abri minha conta em
// outro dispositivo e não ta aparecendo as minhas coisas (tem que mostrar
// tudo que eu fiz entre dispositivos, tipo meus herois, anotações, etc)".
// O espelho do remote-persist (#84) ganha o canal POR CONTA (user_state no
// Supabase, RLS por usuário): login hidrata as chaves AUSENTES do local e
// cada flush espelha o patch pra linha da conta.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  connectUserStateSync,
  contaAntesDoApp,
  installPersistMirror,
  resyncUserState,
  __putUserPatchForTests,
  __resetPersistForTests,
  __setRecarregarForTests,
  __setUserStateOpsForTests,
} from '../src/data/remote-persist'

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  }
}

beforeAll(() => {
  if (!window.localStorage) {
    Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
  }
  // o espelho do /app-state (dev) não interessa aqui
  globalThis.fetch = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as typeof fetch
})

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
  __resetPersistForTests()
})
afterEach(() => {
  vi.useRealTimers()
  __resetPersistForTests()
  __setUserStateOpsForTests(null)
})

function fakeServer(inicial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...inicial }
  const puts: Array<Record<string, string | null>> = []
  __setUserStateOpsForTests({
    async get() {
      return { ...data }
    },
    async put(_u, patch) {
      puts.push(patch)
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete data[k]
        else data[k] = v
      }
    },
  })
  return { data, puts }
}

describe('espelho por conta (#239)', () => {
  it('dispositivo novo: login hidrata heróis/anotações da conta no localStorage', async () => {
    const heroi = JSON.stringify({ 'local:Heroi:abc': { id: 'local:Heroi:abc', basename: 'Dante' } })
    fakeServer({
      'pleitost.localEntities': heroi,
      'pleitost.settings.mestre': 'true',
      'nao-sincronizada': 'x',
    })
    const added: string[] = []
    await connectUserStateSync('u-1', (a) => added.push(...a))
    expect(window.localStorage.getItem('pleitost.localEntities')).toBe(heroi)
    expect(window.localStorage.getItem('pleitost.settings.mestre')).toBe('true')
    // chave fora do namespace do app NÃO entra
    expect(window.localStorage.getItem('nao-sincronizada')).toBeNull()
    expect(added).toContain('pleitost.localEntities')
  })

  it('local existente NUNCA é sobrescrito pela conta (preenche só o que falta)', async () => {
    window.localStorage.setItem('pleitost.settings.mestre', 'false')
    fakeServer({ 'pleitost.settings.mestre': 'true', 'pleitost.hexMap.X': '{"cells":[]}' })
    await connectUserStateSync('u-1', () => {})
    expect(window.localStorage.getItem('pleitost.settings.mestre')).toBe('false')
    expect(window.localStorage.getItem('pleitost.hexMap.X')).toBe('{"cells":[]}')
  })

  it('tema/cor de destaque NÃO sincroniza por conta (preferência por dispositivo)', async () => {
    // bug: um valor ANTIGO do servidor revertia a cor de destaque local ao reabrir.
    const srv = fakeServer({ 'pleitost.theme': '{"theme":"ferro-frio","accent":"ferro-frio"}' })
    await connectUserStateSync('u-1', () => {})
    // o tema do servidor NÃO é hidratado no localStorage (segue o default local)
    expect(window.localStorage.getItem('pleitost.theme')).toBeNull()
    installPersistMirror()
    await vi.runAllTimersAsync() // bootstrap
    // escolher a cor de destaque local NÃO espelha pra conta (não pode voltar)
    window.localStorage.setItem('pleitost.theme', '{"theme":"aco-solar","accent":"aco-solar"}')
    await vi.runAllTimersAsync()
    expect(window.localStorage.getItem('pleitost.theme')).toContain('aco-solar') // fica local
    expect(srv.data['pleitost.theme']).toBe('{"theme":"ferro-frio","accent":"ferro-frio"}') // servidor intacto
  })

  it('gravações locais espelham pra conta (flush debounced) e remoção apaga', async () => {
    const srv = fakeServer()
    await connectUserStateSync('u-1', () => {})
    installPersistMirror()
    await vi.runAllTimersAsync() // bootstrap
    window.localStorage.setItem('pleitost.groupState.g1', '{"hexes":[]}')
    await vi.runAllTimersAsync()
    expect(srv.data['pleitost.groupState.g1']).toBe('{"hexes":[]}')
    window.localStorage.removeItem('pleitost.groupState.g1')
    await vi.runAllTimersAsync()
    expect(srv.data['pleitost.groupState.g1']).toBeUndefined()
  })

  it('deslogado: nada vai pra conta', async () => {
    const srv = fakeServer()
    await connectUserStateSync(null, () => {})
    installPersistMirror()
    window.localStorage.setItem('pleitost.settings.mestre', 'true')
    await vi.runAllTimersAsync()
    expect(srv.puts).toHaveLength(0)
  })

  it('#291: bootstrap não clobbera o servidor com dado local VELHO; mas sincroniza chave nova', async () => {
    // servidor já tem X com valor NOVO (gravado por outro dispositivo)
    const srv = fakeServer({ 'pleitost.heroEdits.X': 'NOVO_de_A' })
    // ESTE dispositivo tem X VELHO local + uma chave que o servidor NÃO tem
    window.localStorage.setItem('pleitost.heroEdits.X', 'VELHO_de_B')
    window.localStorage.setItem('pleitost.novaChave', 'novo_local')
    await connectUserStateSync('u-1', () => {})
    await vi.runAllTimersAsync()
    // X mantém o NOVO (o bootstrap NÃO empurrou o velho) — sem perda de dados
    expect(srv.data['pleitost.heroEdits.X']).toBe('NOVO_de_A')
    // a chave AUSENTE no servidor foi sincronizada
    expect(srv.data['pleitost.novaChave']).toBe('novo_local')
  })

  it('#448 pull ao voltar o foco: mudança de outro device chega sem reboot', async () => {
    // durante a sessão só a mesa era realtime; o user_state só puxava no
    // boot/login. resyncUserState (disparado pelo visibilitychange→visible)
    // re-hidrata a conta quando o app volta ao primeiro plano.
    const srv = fakeServer()
    await connectUserStateSync('u-1', () => {})
    installPersistMirror()
    await vi.runAllTimersAsync() // bootstrap
    // outro device grava um herói novo na conta enquanto o app está aberto
    srv.data['pleitost.localEntities'] = JSON.stringify({
      'local:Heroi:novo': {
        id: 'local:Heroi:novo',
        kind: 'Heroi',
        basename: 'Novo',
        frontmatter: {},
        updatedAt: '2026-08-09T00:00:00.000Z',
      },
    })
    const added: string[] = []
    await resyncUserState((a) => added.push(...a))
    expect(window.localStorage.getItem('pleitost.localEntities')).toContain('local:Heroi:novo')
    expect(added).toContain('pleitost.localEntities')
  })

  it('retrato (pleitost.entityImage.*): conta MAIS NOVA vence o local (2026-08-21)', async () => {
    const KEY = 'pleitost.entityImage.local:Heroi:x'
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ dataUrl: 'data:velha', updatedAt: '2026-08-01T00:00:00.000Z' }),
    )
    const novo = JSON.stringify({ dataUrl: 'data:nova', updatedAt: '2026-08-21T00:00:00.000Z' })
    fakeServer({ [KEY]: novo })
    await connectUserStateSync('u1')
    // newer-wins por carimbo: a foto trocada em outro device chega aqui
    expect(window.localStorage.getItem(KEY)).toBe(novo)
  })

  // report 2026-09-10: "edito um personagem numa ficha, vou pro outro
  // dispositivo e ele está diferente (bestiário…)". A edição de ficha vive em
  // pleitost.heroEdits.<id> — escalar, então a hidratação era fill-only: o
  // device que JÁ tinha a chave nunca adotava a versão mais nova da conta.
  // O blob carrega updatedAt (hero-store.persist) → newer-wins como o retrato.
  it('edição de ficha (pleitost.heroEdits.*): conta MAIS NOVA vence o local', async () => {
    const KEY = 'pleitost.heroEdits.Sistema/Criaturas/Bestiário/Goblin Batedor'
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ fm: { Nivel: 1 }, updatedAt: '2026-09-01T00:00:00.000Z' }),
    )
    const novo = JSON.stringify({ fm: { Nivel: 4 }, updatedAt: '2026-09-10T00:00:00.000Z' })
    fakeServer({ [KEY]: novo })
    const added: string[] = []
    await connectUserStateSync('u1', (a) => added.push(...a))
    expect(window.localStorage.getItem(KEY)).toBe(novo)
    // e avisa quem hidratou (produção: reload pros stores relerem)
    expect(added).toContain(KEY)
  })

  it('edição de ficha: o LOCAL mais novo sobe e não é sobrescrito pela conta velha', async () => {
    const KEY = 'pleitost.heroEdits.local:Heroi:z'
    const local = JSON.stringify({ fm: { Nivel: 5 }, updatedAt: '2026-09-10T12:00:00.000Z' })
    window.localStorage.setItem(KEY, local)
    const srv = fakeServer({
      [KEY]: JSON.stringify({ fm: { Nivel: 2 }, updatedAt: '2026-09-02T00:00:00.000Z' }),
    })
    await connectUserStateSync('u1', () => {})
    expect(window.localStorage.getItem(KEY)).toBe(local)
    expect(srv.data[KEY]).toBe(local)
  })

  it('resyncUserState deslogado é no-op (não puxa nada)', async () => {
    const srv = fakeServer({ 'pleitost.settings.mestre': 'true' })
    // sem connectUserStateSync antes → sbUserId nulo
    const added: string[] = []
    await resyncUserState((a) => added.push(...a))
    expect(window.localStorage.getItem('pleitost.settings.mestre')).toBeNull()
    expect(added).toEqual([])
    expect(srv.puts).toHaveLength(0)
  })

  it('#291: putUserPatch serializa os read-merge-write (nunca 2 puts ao mesmo tempo)', async () => {
    vi.useRealTimers() // o put finge latência com setTimeout real
    let active = 0
    let maxActive = 0
    __setUserStateOpsForTests({
      async get() {
        return null
      },
      async put() {
        active++
        maxActive = Math.max(maxActive, active)
        await new Promise((r) => setTimeout(r, 10))
        active--
      },
    })
    await connectUserStateSync('u-1', () => {}) // seta sbUserId (bootstrap put já resolveu)
    // dois flushes concorrentes: sem serialização, os dois read-merge-write se
    // sobreporiam (maxActive = 2) e um clobberaria o outro.
    await Promise.all([__putUserPatchForTests({ a: '1' }), __putUserPatchForTests({ b: '2' })])
    expect(maxActive).toBe(1)
  })
})

describe('abrir o app: uma carga só', () => {
  const NOVA = { 'pleitost.settings.mestre': 'true' }
  function lenta(ms: number) {
    const puts: unknown[] = []
    __setUserStateOpsForTests({
      get: () => new Promise((ok) => setTimeout(() => ok({ ...NOVA }), ms)),
      put: (_u, patch) => new Promise((ok) => setTimeout(() => (puts.push(patch), ok()), 60_000)),
    })
    const recargas = vi.fn()
    __setRecarregarForTests(recargas)
    return { recargas, puts }
  }

  it('o que chega antes de abrir já está no aparelho e não recarrega, mesmo com a subida lenta', async () => {
    const { recargas } = lenta(800)
    window.localStorage.setItem('pleitost.groupState.meu', '{}')
    let aberto = false
    void contaAntesDoApp('u-1').then(() => (aberto = true))
    await vi.advanceTimersByTimeAsync(700)
    expect(aberto).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(aberto).toBe(true)
    expect(window.localStorage.getItem('pleitost.settings.mestre')).toBe('true')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(recargas).not.toHaveBeenCalled()
  })

  it('rede ruim: abre em 3 s com o que tem e recarrega uma vez quando a conta chega', async () => {
    const { recargas } = lenta(5000)
    let aberto = false
    void contaAntesDoApp('u-1').then(() => (aberto = true))
    await vi.advanceTimersByTimeAsync(3100)
    expect(aberto).toBe(true)
    expect(recargas).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(recargas).toHaveBeenCalledTimes(1)
  })

  it('servidor fora: abre na hora', async () => {
    __setUserStateOpsForTests({ get: () => Promise.reject(new Error('fora')), put: async () => {} })
    let aberto = false
    void contaAntesDoApp('u-1').then(() => (aberto = true))
    await vi.advanceTimersByTimeAsync(1)
    expect(aberto).toBe(true)
  })
})
