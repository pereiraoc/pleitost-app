// @vitest-environment jsdom
// Círculo das Essências por nível no Planejamento (2026-10-25).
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
import {
  createLocalEntity,
  getLocalEntity,
  emptyHeroFrontmatter,
  setLocalEntityFm,
  __resetLocalStoreForTests,
} from '../src/data/local-entities'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(
  fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8'),
) as IndexManifest
const catalog = buildCatalog(manifest)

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
  __resetLocalStoreForTests()
})
afterEach(cleanup)

const bardoFm = (nivel: number) => ({
  ...(emptyHeroFrontmatter() as Record<string, unknown>),
  Classe: '[[Bardo]]',
  'Nível': nivel,
  Atributos: { FOR: 1, AGI: 2, INT: 3, PRE: 4 },
})

function renderBiografia(id: string) {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(id, 'perfil')]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
}

async function abrirPlanejamento() {
  fireEvent.click(await screen.findByText('PLANEJAMENTO'))
  await waitFor(() => expect(document.querySelector('[data-nivel="1"]')).toBeTruthy(), {
    timeout: 20000,
  })
}


const regsDe = (id: string) =>
  ((((getLocalEntity(id)!.frontmatter as Record<string, unknown>)['Planejamento'] as Record<string, unknown>)?.['gastosSlots'] ??
    []) as Array<Record<string, unknown>>)
const habDe = (id: string) => JSON.stringify((getLocalEntity(id)!.frontmatter as Record<string, any>)['Habilidades']?.['Lista'] ?? [])

