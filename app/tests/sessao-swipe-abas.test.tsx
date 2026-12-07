// @vitest-environment jsdom
// #607 — as abas da SESSÃO trocam arrastando para o lado (o desenho faz isso;
// o app só tinha a animação do trilho). No celular a sessão mora no painel
// direito, que fecha arrastando pra direita: com aba anterior o gesto VOLTA a
// aba; só na primeira ele fecha o painel.
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { SessaoPage } from '../src/components/sessao/SessaoPage'
import { useEdgeSwipe } from '../src/components/layout/useEdgeSwipe'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import { __resetLocalStoreForTests } from '../src/data/local-entities'
import { __resetSessionStoreForTests } from '../src/data/session-store'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)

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
  __resetHeroStoreMemoryForTests()
  __resetLocalStoreForTests()
  __resetSessionStoreForTests()
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
})
afterEach(cleanup)

const fechar = vi.fn()
function PainelDireitoAberto() {
  useEdgeSwipe(
    { leftOpen: false, rightOpen: true },
    { openLeft: () => {}, closeLeft: () => {}, openRight: () => {}, closeRight: fechar },
  )
  return <SessaoPage />
}

function ponteiro(alvo: Element, type: string, x: number, y: number, pointerType = 'touch') {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }) as unknown as Record<string, unknown>
  ev.pointerId = 1
  ev.pointerType = pointerType
  act(() => void alvo.dispatchEvent(ev as unknown as Event))
}

function arrastar(alvo: Element, dx: number, dy = 0, pointerType = 'touch') {
  ponteiro(alvo, 'pointerdown', 200, 300, pointerType)
  ponteiro(alvo, 'pointerup', 200 + dx, 300 + dy, pointerType)
}

const ABAS = ['INICIATIVA', 'MURAL', 'DIÁRIO', 'DETALHES DA SESSÃO']

async function abrirSessao() {
  fechar.mockClear()
  const r = render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <PainelDireitoAberto />
      </MemoryRouter>
    </CatalogProvider>,
  )
  fireEvent.click(await screen.findByText('+ Criar'))
  await screen.findByText('FICHA DO GRUPO ↗')
  const trilho = () => r.container.querySelector('[data-track]') as HTMLElement
  const aba = () => ABAS[Number(/translateX\(-(\d+)%\)/.exec(trilho().style.transform)![1]) / 100]
  return { trilho, aba }
}

describe('#607: abas da sessão trocam ao arrastar', () => {
  it('pra esquerda avança por todas as abas e para na última', async () => {
    const { trilho, aba } = await abrirSessao()
    for (const esperada of ['MURAL', 'DIÁRIO', 'DETALHES DA SESSÃO', 'DETALHES DA SESSÃO']) {
      arrastar(trilho(), -120)
      expect(aba()).toBe(esperada)
    }
    expect(fechar).not.toHaveBeenCalled()
  })

  it('pra direita volta a aba SEM fechar o painel; na primeira, fecha o painel', async () => {
    const { trilho, aba } = await abrirSessao()
    fireEvent.click(screen.getByText('MURAL'))
    arrastar(trilho(), 120)
    expect(aba()).toBe('INICIATIVA')
    expect(fechar).not.toHaveBeenCalled()
    arrastar(trilho(), 120)
    expect(aba()).toBe('INICIATIVA')
    expect(fechar).toHaveBeenCalledTimes(1)
  })

  it('rolagem vertical, toque curto, mouse e campo de texto não trocam de aba', async () => {
    const { trilho, aba } = await abrirSessao()
    arrastar(trilho(), -80, 200)
    arrastar(trilho(), -20)
    arrastar(trilho(), -120, 0, 'mouse')
    const campo = document.createElement('input')
    trilho().appendChild(campo)
    arrastar(campo, -120)
    expect(aba()).toBe('INICIATIVA')
  })
})
