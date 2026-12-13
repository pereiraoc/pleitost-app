// @vitest-environment jsdom
// Estados que a nota ancora nos ataques (Alvo de Caça, Primeiro Ataque) não
// tinham botão no COMBATE: o motor os calculava, mas ninguém conseguia ligar.
// Cobre também o Treinamento de Caçador (+1 / 1d2 / 1d4 no primeiro acerto).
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
const HEROIS = 'Sistema/Criaturas/Heróis'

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

/** Thoren com o Treinamento de Caçador, no nível pedido. */
function cacadorSecundario(nivel: number): string {
  const doc = JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${HEROIS}/Thoren.json`), 'utf8'))
  const fm = doc.frontmatter
  fm['Nível'] = nivel
  fm.Habilidades.Lista.push({ '[[Treinamento de Caçador]]': 'Manual' })
  return createLocalEntity('Heroi', `Caçador ${nivel}`, fm)
}

const texto = () => document.body.textContent ?? ''
const dano = () => /⚔️ ([0-9d+]+)/.exec(texto())![1]!
const botao = (nome: string) => screen.findByRole('button', { name: new RegExp(nome) }, { timeout: 8000 })

describe('estados ancorados nos ataques', () => {
  it('Caçadora tem o botão de Alvo de Caça; Primeiro Ataque só quem a nota concede', async () => {
    renderCombate(`${HEROIS}/Mera`)
    expect(await botao('Alvo de Caça')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Primeiro Ataque/ })).toBeNull()
  })

  it.each([
    [1, /\+(\d+)$/, 1],
    [4, /\+1d2/, 0],
    [7, /\+1d4/, 0],
  ] as const)('Caçador secundário nível %i soma o bônus do primeiro acerto', async (nivel, marca, fixo) => {
    renderCombate(cacadorSecundario(nivel))
    const primeiro = await botao('Primeiro Ataque')
    // a ficha carrega em fases: só mede com a espada já nas duas mãos
    await screen.findByTitle('Desativar Segurar com Duas Mãos', {}, { timeout: 8000 })
    await waitFor(() => expect(dano()).toMatch(/^3d10/))
    const antes = dano()
    // o bônus exige alvo marcado: ligar o Primeiro Ataque já marca (mesma
    // cascata dos outros botões de ação)
    fireEvent.click(primeiro)
    if (fixo) {
      await waitFor(() => expect(Number(marca.exec(dano())![1])).toBe(Number(marca.exec(antes)![1]) + fixo))
    } else {
      await waitFor(() => expect(dano()).toMatch(marca))
      expect(antes).not.toMatch(marca)
    }
    fireEvent.click(await botao('Alvo de Caça'))
    await waitFor(() => expect(dano()).toBe(antes))
  })
})
