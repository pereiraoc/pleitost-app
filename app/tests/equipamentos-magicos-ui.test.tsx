// @vitest-environment jsdom
// UI do limite de equipamentos mágicos no INVENTÁRIO: indicador "N / LIMITE",
// alerta acima do limite (não bloqueia nada), toggle ativo/inativo por item,
// tooltip com o cálculo. Fixture real: Carlos (nível 7, PRE 3 → limite 10).
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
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
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const CARLOS_ID = 'Sistema/Criaturas/Heróis/Carlos Facão de Andradas'
const STORE_KEY = `pleitost.heroEdits.${CARLOS_ID}`

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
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
  __resetHeroStoreMemoryForTests()
})
afterEach(cleanup)

const semear = (fm: Record<string, unknown>) => window.localStorage.setItem(STORE_KEY, JSON.stringify({ fm, session: {} }))
const salvo = () => JSON.parse(window.localStorage.getItem(STORE_KEY)!).fm as Record<string, any>
function renderInventario(aba = 'inventario') {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(CARLOS_ID, aba)]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
}
const contagem = (c: HTMLElement) => c.querySelector('[data-limite-contagem]')?.textContent?.replace(/\s+/g, '')
const colar = (n: number) => Array.from({ length: n }, () => '[[Anel Canário|Anel Canário (Adepto)]]')