describe('Planejamento: Círculo das Essências no nível', () => {
  it('escolhe a essência no N2 pelo Círculo do card; sobe pro N2 e ela vira gasto real', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Animista Plano', {
      ...(emptyHeroFrontmatter() as Record<string, unknown>),
      Classe: '[[Animista]]',
      Sintonia: '[[Traço Elemental do Fogo]]',
      'Nível': 1,
      Atributos: { Principal: 'PRE', FOR: 0, AGI: 1, INT: 2, PRE: 3 },
    })
    renderBiografia(id)
    await abrirPlanejamento()
    const card2 = document.querySelector('[data-nivel="2"]') as HTMLElement
    const botao = [...card2.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))
    expect(botao, 'botão de magias no N2').toBeTruthy()
    fireEvent.click(botao!)
    // o Círculo do N2: a pura acesa (de antes), 1 slot A do nível
    const no = (k: string) => document.querySelector(`[data-roda-essencias] [data-roda-no="${k}"]`)
    await waitFor(() => expect(no('A:Essência Flamejante')?.getAttribute('data-roda-estado')).toBe('tem'), { timeout: 15000 })
    expect(document.querySelector('[data-roda-contador="A"]')?.textContent).toContain('0/1')
    expect(no('A:Essência Explosiva')?.getAttribute('data-roda-estado')).toBe('livre')
    fireEvent.click(no('A:Essência Explosiva')!)
    await waitFor(() =>
      expect(regsDe(id)).toContainEqual(
        expect.objectContaining({ nivel: 2, tipo: 'magia', rank: 'A', alvo: '[[Essência Explosiva Adepta]]' }),
      ),
    )
    // nível futuro: só plano
    expect(habDe(id)).not.toContain('Essência Explosiva')
    await waitFor(() => expect(no('A:Essência Explosiva')?.getAttribute('data-roda-estado')).toBe('tem'))
    expect(document.querySelector('[data-roda-contador="A"]')?.textContent).toContain('1/1')
    fireEvent.click(screen.getByLabelText('Fechar editor'))
    // sobe pro N2: o sync materializa o gasto
    setLocalEntityFm(id, 'Nível', 2)
    await waitFor(() => expect(habDe(id)).toContain('{"[[Essência Explosiva Adepta]]":"Slot.A"}'), { timeout: 20000 })
  })

  it('desfaz a essência planejada clicando de novo no Círculo do nível', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Animista Plano 2', {
      ...(emptyHeroFrontmatter() as Record<string, unknown>),
      Classe: '[[Animista]]',
      Sintonia: '[[Traço Elemental do Fogo]]',
      'Nível': 1,
      Atributos: { Principal: 'PRE', FOR: 0, AGI: 1, INT: 2, PRE: 3 },
      Planejamento: {
        gastosSlots: [{ nivel: 3, tipo: 'magia', rank: 'A', alvo: '[[Essência Incendiária Adepta]]', contexto: 'Anima' }],
        nivelSincronizado: 1,
      },
    })
    renderBiografia(id)
    await abrirPlanejamento()
    const card3 = document.querySelector('[data-nivel="3"]') as HTMLElement
    fireEvent.click([...card3.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))!)
    const no = (k: string) => document.querySelector(`[data-roda-essencias] [data-roda-no="${k}"]`)
    await waitFor(() => expect(no('A:Essência Incendiária')?.getAttribute('data-roda-estado')).toBe('tem'), { timeout: 15000 })
    fireEvent.click(no('A:Essência Incendiária')!)
    await waitFor(() => expect(regsDe(id).some((r) => String(r['alvo']).includes('Incendiária'))).toBe(false))
  })

  // SLOTS POR ESCOLA (report do Simões): Druida Xamã com Truque Mágico
  // planejado no N4 — o card oferece as Essenciais Básicas, nenhuma Anima.
  it('Druida + Truque Mágico no N4: só Essenciais Básicas, e a compra mora na Arcana Branca', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Druida Truqueiro', {
      ...(emptyHeroFrontmatter() as Record<string, unknown>),
      Classe: '[[Druida|Druida Xamã]]',
      Sintonia: '[[Traço Elemental do Fogo]]',
      'Nível': 3,
      Atributos: { Principal: 'INT', FOR: 0, AGI: 1, INT: 3, PRE: 2 },
      Habilidades: {
        Lista: [
          { '[[Círculo do Sol (Fogo e Terra)]]': 'Escolha.[[Círculo Druídico]]' },
          { '[[Tradição Druídica (Xamã)]]': 'Escolha.[[Tradição Druídica]]' },
        ],
        Especiais: [],
      },
      Pericias: {
        Lista: [
          { Nome: 'Arcana', Atributo: 'INT', Proficiencia: 'E', Bonus_Item: 0, Bonus_Especial: 0, Incrementos: [{ A: 'Slot.A' }, { E: 'Slot.E' }] },
        ],
      },
      Planejamento: {
        gastosSlots: [{ nivel: 4, tipo: 'especialidade', alvo: '[[Truque Mágico]]', contexto: 'Arcana' }],
        nivelSincronizado: 3,
      },
    })
    renderBiografia(id)
    await abrirPlanejamento()
    const card4 = document.querySelector('[data-nivel="4"]') as HTMLElement
    const botao = [...card4.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))
    expect(botao, 'botão de magias no N4').toBeTruthy()
    fireEvent.click(botao!)
    const aprender = (n: string) => document.querySelector(`button[aria-label="Aprender ${n}"]`) as HTMLElement | null
    await waitFor(() => expect(aprender('Mão Mágica')).toBeTruthy(), { timeout: 15000 })
    // nenhuma magia Anima avulsa, nem Círculo neste nível
    expect(aprender('Raio Flamejante')).toBeNull()
    expect(document.querySelector('[data-roda-essencias]')).toBeNull()
    fireEvent.click(aprender('Mão Mágica')!)
    await waitFor(() =>
      expect(regsDe(id)).toContainEqual(
        expect.objectContaining({ nivel: 4, tipo: 'magia', rank: 'B', alvo: '[[Mão Mágica]]', contexto: 'Arcana Branca' }),
      ),
    )
  })
})

