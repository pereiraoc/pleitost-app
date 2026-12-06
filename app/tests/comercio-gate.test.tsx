// @vitest-environment jsdom
// F7 do plano #347 — report a751ea41: "estou conseguindo acessar comércios de
// locais que não estou… deveria apenas conseguir ver a aba de comércio se eu
// estiver na posição de parada daquele local (a menos que eu seja o mestre)".
// Gate no data-layer (group-store.podeComerciar): algum grupo com o hex ATUAL
// ligado ao doc do local (localId) libera; Modo Mestre sempre pode. O
// compêndio (Detalhes) segue aberto — só a AÇÃO de comprar é gateada.
//
// Loja da mesa (2026-12) — "os jogadores, quando estão em um lugar, não
// conseguem ver o que tem pra comprar": o gate só olhava o `localId` carimbado
// no hex das trilhas DESTE aparelho. Agora (comercio-gate): o lugar resolve
// como a exploração (célula pintada no mapa OU hex carimbado), a trilha da
// SALA VIVA conta, ponto de interesse vale pela loja do bairro, a loja que o
// mestre MOSTROU no mural abre pros jogadores, e a sidebar (LocalDetail /
// CommerceDetail) passa pelo mesmo gate.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { LocationSheet } from '../src/components/compendium/LocationSheet'
import {
  addGroupHex,
  getGroupState,
  podeComerciar,
  setGroupStateFull,
  __resetGroupStoreMemoryForTests,
} from '../src/data/group-store'
import { __resetHexMapStoreMemoryForTests, setHexLocal } from '../src/data/hexmap-store'
import { MAPA_MUNDO_ID } from '../src/data/seed-hexmaps'
import { lojaDoLugar } from '../src/data/comercio-gate'
import { setLiveSession } from '../src/data/session-repo/live-session'
import { DetailProvider, useDetail } from '../src/data/detail-context'
import { RightSidebar } from '../src/components/layout/RightSidebar'
import type { GroupState } from '../src/data/group-store'
import type { MuralItem } from '../src/data/session-repo/contract'
import { __resetSettingsForTests } from '../src/settings'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(
  fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8'),
) as IndexManifest
const catalog = buildCatalog(manifest)

const CIDADE_ID = 'Atlas/Mundo Livre/Federação Áurea/Campos do Provento/Lilá' // Pequena Cidade
const cidade = JSON.parse(
  fs.readFileSync(path.join(vaultDataDir, `${CIDADE_ID}.json`), 'utf8'),
) as VaultDoc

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
  __resetGroupStoreMemoryForTests()
  __resetHexMapStoreMemoryForTests()
  __resetSettingsForTests()
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
})

function renderSheet() {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <LocationSheet doc={cidade} />
      </MemoryRouter>
    </CatalogProvider>,
  )
}

/** Grupo parado NA cidade: hex com localId do doc marcado como atual. */
function grupoParadoNaCidade() {
  addGroupHex('mesa-teste', { col: 1, row: 1, label: 'Lilá', localId: CIDADE_ID })
  const s = getGroupState('mesa-teste')
  setGroupStateFull('mesa-teste', { ...s, atualId: s.hexes[0]!.id })
}

describe('F7 — comércio gateado pela parada atual (#347)', () => {
  it('podeComerciar: false sem grupo parado; true com hex atual no local', () => {
    expect(podeComerciar(CIDADE_ID)).toBe(false)
    grupoParadoNaCidade()
    expect(podeComerciar(CIDADE_ID)).toBe(true)
    // outro local continua bloqueado
    expect(podeComerciar('Atlas/Mundo Livre/Federação Áurea/Campos do Provento/Rharos')).toBe(false)
  })

  it('aba Comércio DESABILITADA sem parada (com o motivo); Detalhes segue aberta', async () => {
    renderSheet()
    const aba = (await screen.findByRole('tab', { name: 'Comércio' })) as HTMLButtonElement
    expect(aba.disabled).toBe(true)
    expect(aba.title).toContain('parada atual')
    expect(((await screen.findByRole('tab', { name: 'Detalhes' })) as HTMLButtonElement).disabled).toBe(false)
  })

  it('grupo PARADO no local habilita a aba', async () => {
    grupoParadoNaCidade()
    renderSheet()
    const aba = (await screen.findByRole('tab', { name: 'Comércio' })) as HTMLButtonElement
    expect(aba.disabled).toBe(false)
  })

  it('Modo Mestre sempre pode', async () => {
    window.localStorage.setItem('pleitost.settings.mestre', 'true')
    __resetSettingsForTests()
    renderSheet()
    const aba = (await screen.findByRole('tab', { name: 'Comércio' })) as HTMLButtonElement
    expect(aba.disabled).toBe(false)
  })
})

/** Hex do mundo sem lugar no seed (coordenada fora do mapa pintado). */
const COL = 901
const ROW = 902

function salaViva(state: { exploracao?: GroupState; mural?: MuralItem[] }) {
  setLiveSession({ sessionId: 's1', state, gmUserId: 'gm-1', characters: [], members: [], encounters: [] })
}

async function abaComercio() {
  return (await screen.findByRole('tab', { name: 'Comércio' })) as HTMLButtonElement
}

