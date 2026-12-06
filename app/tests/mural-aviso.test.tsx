// @vitest-environment jsdom
// MURAL — botão em toda imagem + aviso pros jogadores (2026-12).
//  - BotaoMural com origem `src` (retrato/figura decifrada): sobe o blob
//    comprimido, dedupe por chave, ausente pra jogador; Lightbox com `mural`.
//  - AvisoMural: só jogador, só o que chega DEPOIS de conectado, VER abre
//    SESSÃO › MURAL, mesma fonte de "visto" do selo do botão SESSÃO.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { setLiveSession, getLiveSession, type LiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { __resetSettingsForTests } from '../src/settings'
import { __resetMuralVistosForTests } from '../src/data/mural-vistos'
import { __resetPainelSessaoForTests, pedirAbaMural, useAbaPedida, usePainelVisivel } from '../src/data/painel-sessao'
import { BotaoMural } from '../src/components/sessao/BotaoMural'
import { Lightbox } from '../src/components/Lightbox'
import { AvisoMural } from '../src/components/layout/AvisoMural'
import type { MuralItem } from '../src/data/session-repo/contract'

vi.mock('../src/data/assets', () => ({
  useAssetIndex: () => ({}),
  resolveAsset: (_i: unknown, alvo: string) => (alvo.startsWith('pub-') ? { basename: alvo, copiedTo: `assets/${alvo}` } : null),
  assetUrl: (e: { copiedTo: string }) => `/vault-data/${e.copiedTo}`,
  thumbUrl: (e: { copiedTo: string }) => `/vault-data/${e.copiedTo}?thumb`,
}))
vi.mock('../src/data/arquivos-cifrados', () => ({
  useArquivoCifrado: () => ({ conhecido: false, url: null, pedir: () => {} }),
}))
vi.mock('../src/data/comprimir-imagem', () => ({
  comprimirImagemBlob: async () => new Blob(['jpg'], { type: 'image/jpeg' }),
}))

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

beforeAll(() => {
  if (!window.localStorage) Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
})
beforeEach(() => {
  window.localStorage.clear()
  __resetSettingsForTests()
  __resetMuralVistosForTests()
  __resetPainelSessaoForTests()
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
  __setUserForTests(null)
})

const HIST: MuralItem[] = [{ id: 'h1', target: 'pub-velho.png', legenda: 'Velho', em: '2026-10-04T10:00:00Z' }]

async function mesa(userId: string, mural: MuralItem[] = []) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'AV1', state: { mural } })
  setLiveSession({ sessionId: sess.id, state: { mural }, gmUserId: 'gm-1', characters: [], members: [], encounters: [] })
  __setUserForTests({ id: userId, nome: userId })
  return { repo, sessId: sess.id }
}

/** O mestre (outro aparelho) põe um item: o live do jogador ganha o item novo. */
function chegou(item: MuralItem) {
  act(() => {
    const live = getLiveSession()!
    setLiveSession({ ...live, state: { ...(live.state ?? {}), mural: [...(live.state?.mural ?? []), item] } })
  })
}

const NOVO: MuralItem = { id: 'n1', target: 'pub-porto.png', legenda: 'O porto', em: '2026-12-06T10:00:00Z' }

describe('BotaoMural com origem src', () => {
  it('mestre: sobe o blob comprimido, guarda url + chave e marca ✓', async () => {
    const { repo, sessId } = await mesa('gm-1')
    render(
      <SessionRepoProvider repo={repo}>
        <BotaoMural src="https://cdn/retrato-nico.png" legenda="Nico" />
      </SessionRepoProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /📌 MURAL/ }))
    })
    await waitFor(async () => {
      const mural = (await repo.findSessionById(sessId))!.state.mural!
      expect(mural).toHaveLength(1)
      expect(mural[0]).toMatchObject({ target: 'https://cdn/retrato-nico.png', legenda: 'Nico' })
      expect(mural[0]!.url).toMatch(/^blob:mural\//)
    })
    expect(repo.muralUploads).toHaveLength(1)
    await waitFor(() => expect(screen.getByRole('button', { name: /NO MURAL/ })).toBeTruthy())
  })

  it('dedupe: a mesma chave já no mural não sobe de novo', async () => {
    const { repo } = await mesa('gm-1', [{ id: 'x', target: 'retrato:Nico', url: 'https://x/n.jpg', legenda: 'Nico', em: '2026-12-01T00:00:00Z' }])
    render(
      <SessionRepoProvider repo={repo}>
        <BotaoMural src="blob:local-1" chave="retrato:Nico" legenda="Nico" />
      </SessionRepoProvider>,
    )
    const b = screen.getByRole('button', { name: /NO MURAL/ }) as HTMLButtonElement
    expect(b.disabled).toBe(true)
    expect(repo.muralUploads).toHaveLength(0)
  })

  it('jogador não vê o botão (nem no Lightbox)', async () => {
    const { repo } = await mesa('p1')
    render(
      <SessionRepoProvider repo={repo}>
        <Lightbox src="blob:x" alt="Nico" onClose={() => {}} mural={{ legenda: 'Nico' }} />
      </SessionRepoProvider>,
    )
    expect(document.querySelector('[data-lightbox]')).toBeTruthy()
    expect(screen.queryByText(/📌 MURAL/)).toBeNull()
  })

  it('Lightbox com mural: mestre vê e põe a src do lightbox, sem fechar', async () => {
    const { repo, sessId } = await mesa('gm-1')
    render(
      <SessionRepoProvider repo={repo}>
        <Lightbox src="https://cdn/goblin.png" alt="Goblin" onClose={() => {}} mural={{ legenda: 'Goblin' }} />
      </SessionRepoProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /📌 MURAL/ }))
    })
    expect(document.querySelector('[data-lightbox]')).toBeTruthy()
    await waitFor(async () => {
      const mural = (await repo.findSessionById(sessId))!.state.mural!
      expect(mural[0]).toMatchObject({ target: 'https://cdn/goblin.png', legenda: 'Goblin' })
    })
  })
})