// FICHA ADIANTADA (Inri Prismo, 2026-12-22): Experientes gravadas num herói de
// Nível 1 (que não tem slot Experiente). No N5 o slot estava livre, mas o nó
// contava como "já tem" e o clique só abria a nota.
describe('Planejamento: gasto gravado num nível sem slot', () => {
  const adiantado = () =>
    structuredClone(
      JSON.parse(fs.readFileSync(path.join(appDir, 'tests/fixtures/heroes/heroi-adiantado-animista.json'), 'utf8')).frontmatter,
    ) as Record<string, unknown>
  const no = (k: string) => document.querySelector(`[data-roda-essencias] [data-roda-no="${k}"]`)
  const estado = (k: string) => no(k)?.getAttribute('data-roda-estado')
  async function abrirMagias(nivel: number) {
    const card = document.querySelector(`[data-nivel="${nivel}"]`) as HTMLElement
    fireEvent.click([...card.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))!)
    await waitFor(() => expect(document.querySelector('[data-roda-essencias]')).toBeTruthy(), { timeout: 15000 })
  }

  it('o slot livre do N5 paga a Incendiária Experiente; subir de nível a devolve pra ficha', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Adiantado', adiantado())
    renderBiografia(id)
    await abrirPlanejamento()
    await abrirMagias(5)
    await waitFor(() => expect(estado('E:Essência Incendiária')).toBe('livre'), { timeout: 15000 })
    fireEvent.click(no('E:Essência Incendiária')!)
    await waitFor(() => {
      expect(regsDe(id).filter((r) => r['alvo'] === '[[Essência Incendiária Experiente]]')).toEqual([
        expect.objectContaining({ nivel: 5, rank: 'E' }),
      ])
      expect(habDe(id)).not.toContain('Essência Incendiária Experiente')
    })
    await waitFor(() => expect(estado('E:Essência Incendiária')).toBe('tem'))
    expect(document.querySelector('[data-roda-contador="E"]')?.textContent).toContain('1/1')
    fireEvent.click(screen.getByLabelText('Fechar editor'))
    setLocalEntityFm(id, 'Nível', 5)
    await waitFor(() => expect(habDe(id)).toContain('{"[[Essência Incendiária Experiente]]":"Slot.E"}'), { timeout: 20000 })
  })

  it('magia avulsa gravada sem slot também se paga no nível que tem o slot', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Adiantado 3', adiantado())
    renderBiografia(id)
    await abrirPlanejamento()
    await abrirMagias(7)
    const aprender = () => document.querySelector('button[aria-label="Aprender Heroísmo (secundária)"]') as HTMLButtonElement | null
    await waitFor(() => expect(aprender()).toBeTruthy(), { timeout: 15000 })
    fireEvent.click(aprender()!)
    await waitFor(() => {
      expect(regsDe(id).filter((r) => r['alvo'] === '[[Heroísmo]]')).toEqual([expect.objectContaining({ nivel: 7, sec: true })])
      expect(JSON.stringify((getLocalEntity(id)!.frontmatter as Record<string, any>)['Magias'])).not.toContain('Heroísmo')
    })
  })

  it('a inválida se desfaz pelo Círculo de qualquer nível, como o aviso manda', { timeout: 60000 }, async () => {
    const id = createLocalEntity('Heroi', 'Adiantado 2', adiantado())
    renderBiografia(id)
    await abrirPlanejamento()
    await abrirMagias(5)
    await waitFor(() => expect(estado('E:Essência Mineral')).toBe('tem'), { timeout: 15000 })
    fireEvent.click(no('E:Essência Mineral')!)
    await waitFor(() => {
      expect(habDe(id)).not.toContain('Essência Mineral Experiente')
      expect(regsDe(id).some((r) => r['alvo'] === '[[Essência Mineral Experiente]]')).toBe(false)
    })
  })
})