describe('gate pela parada — mesma resolução da exploração', () => {
  it('lugar vindo da CÉLULA pintada no mapa (hex sem localId carimbado) libera', () => {
    setHexLocal(MAPA_MUNDO_ID, COL, ROW, CIDADE_ID)
    addGroupHex('mesa-teste', { col: COL, row: ROW, label: 'parada' })
    expect(getGroupState('mesa-teste').hexes[0]!.localId).toBeUndefined()
    expect(podeComerciar(CIDADE_ID)).toBe(true)
  })

  it('trilha da SALA VIVA (nada no aparelho) libera a aba', async () => {
    salaViva({ exploracao: { hexes: [{ id: 'h1', col: COL, row: ROW, localId: CIDADE_ID }], grade: 'mundo' } })
    renderSheet()
    await waitFor(async () => expect((await abaComercio()).disabled).toBe(false))
  })

  it('trilha da sala viva com o grupo em OUTRO lugar: segue fechada', async () => {
    salaViva({
      exploracao: {
        hexes: [{ id: 'h1', col: COL, row: ROW, localId: 'Atlas/Mundo Livre/Federação Áurea/Campos do Provento/Rharos' }],
        grade: 'mundo',
      },
    })
    renderSheet()
    expect((await abaComercio()).disabled).toBe(true)
  })
})

describe('ponto de interesse mostra a loja do bairro', () => {
  // árvore sintética: Bairro (com comércio) ⊃ Praça, Beco; Ermo sem loja nenhuma
  const parentOf = new Map([
    ['praca', 'bairro'],
    ['beco', 'bairro'],
    ['bairro', 'cidade'],
    ['ermo', 'regiao'],
  ])
  const temLoja = (id: string) => id === 'bairro'
  const lojaDe = (id: string) => lojaDoLugar(id, parentOf, temLoja)

  it('lojaDoLugar: o próprio (com comércio) ou o ancestral mais próximo; null sem loja', () => {
    expect(lojaDe('bairro')).toBe('bairro')
    expect(lojaDe('praca')).toBe('bairro')
    expect(lojaDe('ermo')).toBeNull()
  })

  it('grupo NO BAIRRO abre a loja do ponto de interesse; no próprio ponto também; em outro ponto do bairro também', () => {
    const parado = (localId: string) => {
      window.localStorage.clear()
      __resetGroupStoreMemoryForTests()
      addGroupHex('g', { col: COL, row: ROW, localId })
    }
    parado('bairro')
    expect(podeComerciar('praca', { lojaDe })).toBe(true)
    parado('praca')
    expect(podeComerciar('praca', { lojaDe })).toBe(true)
    expect(podeComerciar('bairro', { lojaDe })).toBe(true)
    parado('beco')
    expect(podeComerciar('praca', { lojaDe })).toBe(true)
    parado('ermo')
    expect(podeComerciar('praca', { lojaDe })).toBe(false)
    expect(podeComerciar('ermo', { lojaDe })).toBe(true) // o lugar exato sempre
  })
})

describe('loja mostrada no MURAL', () => {
  it('abre pro jogador fora do lugar (decisão explícita do mestre)', async () => {
    salaViva({ mural: [{ id: 'm1', tipo: 'loja', docId: CIDADE_ID, legenda: 'Lilá', em: '2026-12-06T10:00:00Z' }] })
    renderSheet()
    await waitFor(async () => expect((await abaComercio()).disabled).toBe(false))
  })

  it('imagem no mural não abre loja nenhuma', async () => {
    salaViva({ mural: [{ id: 'm1', target: CIDADE_ID, em: '2026-12-06T10:00:00Z' }] })
    renderSheet()
    expect((await abaComercio()).disabled).toBe(true)
  })
})

describe('sidebar DETALHES passa pelo mesmo gate (antes furava)', () => {
  function Abrir({ kind }: { kind: 'local' | 'comercio' }) {
    const d = useDetail()!
    return <button onClick={() => d.open({ kind, id: CIDADE_ID })}>{`abrir ${kind}`}</button>
  }
  function renderSidebar(kind: 'local' | 'comercio') {
    const r = render(
      <CatalogProvider catalog={catalog}>
        <MemoryRouter>
          <DetailProvider>
            <Abrir kind={kind} />
            <RightSidebar drawerOpen onCloseDrawer={() => {}} />
          </DetailProvider>
        </MemoryRouter>
      </CatalogProvider>,
    )
    fireEvent.click(screen.getByText(`abrir ${kind}`))
    return r.container.querySelector('[data-right-sidebar]') as HTMLElement
  }

  it('fora do lugar: "Ver comércio" desabilitado e a loja aberta por fora mostra COMÉRCIO FECHADO', async () => {
    const bar = renderSidebar('local')
    await waitFor(() => expect(bar.querySelector('[data-ver-comercio]')).toBeTruthy())
    const ver = bar.querySelector('[data-ver-comercio]') as HTMLButtonElement
    expect(ver.disabled).toBe(true)
    expect(ver.title).toContain('parada atual')
    cleanup()
    const bar2 = renderSidebar('comercio')
    await waitFor(() => expect(bar2.querySelector('[data-comercio-fechado]')).toBeTruthy())
  })

  it('grupo parado no lugar: a loja abre na sidebar', async () => {
    grupoParadoNaCidade()
    const bar = renderSidebar('comercio')
    await waitFor(() => expect(bar.querySelector('[data-detail-kind="comercio"]')).toBeTruthy())
    expect(bar.querySelector('[data-comercio-fechado]')).toBeNull()
  })
})
