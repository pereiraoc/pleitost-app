// @vitest-environment jsdom
// Report do usuário: o Ataque Poderoso não aparecia na ficha do Thoren. A
// técnica declara `tipo: AtaqueLocal`; o motor já a calculava, mas o COMBATE
// não tinha onde ligar. O botão vive na linha da arma que a técnica aceita
// (corpo a corpo, não Ágil) e não mexe no Ataque de Oportunidade.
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
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
const THOREN = 'Sistema/Criaturas/Heróis/Thoren'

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

const renderThoren = () =>
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(THOREN, 'combate')]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )

const texto = () => document.body.textContent ?? ''
const dano = () => /⚔️ (\d+)d(\d+)\+(\d+)/.exec(texto())!.slice(1).map(Number)
const ado = () => /AdO (\d+d\d+\+\d+)/.exec(texto())![1]

describe('Ataque Poderoso no COMBATE', () => {
  it('liga na espada: +1 dado e dano fixo, sem mexer no AdO; desliga e volta', async () => {
    renderThoren()
    const botao = await screen.findByTitle('Ativar Ataque Poderoso pra Espada Bastarda', {}, { timeout: 8000 })
    await waitFor(() => expect(texto()).toMatch(/AdO \d/))
    const antes = dano()
    const adoAntes = ado()
    fireEvent.click(botao)
    await waitFor(() => expect(dano()[0]).toBe(antes[0]! + 1))
    expect(dano()[1]).toBe(antes[1])
    // Mestre em Ataques: +6 com duas mãos (a ficha do Thoren já segura assim)
    expect(dano()[2]).toBe(antes[2]! + 6)
    expect(ado()).toBe(adoAntes)
    fireEvent.click(screen.getByTitle('Desativar Ataque Poderoso'))
    await waitFor(() => expect(dano()).toEqual(antes))
  })

  it('com uma mão só, o fixo é +4', async () => {
    renderThoren()
    const botao = await screen.findByTitle('Ativar Ataque Poderoso pra Espada Bastarda', {}, { timeout: 8000 })
    fireEvent.click(await screen.findByTitle('Desativar Segurar com Duas Mãos', {}, { timeout: 8000 }))
    await screen.findByTitle('Ativar Segurar com Duas Mãos pra Espada Bastarda')
    const antes = dano()
    fireEvent.click(botao)
    await waitFor(() => expect(dano()).toEqual([antes[0]! + 1, antes[1], antes[2]! + 4]))
  })

  it('não é oferecido em arma à distância', async () => {
    renderThoren()
    await screen.findByTitle('Ativar Ataque Poderoso pra Espada Bastarda', {}, { timeout: 8000 })
    expect(screen.queryByTitle('Ativar Ataque Poderoso pra Arco de Guerra')).toBeNull()
  })
})
