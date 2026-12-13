// @vitest-environment jsdom
// Formas Ferais no COMBATE (porte do plugin autosheet; regras da nota
// Tradição Druídica (Guardião)): ligar uma forma troca as armas pelos ataques
// naturais, dimensionados pela FOR, atacando com INT.
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { FichaPage } from '../src/components/ficha/FichaPage'
import { heroPath } from '../src/paths'
import { createLocalEntity } from '../src/data/local-entities'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
const LEONEL = 'Sistema/Criaturas/Heróis/Leonel Bravolla'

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
})
afterEach(cleanup)

/** Druida (FOR 1, AGI 2, INT 3, nível 3) com as formas já escolhidas. */
function druida(extra: (fm: any) => void = () => {}): string {
  const fm = JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${LEONEL}.json`), 'utf8')).frontmatter
  fm.Acoes = { Lista: [{ '[[Forma Brutal]]': 'Manual' }, { '[[Forma Caçadora]]': 'Manual' }] }
  extra(fm)
  return createLocalEntity('Heroi', 'Druida de teste', fm)
}
const renderCombate = (id: string) =>
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(id, 'combate')]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
const ataques = () => [...document.querySelectorAll<HTMLElement>('[data-ataque]')].map((e) => e.dataset.ataque)
const linha = (arma: string) => document.querySelector<HTMLElement>(`[data-ataque="${arma}"]`)!.textContent!
const botao = (nome: string) => screen.findByRole('button', { name: new RegExp(`${nome}$`) }, { timeout: 8000 })
const ligar = async (nome: string) => fireEvent.click(await botao(nome))

describe('Formas Ferais: ataques naturais', () => {
  it('ligar troca as armas pelas da forma; desligar devolve', async () => {
    renderCombate(druida())
    await botao('Forma Brutal')
    await waitFor(() => expect(ataques()).toEqual(['Adaga']))
    await ligar('Forma Brutal')
    // Mordida + Garras, no tamanho da FOR 1
    await waitFor(() => expect(ataques().sort()).toEqual(['Garras Afiadas', 'Mandíbula Afiada']))
    await waitFor(() => expect(linha('Mandíbula Afiada')).toMatch(/⚔️ \d*d6\+3/))
    expect(document.body.textContent).toContain('Agarrar')
    expect(document.body.textContent).not.toContain('Derrubar')
    await ligar('Forma Brutal')
    await waitFor(() => expect(ataques()).toEqual(['Adaga']))
  })

  it('ligar outra forma desliga a anterior', async () => {
    renderCombate(druida())
    await ligar('Forma Brutal')
    await waitFor(() => expect(ataques()).toContain('Mandíbula Afiada'))
    await ligar('Forma Caçadora')
    await waitFor(() => expect(ataques().sort()).toEqual(['Garras Afiadas', 'Presas Letais']))
    expect(document.body.textContent).toContain('Derrubar')
    expect(document.body.textContent).not.toContain('Agarrar')
  })

  it('ataca e manobra com INT quando é maior', async () => {
    renderCombate(druida())
    await ligar('Forma Brutal')
    await waitFor(() => expect(ataques()).toContain('Mandíbula Afiada'))
    // INT 3 + Adepto (+2)
    await waitFor(() => expect(linha('Mandíbula Afiada')).toContain('+5'))
    expect(screen.getByText('Manobras', { exact: false }).textContent).toContain('+5')
  })

  it('quem não tem forma escolhida não vê botão', async () => {
    renderCombate(druida((fm) => (fm.Acoes = { Lista: [] })))
    await screen.findByRole('button', { name: /Vantagem de Combate/ }, { timeout: 8000 })
    expect(screen.queryByRole('button', { name: /Forma/ })).toBeNull()
  })
})
