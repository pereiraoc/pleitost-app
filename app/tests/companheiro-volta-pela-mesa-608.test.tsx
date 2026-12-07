// @vitest-environment jsdom
// #608 — quem teve o companheiro apagado pela limpeza de duplicados já estava
// com ele na MESA. O app da dona refaz a ficha a partir da linha da mesa, liga
// a linha nela e mantém a mesa atualizada.
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { DetailProvider } from '../src/data/detail-context'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { RightSidebar } from '../src/components/layout/RightSidebar'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import {
  __resetLocalStoreForTests,
  createLocalEntity,
  emptyCompanheiroFrontmatter,
  emptyHeroFrontmatter,
  localEntitiesOfKind,
  removeLocalEntity,
  setLocalEntityFm,
} from '../src/data/local-entities'
import { __resetSessionStoreForTests, listSessions } from '../src/data/session-store'
import { __resetThemeForTests } from '../src/theme'
import { setLiveSession } from '../src/data/session-repo/live-session'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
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
  if (!window.localStorage) {
    Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
  }
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = path.join(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})
beforeEach(() => {
  window.localStorage.clear()
  __resetHeroStoreMemoryForTests()
  __resetLocalStoreForTests()
  __resetSessionStoreForTests()
  __resetThemeForTests()
  setLiveSession(null)
})
afterEach(cleanup)

function renderCliente(repo: InMemorySessionRepo, user: { id: string; nome: string }) {
  return render(
    <CatalogProvider catalog={catalog}>
      <SessionRepoProvider repo={repo} user={user}>
        <DetailProvider>
          <MemoryRouter>
            {/* a Sessão VIVE na face SESSÃO do painel direito (cenário real);
                o clique no resumo troca pra face DETALHES sozinho */}
            <RightSidebar drawerOpen onCloseDrawer={() => {}} />
          </MemoryRouter>
        </DetailProvider>
      </SessionRepoProvider>
    </CatalogProvider>,
  )
}

const METIS = 'Metis, a Graxaim'
const DONA = { id: 'p-1', nome: 'Jogadora' }

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T22:00:00Z') }))
afterEach(() => vi.useRealTimers())

/** A dona na mesa com a Mera e a Metis dela. */
async function donaNaMesa() {
  const repo = new InMemorySessionRepo()
  renderCliente(repo, { id: 'gm-1', nome: 'Mestre' })
  fireEvent.click(await screen.findByText('+ Criar'))
  await screen.findByText('FICHA DO GRUPO ↗')
  const { codigo, remoteId } = listSessions()[0]!
  cleanup()
  __resetSessionStoreForTests()
  setLiveSession(null)
  const mera = createLocalEntity('Heroi', 'Mera', { ...emptyHeroFrontmatter(), Vida: { Vitalidade: 12, Moral: 18 } })
  const metis = createLocalEntity('CompanheiroAnimal', METIS, {
    ...emptyCompanheiroFrontmatter(METIS),
    Tutor: '[[Mera]]',
    Vida: { Vitalidade: 20, Moral: 40 },
  })
  renderCliente(repo, DONA)
  fireEvent.change(await screen.findByPlaceholderText(/Código da sessão/), { target: { value: codigo } })
  fireEvent.click(screen.getByText('Entrar →'))
  fireEvent.change(await screen.findByLabelText('Selecionar meu personagem'), { target: { value: mera } })
  fireEvent.click(screen.getByText('Entrar na mesa →'))
  const linha = async () => (await repo.findCharactersBySession(remoteId!)).find((c) => c.kind === 'companheiro')!
  await waitFor(async () => expect(await linha()).toBeTruthy())
  cleanup()
  setLiveSession(null)
  return { repo, metis, linha }
}

const minhas = () => localEntitiesOfKind('CompanheiroAnimal')

describe('#608: companheiro apagado volta pela mesa', () => {
  it('refaz a ficha, liga a linha da mesa nela e a mesa segue as edições', async () => {
    const { repo, metis, linha } = await donaNaMesa()
    removeLocalEntity(metis) // o que a limpeza fazia
    renderCliente(repo, DONA)
    await waitFor(() => expect(minhas()).toHaveLength(1))
    const nova = minhas()[0]!
    expect(nova.basename).toBe(METIS)
    expect(nova.frontmatter['Tutor']).toBe('[[Mera]]')
    await waitFor(async () => expect((await linha()).characterPath).toBe(nova.id))
    await act(async () => {
      setLocalEntityFm(nova.id, 'Interativa.Recursos_Restantes.Vitalidade', 7)
    })
    await waitFor(async () => expect((await linha()).state.recursosRestantes?.vitalidade).toBe(7))
  }, 30000)

  it('se ela já reimportou, só liga a linha na cópia que existe', async () => {
    const { repo, metis, linha } = await donaNaMesa()
    removeLocalEntity(metis)
    const reimportada = createLocalEntity('CompanheiroAnimal', METIS, { ...emptyCompanheiroFrontmatter(METIS), Tutor: '[[Mera]]' })
    renderCliente(repo, DONA)
    await waitFor(async () => expect((await linha()).characterPath).toBe(reimportada))
    expect(minhas()).toHaveLength(1)
  }, 30000)

  it('exclusão feita depois do fix é de propósito e não volta', async () => {
    const { repo, metis, linha } = await donaNaMesa()
    vi.setSystemTime(new Date('2027-01-10T00:00:00Z'))
    removeLocalEntity(metis)
    renderCliente(repo, DONA)
    await screen.findByText('🌐 HERÓIS NA SESSÃO')
    await act(async () => new Promise((r) => setTimeout(r, 50)))
    expect(minhas()).toHaveLength(0)
    expect((await linha()).characterPath).toBe(metis)
  }, 30000)
})