// Inri Prismo, 2026-12-22: o plano guardava magias Anima AVULSAS do sistema
// antigo (hoje o slot da Anima só compra essência). A Básica do N5 cobria-se
// com o slot Experiente do nível, e o heal devolvia a essência pro N6 segundos
// depois do clique.
it('magia Anima avulsa antiga no plano não ocupa slot de essência: a escolha do N5 fica', { timeout: 60000 }, async () => {
  const id = createLocalEntity('Heroi', 'Plano antigo', {
    ...(emptyHeroFrontmatter() as Record<string, unknown>),
    Classe: '[[Animista]]',
    Sintonia: '[[Traço Elemental do Fogo]]',
    'Nível': 1,
    Atributos: { Principal: 'PRE', FOR: 0, AGI: 1, INT: 2, PRE: 3 },
    Habilidades: { Lista: [{ '[[Essência Incendiária Adepta]]': 'Slot.A' }], Especiais: [] },
    Planejamento: {
      gastosSlots: [
        { nivel: 5, tipo: 'magia', rank: 'B', alvo: "[[Atadura d'Água]]", contexto: 'Anima' },
        { nivel: 4, tipo: 'magia', rank: 'E', alvo: '[[Essência Flamejante Experiente]]', contexto: 'Anima' },
      ],
      nivelSincronizado: 1,
    },
  })
  renderBiografia(id)
  await abrirPlanejamento()
  const card = document.querySelector('[data-nivel="5"]') as HTMLElement
  fireEvent.click([...card.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))!)
  const no = () => document.querySelector('[data-roda-essencias] [data-roda-no="E:Essência Incendiária"]')
  await waitFor(() => expect(no()?.getAttribute('data-roda-estado')).toBe('livre'), { timeout: 15000 })
  fireEvent.click(no()!)
  // espera o rebuild + heal: a escolha não pode ser empurrada de nível
  await new Promise((ok) => setTimeout(ok, 2500))
  expect(regsDe(id).filter((r) => r['alvo'] === '[[Essência Incendiária Experiente]]').map((r) => r['nivel'])).toEqual([5])
  expect(no()?.getAttribute('data-roda-estado')).toBe('tem')
})

it('Treinamento de Animista: a pura já vem, e o slot do N4 escolhe entre as outras duas do elemento', { timeout: 60000 }, async () => {
  const id = createLocalEntity('Heroi', 'Guerreiro Elemental', {
    ...(emptyHeroFrontmatter() as Record<string, unknown>),
    Classe: '[[Guerreiro]]',
    Sintonia: '[[Traço Elemental do Fogo]]',
    'Nível': 4,
    Atributos: { Principal: 'FOR', FOR: 3, AGI: 1, INT: 0, PRE: 2 },
    Tecnicas: { Lista: [{ '[[Treinamento de Classe Secundária]]': 'Slot.A' }] },
    Habilidades: { Lista: [{ '[[Treinamento de Animista]]': 'Escolha.[[Treinamento de Classe Secundária]]' }], Especiais: [] },
  })
  renderBiografia(id)
  await abrirPlanejamento()
  const no = (k: string) => document.querySelector(`[data-roda-essencias] [data-roda-no="A:Essência ${k}"]`)
  const cards = () => [...document.querySelectorAll('[data-nivel]')]
  const chip = (c: Element) => [...c.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('MAGIAS'))
  await waitFor(() => expect(cards().some(chip)).toBe(true), { timeout: 15000 })
  // nada a escolher antes do nível 4 (o 7 é a Experiente)
  expect(cards().filter(chip).map((c) => c.getAttribute('data-nivel'))).toEqual(['4', '7'])
  fireEvent.click(chip(cards().find(chip)!)!)
  await waitFor(() => expect(no('Flamejante')?.getAttribute('data-roda-estado')).toBe('tem'), { timeout: 15000 })
  expect(no('Incendiária')?.getAttribute('data-roda-estado')).toBe('livre')
  expect(no('Explosiva')?.getAttribute('data-roda-estado')).toBe('livre')
  expect(no('Sísmica')?.getAttribute('data-roda-estado')).toBe('fechado')
})
