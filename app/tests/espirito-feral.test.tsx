// @vitest-environment jsdom
// Espírito Feral do Xamã (nota Tradição Druídica (Xamã)): invocação na aba de
// Invocações, com a forma escolhida; números pela INT e proficiência druídica;
// o dano sai da EH do Xamã.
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
import { atordoadoDoExcesso } from '../src/interativa/espirito-feral'
import { EspiritoNoRoster } from '../src/components/ficha/EspiritoFeral'
import { useHeroRefs } from '../src/components/ficha/useHeroRefs'
import { useInterativaCtx } from '../src/interativa/useInterativaCtx'
import { invocacoesAtivas } from '../src/interativa/invocacao'
import type { VaultDoc } from '../src/data/types'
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

/** Druida Xamã nível 3: INT 3, Ataques A, Defesa +1 de item, EH 24. */
function xama(extra: (fm: any) => void = () => {}): string {
  const fm = JSON.parse(
    fs.readFileSync(path.join(vaultDataDir, 'Sistema/Criaturas/Heróis/Leonel Bravolla.json'), 'utf8'),
  ).frontmatter
  fm.Habilidades.Lista.push({ '[[Tradição Druídica (Xamã)]]': 'Manual' })
  fm.Acoes = { Lista: [{ '[[Forma Caçadora]]': 'Manual' }, { '[[Forma Brutal]]': 'Manual' }] }
  fm.Tecnicas = { ...fm.Tecnicas, Lista: [] }
  extra(fm)
  return createLocalEntity('Heroi', 'Xamã de teste', fm)
}

async function abrirInvocacoes(id: string) {
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(id, 'combate')]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
  fireEvent.click((await screen.findAllByRole('button', { name: /MAGIAS/ }, { timeout: 8000 }))[0]!)
  fireEvent.click(await screen.findByRole('button', { name: 'INVOCAÇÕES' }, { timeout: 8000 }))
}
const criador = () => screen.findByRole('combobox', { name: 'Forma do espírito' }, { timeout: 8000 })
async function invocar(forma = 'Forma Caçadora') {
  fireEvent.change(await criador(), { target: { value: forma } })
  fireEvent.click(screen.getByRole('button', { name: 'Invocar espírito' }))
  await waitFor(() => expect(cartao()).not.toBeNull())
}
const cartao = () => document.querySelector<HTMLElement>('[data-espirito]')
const stat = (nome: string) => cartao()!.querySelector(`[data-stat="${nome}"]`)!.textContent!
const ataque = (nome: string) => cartao()!.querySelector(`[data-ataque-espirito="${nome}"]`)!.textContent!
const eh = () => Number(/MORAL(\d+) \/ 24/.exec(document.body.textContent!)![1])
function ferir(n: number) {
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Dano no espírito' }), { target: { value: String(n) } })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar dano' }))
}

