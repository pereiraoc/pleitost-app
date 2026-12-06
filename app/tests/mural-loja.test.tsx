// @vitest-environment jsdom
// LOJA NO MURAL (2026-12) — relato do dono: "tem que dar pra mostrar no mural
// uma loja que o mestre está conseguindo ver e quer mostrar pros jogadores".
//  - MuralItem ganhou discriminante opcional (`tipo: 'loja'` + `docId`); item
//    sem `tipo` segue sendo imagem (retrocompatível).
//  - 📌 MURAL na ComercioTab do mestre (o MESMO BotaoMural): publica a loja se
//    ainda era prévia e põe o item. A RPC session_mural_add só deduplica por
//    target/url — item-loja não tem nenhum dos dois, então o dedupe é do
//    cliente (o mestre é o único escritor): sala viva + releitura do servidor.
//  - MuralPanel mostra o item-loja como cartão com o NOME REAL do lugar e uma
//    ação que abre a loja (sidebar DETALHES › comércio).
//  - AvisoMural / selos com texto que serve aos dois tipos.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { ComercioTab } from '../src/components/compendium/LocationSheet'
import { MuralPanel } from '../src/components/sessao/MuralPanel'
import { AvisoMural } from '../src/components/layout/AvisoMural'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { getLiveSession, setLiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { adicionarAoMural } from '../src/data/session-repo/mural-actions'
import { muralJaTem, type MuralItem, type SessionState } from '../src/data/session-repo/contract'
import { DetailProvider, useDetail } from '../src/data/detail-context'
import { __resetCommerceStoreForTests } from '../src/data/commerce-store'
import { __resetSettingsForTests } from '../src/settings'
import { __resetMuralVistosForTests } from '../src/data/mural-vistos'
import { __resetSelectedCreatureForTests } from '../src/data/selected-creature-store'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const CANTO_ALTO_ID = 'Atlas/Mundo Livre/Principado das Flores/Canto Alto'
const cantoAlto = JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${CANTO_ALTO_ID}.json`), 'utf8')) as VaultDoc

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
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = path.join(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})
beforeEach(() => {
  window.localStorage.clear()
  __resetCommerceStoreForTests()
  __resetSettingsForTests()
  __resetMuralVistosForTests()
  __resetSelectedCreatureForTests()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setLiveSession(null)
  __setUserForTests(null)
})

async function mesa(userId: string, state: SessionState = {}) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'ML1', state: structuredClone(state) })
  setLiveSession({ sessionId: sess.id, state: structuredClone(state), gmUserId: 'gm-1', characters: [], members: [], encounters: [] })
  __setUserForTests({ id: userId, nome: userId })
  if (userId === 'gm-1') window.localStorage.setItem('pleitost.settings.mestre', 'true')
  __resetSettingsForTests()
  repo.actingUserId = userId
  return { repo, sessId: sess.id }
}

const ITEM_LOJA: MuralItem = { id: 'l1', tipo: 'loja', docId: CANTO_ALTO_ID, legenda: 'Canto Alto', em: '2026-12-06T12:00:00Z' }

describe('muralJaTem entende o item-loja (e os antigos seguem imagem)', () => {
  it('loja = mesmo docId; imagem = mesmo target/url; um tipo não casa com o outro', () => {
    const imagem: MuralItem = { id: 'i1', target: CANTO_ALTO_ID, em: '2026-12-06T10:00:00Z' }
    expect(muralJaTem([ITEM_LOJA], { tipo: 'loja', docId: CANTO_ALTO_ID })).toBe(true)
    expect(muralJaTem([ITEM_LOJA], { tipo: 'loja', docId: 'outro' })).toBe(false)
    expect(muralJaTem([imagem], { tipo: 'loja', docId: CANTO_ALTO_ID })).toBe(false)
    expect(muralJaTem([ITEM_LOJA], { target: CANTO_ALTO_ID })).toBe(false)
    expect(muralJaTem([imagem], { target: CANTO_ALTO_ID })).toBe(true)
  })
})

describe('adicionarAoMural com loja — dedupe no cliente (a RPC não deduplica sem target/url)', () => {
  it('duas vezes a mesma loja = um item só', async () => {
    const { repo, sessId } = await mesa('gm-1')
    expect(await adicionarAoMural(repo, getLiveSession()!, { loja: CANTO_ALTO_ID, legenda: 'Canto Alto' })).toBe('adicionado')
    expect(await adicionarAoMural(repo, getLiveSession()!, { loja: CANTO_ALTO_ID, legenda: 'Canto Alto' })).toBe('ja-estava')
    const mural = (await repo.findSessionById(sessId))!.state.mural!
    expect(mural).toHaveLength(1)
    expect(mural[0]).toMatchObject({ tipo: 'loja', docId: CANTO_ALTO_ID, legenda: 'Canto Alto' })
    expect(mural[0]!.target).toBeUndefined()
  })

  it('sala viva velha (outro aparelho do mestre já pôs): relê o servidor e não duplica', async () => {
    const { repo, sessId } = await mesa('gm-1', { mural: [] })
    await repo.muralAdd(sessId, ITEM_LOJA) // servidor tem; a sala viva ainda não
    expect(await adicionarAoMural(repo, getLiveSession()!, { loja: CANTO_ALTO_ID, legenda: 'Canto Alto' })).toBe('ja-estava')
    expect((await repo.findSessionById(sessId))!.state.mural).toHaveLength(1)
  })
})

function renderLoja(repo: InMemorySessionRepo) {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <SessionRepoProvider repo={repo}>
          <ComercioTab doc={cantoAlto} />
        </SessionRepoProvider>
      </MemoryRouter>
    </CatalogProvider>,
  )
}

describe('📌 MURAL na loja (mestre)', () => {
  it('prévia: publica a loja E põe o item no mural; depois ✓ NO MURAL', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { repo, sessId } = await mesa('gm-1')
    renderLoja(repo)
    await screen.findByText(/PRÉVIA — OS JOGADORES AINDA NÃO VEEM ESTA LOJA/)
    const botao = (await screen.findByRole('button', { name: /📌 MURAL/ })) as HTMLButtonElement
    await waitFor(() => expect(botao.disabled).toBe(false))
    await act(async () => {
      fireEvent.click(botao)
    })
    await waitFor(async () => {
      const st = (await repo.findSessionById(sessId))!.state
      expect(st.lojas?.[CANTO_ALTO_ID]?.rolagemId).toBeTruthy()
      expect(st.mural).toEqual([expect.objectContaining({ tipo: 'loja', docId: CANTO_ALTO_ID, legenda: 'Canto Alto' })])
    })
    expect(await screen.findByRole('button', { name: /NO MURAL/ })).toBeTruthy()
  })

  it('loja já publicada: não re-rola nem re-publica, só põe no mural', async () => {
    const pub = {
      pronta: [],
      encomenda: [],
      travada: false,
      localType: 'Capital' as const,
      rolagemId: 'rol-1',
      em: '2026-12-06T10:00:00Z',
    }
    const { repo, sessId } = await mesa('gm-1', { lojas: { [CANTO_ALTO_ID]: pub } })
    renderLoja(repo)
    const botao = (await screen.findByRole('button', { name: /📌 MURAL/ })) as HTMLButtonElement
    await act(async () => {
      fireEvent.click(botao)
    })
    await waitFor(async () => expect((await repo.findSessionById(sessId))!.state.mural).toHaveLength(1))
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.rolagemId).toBe('rol-1')
  })

  it('jogador não vê o botão', async () => {
    const { repo } = await mesa('p1', {
      lojas: { [CANTO_ALTO_ID]: { pronta: [], encomenda: [], travada: false, localType: 'Capital', rolagemId: 'r', em: '' } },
    })
    renderLoja(repo)
    await screen.findByText('// SEM ESTOQUE')
    expect(screen.queryByRole('button', { name: /📌 MURAL/ })).toBeNull()
  })
})

describe('MuralPanel com item-loja', () => {
  function Alvo() {
    const d = useDetail()
    return <output data-alvo="">{d?.target ? `${d.target.kind}:${d.target.id}` : ''}</output>
  }

  it('cartão com o NOME REAL do lugar e ação que abre a loja (DETALHES › comércio)', async () => {
    const { repo } = await mesa('p1', { mural: [ITEM_LOJA] })
    const { container } = render(
      <CatalogProvider catalog={catalog}>
        <SessionRepoProvider repo={repo}>
          <DetailProvider>
            <MuralPanel />
            <Alvo />
          </DetailProvider>
        </SessionRepoProvider>
      </CatalogProvider>,
    )
    const cartao = container.querySelector(`[data-mural-loja="${CANTO_ALTO_ID}"]`) as HTMLElement
    expect(cartao).toBeTruthy()
    expect(cartao.textContent).toContain('Canto Alto')
    expect(cartao.querySelector('img')).toBeNull() // não é imagem
    fireEvent.click(screen.getByRole('button', { name: /ABRIR LOJA/ }))
    expect(container.querySelector('[data-alvo]')!.textContent).toBe(`comercio:${CANTO_ALTO_ID}`)
  })
})

describe('AvisoMural serve aos dois tipos', () => {
  const chegou = (...itens: MuralItem[]) =>
    act(() => {
      const live = getLiveSession()!
      setLiveSession({ ...live, state: { ...(live.state ?? {}), mural: [...(live.state?.mural ?? []), ...itens] } })
    })

  it('loja nova: "o mestre mostrou algo no mural" com o nome do lugar', async () => {
    const { repo } = await mesa('p1')
    render(
      <SessionRepoProvider repo={repo}>
        <AvisoMural />
      </SessionRepoProvider>,
    )
    chegou(ITEM_LOJA)
    const aviso = document.querySelector('[data-aviso-mural]')!
    expect(aviso.textContent).toMatch(/O mestre mostrou algo no mural/)
    expect(aviso.textContent).toMatch(/Canto Alto/)
  })

  it('imagem + loja: o agregado não fala "imagens"', async () => {
    const { repo } = await mesa('p1')
    render(
      <SessionRepoProvider repo={repo}>
        <AvisoMural />
      </SessionRepoProvider>,
    )
    chegou({ id: 'i9', target: 'pub-x.png', legenda: 'X', em: '2026-12-06T11:00:00Z' }, ITEM_LOJA)
    const aviso = document.querySelector('[data-aviso-mural]')!
    expect(aviso.textContent).not.toMatch(/imagens/)
    expect(aviso.textContent).toMatch(/O mestre mostrou 2 novidades no mural/)
  })
})
