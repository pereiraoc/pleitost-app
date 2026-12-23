// @vitest-environment jsdom
// A nota [[Essências Elementais]] traz o Ciclo Elemental como <svg> cru (é o que
// o Obsidian desenha); o app não interpreta HTML e mostrava o código como texto.
// No lugar dele entra o CÍRCULO DAS ESSÊNCIAS em consulta: tudo preenchido e
// cada essência abre a própria nota.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { MarkdownBody } from '../src/markdown/MarkdownBody'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const abrir = vi.hoisted(() => vi.fn())
vi.mock('../src/data/detail-context', async (orig) => ({
  ...(await orig<typeof import('../src/data/detail-context')>()),
  useDetail: () => ({ open: abrir }),
}))

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
const HUB = 'Sistema/Criação de Personagem/Habilidades/Essências Elementais/Essências Elementais'
const hub = JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${HUB}.json`), 'utf8')) as VaultDoc

beforeAll(() => {
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = path.join(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})
afterEach(cleanup)

const renderHub = () =>
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <MarkdownBody doc={hub} hideLeadingTitle context="sem-embeds" />
      </MemoryRouter>
    </CatalogProvider>,
  )

const nos = (c: HTMLElement) => [...c.querySelectorAll<SVGGElement>('[data-roda-no]')]

describe('Ciclo Elemental no compêndio', () => {
  it('desenha o círculo completo no lugar do código do <svg>', async () => {
    const { container } = renderHub()
    expect(container.textContent).not.toMatch(/xmlns|marker-start|<circle/)
    await waitFor(() => expect(nos(container).filter((n) => n.dataset.rodaNo!.startsWith('M:')).length).toBeGreaterThanOrEqual(12), {
      timeout: 8000,
    })
    const por = (t: string) => nos(container).filter((n) => n.dataset.rodaNo!.startsWith(`${t}:Essência `))
    // 12 do ciclo em Adepta e Experiente, todas preenchidas
    expect(por('A').filter((n) => n.dataset.rodaEstado === 'tem').length).toBeGreaterThanOrEqual(13)
    expect(por('E').filter((n) => n.dataset.rodaEstado === 'tem').length).toBe(12)
    // nada de ficha: sem slots, sem sintonia, sem inválida
    expect(container.querySelector('[data-roda-contador]')).toBeNull()
    expect(container.querySelector('[data-roda-invalidas]')).toBeNull()
    expect(container.textContent).not.toMatch(/SINTONIA|ESCOLHIDA/)
  })

  // Desenho original (Rascunhos de Essências Mestre, Tier 3): as Mestre são
  // bolas do tamanho das Adeptas, com o nome dentro, ligadas ao colchete das
  // duas Experientes por um "+" e uma seta.
  it('anel Mestre: bolas do tamanho das Adeptas, nome dentro, nada se sobrepõe', async () => {
    const { container } = renderHub()
    const mestres = () => nos(container).filter((n) => /^M:Essência d[aeo]s? /.test(n.dataset.rodaNo!) && n.dataset.rodaMestre)
    await waitFor(() => expect(mestres()).toHaveLength(12), { timeout: 8000 })
    const disco = (n: SVGGElement) => {
      const c = n.querySelector('[data-roda-disco]')!
      return { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')), r: Number(c.getAttribute('r')) }
    }
    const adeptas = nos(container).filter((n) => /^A:/.test(n.dataset.rodaNo!) && n.querySelector('[data-roda-disco]'))
    expect(adeptas).toHaveLength(12)
    for (const m of mestres()) {
      expect(disco(m).r).toBe(disco(adeptas[0]!).r)
      expect(m.querySelector('text')?.textContent?.length).toBeGreaterThan(3)
    }
    expect(container.querySelectorAll('[data-roda-colchete]')).toHaveLength(12)
    const todos = nos(container).filter((n) => n.querySelector('[data-roda-disco]')).map(disco)
    for (const [i, a] of todos.entries())
      for (const b of todos.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)
  })

  it('clicar numa essência abre a nota dela', async () => {
    const { container } = renderHub()
    const no = () => container.querySelector('[data-roda-no="E:Essência Flamejante"]')
    await waitFor(() => expect(no()?.getAttribute('data-roda-estado')).toBe('tem'), { timeout: 8000 })
    fireEvent.click(no()!)
    expect(abrir).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'doc', id: expect.stringMatching(/Essência Flamejante Experiente$/) }),
    )
  })
})