describe('Espírito Feral', () => {
  it('invoca com a forma escolhida e calcula pelos números do Xamã', async () => {
    await abrirInvocacoes(xama())
    await invocar()
    // 10 + INT 3 + Adepto 2 (+1 de item na Defesa)
    expect(stat('Defesa')).toContain('16')
    // resistência da forma com a druídica; as outras um grau abaixo
    expect(stat('Evasão')).toContain('15')
    expect(stat('Vigor')).toContain('13')
    expect(stat('Ímpeto')).toContain('13')
    expect(stat('Movimento')).toContain('6') // 5 da forma + AGI 1
    // ataques naturais no tamanho da FOR 1, com INT + Ataques
    expect(ataque('Presas Letais')).toContain('+5')
    expect(ataque('Garras Afiadas')).toContain('+5')
    expect(cartao()!.textContent).toContain('Derrubar')
    expect(cartao()!.textContent).toContain('Abater Presa')
    // um espírito por vez
    expect(screen.queryByRole('button', { name: 'Invocar espírito' })).toBeNull()
  })

  it('o Xamã não se transforma: as armas dele continuam', async () => {
    await abrirInvocacoes(xama())
    await invocar()
    fireEvent.click(screen.getByRole('button', { name: /ATAQUES/ }))
    expect([...document.querySelectorAll<HTMLElement>('[data-ataque]')].map((e) => e.dataset.ataque)).toEqual(['Adaga'])
  })

  it('o dano sai da EH; passando do que resta, dissipa e atordoa', async () => {
    await abrirInvocacoes(xama())
    await invocar()
    ferir(5)
    await waitFor(() => expect(eh()).toBe(19))
    ferir(30) // excedente 11, de 4 em 4 no nível 3
    await waitFor(() => expect(cartao()).toBeNull())
    expect(eh()).toBe(0)
    expect(document.body.textContent).toContain('Atordoado 2')
    // sem EH não dá pra invocar de novo
    expect((screen.getByRole('button', { name: 'Invocar espírito' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('aspectos encantam o espírito; Oportunidade Feral vale sozinha', async () => {
    await abrirInvocacoes(
      xama((fm) => {
        fm.Tecnicas.Lista = [{ '[[Aspecto Colossal]]': 'Manual' }, { '[[Oportunidade Feral]]': 'Manual' }]
      }),
    )
    await invocar('Forma Brutal')
    expect(ataque('Mandíbula Afiada')).toMatch(/1d6\+3/)
    expect(ataque('Mandíbula Afiada')).toMatch(/AdO 1d6/) // Oportunidade Feral
    expect(screen.queryByRole('button', { name: /Oportunidade Feral/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Aspecto Colossal/ }))
    await waitFor(() => expect(ataque('Mandíbula Afiada')).toMatch(/1d8\+4/))
  })

  it('Espírito Feral Menor: um grau abaixo do Adepto e sem habilidades', async () => {
    await abrirInvocacoes(
      xama((fm) => {
        fm.Classe = '[[Guerreiro]]'
        fm.Habilidades.Lista = [{ '[[Espírito Feral Menor]]': 'Manual' }]
        fm.Acoes = { Lista: [{ '[[Forma Brutal Menor]]': 'Manual' }] }
      }),
    )
    await invocar('Forma Brutal Menor')
    expect(cartao()!.textContent).not.toContain('Esmagar Presa')
    // Vigor é a resistência da forma (Adepto); as outras ficam sem proficiência
    expect(Number(/\d+/.exec(stat('Vigor'))![0]) - Number(/\d+/.exec(stat('Ímpeto'))![0])).toBe(2)
  })
})

describe('Atordoado pelo excesso de dano', () => {
  it('4 por aplicação (6 no 4º nível, 8 no 7º), no máximo 3', () => {
    expect([atordoadoDoExcesso(3, 1), atordoadoDoExcesso(11, 3), atordoadoDoExcesso(11, 4), atordoadoDoExcesso(16, 7), atordoadoDoExcesso(99, 1)]).toEqual([0, 2, 1, 2, 3])
  })
})

describe('Espírito Feral no painel do mestre', () => {
  it('a forma vai junto no estado publicado e o mestre vê os números', async () => {
    const ativas = invocacoesAtivas({
      Interativa: { Invocacoes_Ativas: { 'Espírito Feral': [{ id: 'e#1', forma: 'Forma Caçadora' }] } },
    })
    expect(ativas['Espírito Feral']![0]!.forma).toBe('Forma Caçadora')

    const fm = JSON.parse(
      fs.readFileSync(path.join(vaultDataDir, 'Sistema/Criaturas/Heróis/Leonel Bravolla.json'), 'utf8'),
    ).frontmatter
    fm.Habilidades.Lista.push({ '[[Tradição Druídica (Xamã)]]': 'Manual' })
    fm.Acoes = { Lista: [{ '[[Forma Caçadora]]': 'Manual' }] }
    const doc = { id: 'sala:xama', path: '', basename: 'Xamã', type: 'Heroi', frontmatter: fm, inlineFields: {}, body: '' } as unknown as VaultDoc
    function NoRoster() {
      const inter = useInterativaCtx(doc, useHeroRefs(doc))
      return <EspiritoNoRoster doc={doc} forma="Forma Caçadora" inter={inter} />
    }
    render(
      <CatalogProvider catalog={catalog}>
        <NoRoster />
      </CatalogProvider>,
    )
    await waitFor(
      () => expect(document.querySelector('[data-espirito-roster]')?.textContent).toMatch(/Presas Letais \+5/),
      { timeout: 8000 },
    )
  })
})
