// @vitest-environment jsdom
// Render do card "Magias Secundárias" (#150 / bug #4b): aparece SOB o card de
// Magias quando a Secundária tem conteúdo (prof ≠ N / magia / slot / EM ≥ 1 —
// hasMagiasContent do plugin, tab-magias.ts:83-88) e some sem conteúdo. As
// magias das essências MENORES (via Treinamento de Animista) aparecem nele.
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { FichaPage } from '../src/components/ficha/FichaPage'
import { heroPath } from '../src/paths'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const ZUKO_ID = 'Sistema/Criaturas/Heróis/Zuko'
const STORE_KEY = `pleitost.heroEdits.${ZUKO_ID}`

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

function renderZuko(tab = 'habilidades') {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(ZUKO_ID, tab)]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
}

const OVERLAY_MULTICLASS = {
  fm: {
    'Tecnicas.Lista': [
      { '[[Expandir Magia]]': 'Slot.A' },
      { '[[Treinamento de Classe Secundária]]': 'Slot.A' },
    ],
    'Habilidades.Lista': [
      { '[[Treinamento de Animista]]': 'Escolha.01.[[Treinamento de Classe Secundária]]' },
      { '[[Essência Flamejante Menor]]': 'Escolha.01.[[Treinamento de Animista]]' },
    ],
  },
}

describe('card Magias Secundárias', () => {
  it('sem conteúdo secundário (Zuko puro), o card NÃO aparece', async () => {
    renderZuko()
    // espera o card primário assentar (rules resolvidas)…
    await screen.findByText('Magias')
    await waitFor(() => expect(screen.getAllByText('Raio Flamejante').length).toBeGreaterThan(0))
    // …e o secundário continua ausente (gate hasMagiasContent).
    expect(screen.queryByText('Magias Secundárias')).toBeNull()
  })

  it('multiclass (Treinamento de Animista + essência Menor): card aparece com as magias', async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(OVERLAY_MULTICLASS))
    renderZuko()
    expect(await screen.findByText('Magias Secundárias')).toBeTruthy()
    // Raio Flamejante da essência Menor: aparece também no card secundário
    // (Zuko já tem 1 no primário via Essência Flamejante Adepta assada).
    await waitFor(() => expect(screen.getAllByText('Raio Flamejante').length).toBeGreaterThanOrEqual(2))
  })

  it('as essências Menores do Treinamento ganham o PRÓPRIO Círculo, nos slots secundários', async () => {
    // ESSÊNCIAS POR SLOT (2026-10-25): o pick antigo (Escolha.01 do
    // Treinamento) migra pra Slot.A; a pura da sintonia já é concessão da
    // regra (2026-12-23) e não ocupa slot.
    window.localStorage.setItem(STORE_KEY, JSON.stringify(OVERLAY_MULTICLASS))
    renderZuko()
    await screen.findByText('Magias Secundárias')
    await waitFor(() => expect(document.querySelectorAll('[data-roda-essencias]').length).toBe(2), { timeout: 15000 })
    const sec = document.querySelectorAll('[data-roda-essencias]')[1]!
    expect(sec.textContent).toContain('Círculo das Essências Menores')
    await waitFor(() =>
      expect(sec.querySelector('[data-roda-no="A:Essência Flamejante"]')?.getAttribute('data-roda-estado')).toBe('tem'),
    )
    expect(sec.querySelector('[data-roda-contador="A"]')?.textContent).not.toMatch(/[1-9]\/\d/)
    // a Menor não conta no Círculo principal
    const pri = document.querySelectorAll('[data-roda-essencias]')[0]!
    expect(pri.textContent).not.toContain('Menores')
  })

  // COMBATE/magias: "não ta mostrando separado o EM nem a lista de magias" —
  // barra "ENERGIA MÁGICA SECUNDÁRIA" (volátil EM_Secundaria) + lista das
  // magias secundárias abaixo da primária (espelho do plugin, recursos
  // separados que NUNCA se misturam).
  it('COMBATE: multiclass mostra EM Secundária separado + lista de magias secundárias', async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(OVERLAY_MULTICLASS))
    renderZuko('combate')
    expect(await screen.findByText('ENERGIA MÁGICA SECUNDÁRIA', undefined, { timeout: 8000 })).toBeTruthy()
    // Raio Flamejante: 1× na lista primária (assado do Zuko) + 1× na secundária
    await waitFor(() => expect(screen.getAllByText('Raio Flamejante').length).toBeGreaterThanOrEqual(2))
  })

  it('COMBATE: sem conteúdo secundário, a barra EM Secundária NÃO aparece', async () => {
    renderZuko('combate')
    await screen.findByText('ENERGIA MÁGICA')
    await waitFor(() => expect(screen.getAllByText('Raio Flamejante').length).toBeGreaterThan(0))
    expect(screen.queryByText('ENERGIA MÁGICA SECUNDÁRIA')).toBeNull()
  })

  it('COMBATE: custo de EM das Básicas é 0×emoji, não "grátis"', async () => {
    renderZuko('combate')
    await waitFor(() => expect(screen.getAllByText('Raio Flamejante').length).toBeGreaterThan(0))
    expect(screen.queryByText(/grátis/i)).toBeNull()
    expect(screen.getAllByText(/^0×/).length).toBeGreaterThan(0)
  })

  // Barra completa (pedido do usuário): "Magia <Escola> +N | Potência Mágica X
  // | Energia Mágica ◆◆ Y/Z" — tipo+mod (title de somatório), Potência com
  // fonte no valor e nota do compêndio no rótulo.
  it('COMBATE: barra mostra tipo de magia + modificador e Potência Mágica', async () => {
    renderZuko('combate')
    // Zuko: escola Anima proficiente (A) → "Magia Anima" com mod assinado
    const tipo = await screen.findByText('Magia Anima', undefined, { timeout: 8000 })
    expect(tipo).toBeTruthy()
    // modificador assinado com a prof + breakdown do plugin no hover
    // (TipHover grava data-breakdown-html — consultável sem hover)
    const mods = screen.getAllByText(/^[+-]\d+ \(A\)$/)
    const comBreakdown = mods
      .map((m) => m.closest('[data-breakdown-html]'))
      .filter(Boolean) as Element[]
    expect(comBreakdown.length).toBeGreaterThan(0)
    expect(comBreakdown[0].getAttribute('data-breakdown-html')).toContain('Ataque')
    // Potência Mágica com fonte no valor
    expect(screen.getByText('POTÊNCIA MÁGICA')).toBeTruthy()
  })
})
