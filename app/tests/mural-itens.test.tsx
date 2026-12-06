// @vitest-environment jsdom
// MURAL — IMAGENS DE ITEM (2026-12): figura de item/tesouro/arma/implemento
// ampliável (Lightbox) com 📌 MURAL do mestre, legenda = nome real do item.
// O clique na figura NÃO dispara a ação da linha (equipar/abrir detalhe).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { setLiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { __resetSettingsForTests } from '../src/settings'
import { FiguraZoom, urlCheiaDeThumb } from '../src/components/FiguraZoom'
import { ItemFigura } from '../src/components/item-card'

vi.mock('../src/data/assets', () => ({
  useAssetIndex: () => ({}),
  resolveAsset: () => null,
  assetUrl: (e: { copiedTo: string }) => `/vault-data/${e.copiedTo}`,
  thumbUrl: (e: { copiedTo: string }) => `/vault-data/${e.copiedTo}?thumb`,
}))
vi.mock('../src/data/arquivos-cifrados', () => ({
  useArquivoCifrado: () => ({ conhecido: false, url: null, pedir: () => {} }),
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
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
  __setUserForTests(null)
})

const THUMB = '/vault-data/assets-thumb/Figura/Armas/Espada%20Longa.png.webp'
const CHEIA = '/vault-data/assets/Figura/Armas/Espada%20Longa.png'

async function mesa(userId: string) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'IT1' })
  setLiveSession({ sessionId: sess.id, state: {}, gmUserId: 'gm-1', characters: [], members: [], encounters: [] })
  __setUserForTests({ id: userId, nome: userId })
  return repo
}

describe('urlCheiaDeThumb', () => {
  it('desfaz o caminho do thumb pro original; URL sem thumb fica como está', () => {
    expect(urlCheiaDeThumb(THUMB)).toBe(CHEIA)
    expect(urlCheiaDeThumb(CHEIA)).toBe(CHEIA)
    expect(urlCheiaDeThumb('/vault-data/assets/x.svg')).toBe('/vault-data/assets/x.svg')
  })
})

describe('figura de item ampliável', () => {
  it('mestre: clicar abre o Lightbox na versão cheia com 📌 MURAL; a ação da linha NÃO dispara', async () => {
    const repo = await mesa('gm-1')
    const linha = vi.fn()
    render(
      <SessionRepoProvider repo={repo}>
        <div onClick={linha}>
          <FiguraZoom src={THUMB} nome="Espada Longa" data-fig="" />
        </div>
      </SessionRepoProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Ampliar imagem de Espada Longa/ }))
    })
    const box = document.querySelector('[data-lightbox]')!
    expect(box).toBeTruthy()
    expect((box.querySelector('img') as HTMLImageElement).getAttribute('src')).toBe(CHEIA)
    expect(screen.getByText('📌 MURAL')).toBeTruthy()
    expect(linha).not.toHaveBeenCalled()
  })

  it('jogador: o zoom funciona, sem botão do mural', async () => {
    const repo = await mesa('p1')
    render(
      <SessionRepoProvider repo={repo}>
        <FiguraZoom src={THUMB} nome="Espada Longa" />
      </SessionRepoProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Ampliar imagem de Espada Longa/ }))
    })
    expect(document.querySelector('[data-lightbox]')).toBeTruthy()
    expect(screen.queryByText(/📌 MURAL/)).toBeNull()
  })

  it('sem imagem: renderiza o conteúdo sem virar botão', () => {
    render(<FiguraZoom src={null} nome="Item">📦</FiguraZoom>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('📦')).toBeTruthy()
  })

  it('ItemFigura (linha da loja) com nome: amplia, e o clique não sobe pra linha', async () => {
    const repo = await mesa('gm-1')
    const linha = vi.fn()
    render(
      <SessionRepoProvider repo={repo}>
        <div onClick={linha}>
          <ItemFigura img={THUMB} seloImg={null} tier="A" nome="Espada Longa" />
        </div>
      </SessionRepoProvider>,
    )
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Ampliar imagem de Espada Longa/ }))
    })
    expect(document.querySelector('[data-lightbox]')).toBeTruthy()
    expect(screen.getByText('📌 MURAL')).toBeTruthy()
    expect(linha).not.toHaveBeenCalled()
  })

  it('ItemFigura sem nome segue como antes (não vira botão)', () => {
    render(<ItemFigura img={THUMB} seloImg={null} tier="A" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