describe('AvisoMural (jogador)', () => {
  const ui = (repo: InMemorySessionRepo, onVer?: () => void) => (
    <SessionRepoProvider repo={repo}>
      <AvisoMural onVer={onVer} />
    </SessionRepoProvider>
  )

  it('não avisa pelo histórico que já estava no mural ao conectar', async () => {
    const { repo } = await mesa('p1', HIST)
    render(ui(repo))
    expect(document.querySelector('[data-aviso-mural]')).toBeNull()
  })

  it('avisa quando chega item novo, com a legenda', async () => {
    const { repo } = await mesa('p1', HIST)
    render(ui(repo))
    chegou(NOVO)
    const aviso = document.querySelector('[data-aviso-mural]')!
    expect(aviso).toBeTruthy()
    expect(aviso.textContent).toMatch(/O mestre mostrou algo no mural/)
    expect(aviso.textContent).toMatch(/O porto/)
  })

  it('não avisa o mestre', async () => {
    const { repo } = await mesa('gm-1', HIST)
    render(ui(repo))
    chegou(NOVO)
    expect(document.querySelector('[data-aviso-mural]')).toBeNull()
  })

  it('vários de uma vez viram um aviso agregado; × dispensa', async () => {
    const { repo } = await mesa('p1')
    render(ui(repo))
    chegou(NOVO)
    chegou({ id: 'n2', target: 'pub-mapa.png', legenda: 'O mapa', em: '2026-12-06T10:05:00Z' })
    // texto agregado serve a imagem e a loja (mural-loja.test.tsx)
    expect(document.querySelector('[data-aviso-mural]')!.textContent).toMatch(/2 novidades/)
    fireEvent.click(screen.getByRole('button', { name: /Dispensar aviso/ }))
    expect(document.querySelector('[data-aviso-mural]')).toBeNull()
  })

  it('VER abre SESSÃO › MURAL: chama onVer, pede a aba e o aviso some', async () => {
    const { repo } = await mesa('p1')
    const onVer = vi.fn()
    function Probe() {
      return <span data-aba-pedida={useAbaPedida() ?? ''} />
    }
    render(
      <>
        {ui(repo, onVer)}
        <Probe />
      </>,
    )
    chegou(NOVO)
    fireEvent.click(screen.getByRole('button', { name: 'VER' }))
    expect(onVer).toHaveBeenCalled()
    expect(document.querySelector('[data-aba-pedida]')!.getAttribute('data-aba-pedida')).toBe('mural')
    // ver o MURAL (vistos compartilhados) apaga o aviso
    act(() => {
      localStorage.setItem(`pleitost.mural.vistos.${getLiveSession()!.sessionId}`, JSON.stringify(['n1']))
      __resetMuralVistosForTests()
    })
    expect(document.querySelector('[data-aviso-mural]')).toBeNull()
  })
})

describe('canal painel-sessao + selo no botão SESSÃO', () => {
  it('pedirAbaMural pede a aba mural e o foco da face SESSÃO', async () => {
    const m = await import('../src/data/painel-sessao')
    const { renderHook } = await import('@testing-library/react')
    const { result } = renderHook(() => ({ aba: m.useAbaPedida(), foco: m.useFocarSessao(), n: m.usePedidosPainel() }))
    expect(result.current).toEqual({ aba: null, foco: false, n: 0 })
    act(() => pedirAbaMural())
    expect(result.current).toEqual({ aba: 'mural', foco: true, n: 1 })
    act(() => m.consumirAbaPedida())
    expect(result.current.aba).toBeNull()
  })

  it('painel começa visível e acompanha setPainelVisivel', async () => {
    const m = await import('../src/data/painel-sessao')
    const { renderHook } = await import('@testing-library/react')
    const { result } = renderHook(() => usePainelVisivel())
    expect(result.current).toBe(true)
    act(() => m.setPainelVisivel(false))
    expect(result.current).toBe(false)
  })
})
