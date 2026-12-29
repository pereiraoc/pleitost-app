// @vitest-environment jsdom
// Aba OBJETIVOS: só com a parte habilitada; adicionar à mão; o privado coberto.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { AnotacoesTab } from '../src/components/ficha/AnotacoesTab'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import { __resetLocalStoreForTests, createLocalEntity, emptyHeroFrontmatter, getLocalDoc } from '../src/data/local-entities'
import { setLiveSession } from '../src/data/session-repo/live-session'
import type { IndexManifest } from '../src/data/types'

const catalog = buildCatalog({ version: 1, docs: [] } as unknown as IndexManifest)

beforeEach(() => {
  window.localStorage?.clear()
  __resetHeroStoreMemoryForTests()
  __resetLocalStoreForTests()
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
})

function abrir(habilitado: boolean) {
  setLiveSession({ sessionId: 's', gmUserId: 'gm', state: { cartasObjetivo: habilitado }, characters: [], members: [], encounters: [] })
  const id = createLocalEntity('Heroi', 'Zé', emptyHeroFrontmatter())
  render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <AnotacoesTab doc={getLocalDoc(id)!} />
      </MemoryRouter>
    </CatalogProvider>,
  )
}

describe('aba OBJETIVOS', () => {
  it('some enquanto o mestre não habilita', () => {
    abrir(false)
    expect(screen.queryByText('OBJETIVOS')).toBeNull()
  })

  it('cria à mão, com o privado coberto até tocar no olho', () => {
    abrir(true)
    fireEvent.click(screen.getByText('OBJETIVOS'))
    fireEvent.click(screen.getByText('+ Novo objetivo'))
    const form = screen.getByRole('dialog', { name: 'Novo objetivo' })
    fireEvent.change(within(form).getByLabelText('NOME'), { target: { value: 'O Apostador' } })
    fireEvent.change(within(form).getByLabelText('PÚBLICO'), { target: { value: 'Ganhar uma aposta.' } })
    fireEvent.change(within(form).getByLabelText('PRIVADO'), { target: { value: 'Perder de propósito.' } })
    fireEvent.click(within(form).getByText('Salvar'))
    expect(screen.getByText('Ganhar uma aposta.')).toBeTruthy()
    expect(screen.queryByText('Perder de propósito.')).toBeNull()
    fireEvent.click(screen.getByLabelText('Ver o objetivo privado de O Apostador'))
    expect(screen.getByText('Perder de propósito.')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Esconder o objetivo privado de O Apostador'))
    expect(screen.queryByText('Perder de propósito.')).toBeNull()
  })
})