describe('indicador do limite no inventário', () => {
  it('mostra "N / LIMITE" (nível 7 + PRE 3 = 10) sem alerta quando dentro', async () => {
    const { container } = renderInventario()
    await waitFor(() => expect(contagem(container)).toBeTruthy())
    expect(contagem(container)).toMatch(/^\d+\/10$/)
    expect(container.querySelector('[data-limite-magico]')!.getAttribute('data-limite-magico')).toBe('ok')
    expect(container.querySelector('[data-limite-alerta]')).toBeNull()
  })

  it('acima do limite: alerta com quanto passou, nada é desativado sozinho; desativar um item baixa a conta', async () => {
    // 7 tesouros do Carlos + 4 anéis iguais = vários acima de 10 com implementos/imbuição
    const base = (JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${CARLOS_ID}.json`), 'utf8')).frontmatter.Inventario.Tesouros as string[]).filter(
      (t) => !/Foco da/.test(t),
    )
    semear({ 'Inventario.Tesouros': [...base, ...colar(8)] })
    const { container } = renderInventario()
    const alerta = await waitFor(() => {
      const el = container.querySelector('[data-limite-alerta]')
      expect(el).toBeTruthy()
      return el!
    })
    expect(alerta.textContent).toMatch(/\d+ itens? acima/)
    const antes = Number(contagem(container)!.split('/')[0])
    const toggles = [...container.querySelectorAll<HTMLElement>('[data-tesouro] [data-ativo-toggle="ativo"]')]
    expect(toggles.length).toBeGreaterThan(10) // tudo segue ativo: nada foi desligado sozinho
    fireEvent.click(toggles[0]!)
    await waitFor(() => expect(Number(contagem(container)!.split('/')[0])).toBe(antes - 1))
    // persistiu como chave em Tesouros_Inativos e o card ficou marcado
    expect(salvo()['Inventario.Tesouros_Inativos']).toHaveLength(1)
    expect(container.querySelectorAll('[data-tesouro][data-inativo]').length).toBe(1)
    expect(container.querySelector('[data-tesouro][data-inativo] [data-ativo-toggle="inativo"]')!.textContent).toBe('INATIVO')
    // reativar volta a conta
    fireEvent.click(container.querySelector<HTMLElement>('[data-ativo-toggle="inativo"]')!)
    await waitFor(() => expect(Number(contagem(container)!.split('/')[0])).toBe(antes))
    expect(salvo()['Inventario.Tesouros_Inativos']).toEqual([])
  })

  it('tooltip traz a origem do limite e a lista do que conta / não conta', async () => {
    const { container } = renderInventario()
    await waitFor(() => expect(contagem(container)).toBeTruthy())
    const html = container.querySelector<HTMLElement>('[data-limite-magico] [data-breakdown-html]')!.getAttribute('data-breakdown-html')!
    expect(html).toContain('LIMITE')
    expect(html).toContain('base 7')
    expect(html).toContain('PRE 3')
    expect(html).toContain('CONTAM NO LIMITE')
    expect(html).toContain('Anel Canário')
  })

  it('imbuição da arma: alterna "efeitos em uso" ↔ "só o bônus" e conta/não conta', async () => {
    const { container } = renderInventario()
    const arma = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[data-arma] [data-ativo-toggle]')
      expect(el, 'toggle da imbuição da arma').toBeTruthy()
      return el!
    })
    const antes = Number(contagem(container)!.split('/')[0])
    expect(antes).toBeGreaterThan(0)
    expect(arma.textContent).toBe('EFEITOS EM USO')
    fireEvent.click(arma)
    await waitFor(() => expect(Number(contagem(container)!.split('/')[0])).toBe(antes - 1))
    expect(container.querySelector('[data-arma] [data-ativo-toggle]')!.textContent).toBe('SÓ O BÔNUS')
    expect(salvo()['Inventario.Armas.Lista'][0].Inativo).toBe(true)
  })
})

describe('imbuição desligada em VERMELHO (token --red), bônus numérico intacto', () => {
  const RED = 'var(--red)'
  it('inventário: pílula da imbuição e rótulo SÓ O BÔNUS ficam vermelhos; ligada não', async () => {
    const { container } = renderInventario()
    const toggle = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[data-arma] [data-ativo-toggle]')
      expect(el).toBeTruthy()
      return el!
    })
    expect(container.querySelector('[data-arma] [data-imbuicao-inativa]')).toBeNull()
    expect(toggle.style.color).not.toBe(RED)
    fireEvent.click(toggle)
    await waitFor(() => expect(container.querySelector('[data-arma] [data-imbuicao-inativa]')).toBeTruthy())
    const t2 = container.querySelector<HTMLElement>('[data-arma] [data-ativo-toggle]')!
    expect(t2.textContent).toBe('SÓ O BÔNUS')
    expect(t2.style.color).toBe(RED)
    expect(container.querySelector<HTMLElement>('[data-arma] [data-imbuicao-inativa]')!.style.border).toContain(RED)
  })

  it('combate: nome da imbuição e rótulo SÓ O BÔNUS em vermelho, usos somem, número do ataque não muda', async () => {
    const modDe = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-ataque]')!.textContent!.replace(/[^+\d-]/g, '')
    const lig = renderInventario('combate')
    await waitFor(() => expect(lig.container.querySelector('[data-ataque]')).toBeTruthy())
    expect(lig.container.querySelector('[data-so-bonus]')).toBeNull()
    expect(lig.container.querySelector('[data-ataque] [data-imbuicao-inativa]')).toBeNull()
    const antes = modDe(lig.container)
    cleanup()
    __resetHeroStoreMemoryForTests()
    const arma0 = JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${CARLOS_ID}.json`), 'utf8')).frontmatter.Inventario.Armas.Lista as any[]
    semear({ 'Inventario.Armas.Lista': arma0.map((a, i) => (i === 0 ? { ...a, Inativo: true } : a)) })
    const des = renderInventario('combate')
    await waitFor(() => expect(des.container.querySelector('[data-ataque]')).toBeTruthy())
    await waitFor(() => expect(des.container.querySelector('[data-so-bonus]')).toBeTruthy())
    expect(des.container.querySelector<HTMLElement>('[data-so-bonus]')!.style.color).toBe(RED)
    expect(des.container.querySelector<HTMLElement>('[data-ataque] [data-imbuicao-inativa]')!.style.color).toBe(RED)
    expect(des.container.querySelector('[data-ataque]')!.textContent).not.toContain('USOS')
    expect(modDe(des.container)).toBe(antes)
  })
})
