// @vitest-environment jsdom
// MURAL × RightSidebar: selo de não-vistos no botão SESSÃO (só jogador, mesma
// fonte da aba MURAL) e o canal pedirAbaMural → face SESSÃO › aba MURAL.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { setLiveSession, type LiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { __resetSettingsForTests } from '../src/settings'
import { __resetMuralVistosForTests } from '../src/data/mural-vistos'
import { __resetPainelSessaoForTests, pedirAbaMural } from '../src/data/painel-sessao'
import { DetailProvider } from '../src/data/detail-context'
import { __resetSessionStoreForTests, createSession as createLocal, setActiveSessionCode } from '../src/data/session-store'
import { RightSidebar } from '../src/components/layout/RightSidebar'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import type { IndexManifest } from '../src/data/types'
import type { MuralItem } from '../src/data/session-repo/contract'

vi.mock('../src/data/assets', () => ({
  useAssetIndex: () => ({}),
  resolveAsset: () => null,
  assetUrl: () => '',
  thumbUrl: () => '',
}))
// a ponte busca o estado no repo e sobrescreveria o live montado aqui
vi.mock('../src/components/sessao/SessaoPage', async (orig) => ({
  ...(await orig<typeof import('../src/components/sessao/SessaoPage')>()),
  LiveSessionBridge: () => null,
}))
vi.mock('../src/grupo/use-mesa-group-image', () => ({ useMesaGroupImageUrl: () => null }))
vi.mock('../src/data/arquivos-cifrados', () => ({
  useArquivoCifrado: () => ({ conhecido: false, url: null, pedir: () => {} }),
}))

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(appDir), 'vault-data', 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)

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
  __resetSessionStoreForTests()
  __resetSettingsForTests()
  __resetMuralVistosForTests()
  __resetPainelSessaoForTests()
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
  __setUserForTests(null)
})

const MURAL: MuralItem[] = [{ id: 'a', target: 'pub-x.png', url: 'https://x/a.jpg', legenda: 'Mapa da cripta', em: '2026-12-06T10:00:00Z' }]

async function montar(userId: string) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'SB1', state: { mural: MURAL } })
  const loc = createLocal('Mesa', null, 'Mestre')
  setActiveSessionCode(loc.codigo)
  const live: LiveSession = { sessionId: sess.id, state: { mural: MURAL }, gmUserId: 'gm-1', characters: [], members: [], encounters: [] }
  setLiveSession(live)
  __setUserForTests({ id: userId, nome: userId })
  return render(
    <MemoryRouter>
      <SessionRepoProvider repo={repo}>
        <CatalogProvider catalog={catalog}>
          <DetailProvider>
            <RightSidebar drawerOpen onCloseDrawer={() => {}} />
          </DetailProvider>
        </CatalogProvider>
      </SessionRepoProvider>
    </MemoryRouter>,
  )
}

describe('RightSidebar × mural', () => {
  it('jogador: selo no botão SESSÃO com os não-vistos', async () => {
    await montar('p1')
    const selo = document.querySelector('[data-srt-novo]')
    expect(selo?.textContent).toBe('1')
  })

  it('mestre: sem selo', async () => {
    await montar('gm-1')
    expect(document.querySelector('[data-srt-novo]')).toBeNull()
  })

  it('pedirAbaMural (VER do aviso) foca SESSÃO, abre a aba MURAL e zera o selo (visto = fonte única)', async () => {
    await montar('p1')
    // estando em DETALHES, o painel de sessão nem está montado
    fireEvent.click(screen.getByRole('button', { name: 'DETALHES' }))
    expect(document.querySelector('[data-mural-panel]')).toBeNull()
    act(() => pedirAbaMural())
    expect(document.querySelector('[data-mural-panel]')).toBeTruthy()
    expect(screen.getByText('Mapa da cripta')).toBeTruthy()
    expect(document.querySelector('[data-srt-novo]')).toBeNull()
  })
})
