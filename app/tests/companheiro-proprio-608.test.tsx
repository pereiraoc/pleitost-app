// @vitest-environment jsdom
// #608 — a Metis é o companheiro animal da Mera: pra quem joga a Mera ela é
// PRÓPRIA (selecionável), pros outros é a CONHECIDA do compêndio. A limpeza de
// duplicados do bestiário apagava a cópia própria só por ter o mesmo nome.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { NpcsPage } from '../src/components/creatures/CreaturesPages'
import {
  __resetLocalStoreForTests,
  createLocalEntity,
  emptyCompanheiroFrontmatter,
  getLocalEntity,
} from '../src/data/local-entities'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
const NOME = 'Metis, a Graxaim'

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
    const file = path.join(vaultDataDir, decodeURIComponent(String(input).replace(/^\/vault-data\//, '')))
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})
beforeEach(() => {
  window.localStorage.clear()
  __resetLocalStoreForTests()
})
afterEach(cleanup)

const cardsDaMetis = () =>
  [...document.querySelectorAll('.npc-card')].filter((c) => c.querySelector('.npc-nome')?.textContent === NOME)

const abrirNpcs = () =>
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <NpcsPage />
      </MemoryRouter>
    </CatalogProvider>,
  )

describe('#608: companheiro animal próprio × o do compêndio', () => {
  it('o próprio não é apagado e substitui o conhecido na lista', async () => {
    const id = createLocalEntity('CompanheiroAnimal', NOME, emptyCompanheiroFrontmatter(NOME))
    abrirNpcs()
    await waitFor(() => expect(cardsDaMetis().length).toBeGreaterThan(0))
    expect(getLocalEntity(id)).toBeTruthy()
    expect(cardsDaMetis()).toHaveLength(1)
    expect(cardsDaMetis()[0]!.textContent).not.toContain('CONHECIDO')
  })

  it('quem não tem a própria vê a conhecida', async () => {
    abrirNpcs()
    await waitFor(() => expect(cardsDaMetis()).toHaveLength(1))
    expect(cardsDaMetis()[0]!.textContent).toContain('CONHECIDO')
  })
})
