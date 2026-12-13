// @vitest-environment jsdom
// Propriedade `Força X` (nota Regras/Propriedades/Força X): abaixo do valor, a
// arma penaliza. Exceções ditas em outras notas: Estratagema (Combatente), Arma
// Monástica e Corpo em Sintonia (Vento).
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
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
import { penalidadeDeForca } from '../src/interativa/forca-arma'
import type { IndexManifest } from '../src/data/types'

const fmCom = (forca: number, extra: Record<string, unknown> = {}, armadura = '[[Sem Armadura]]') => ({
  Nível: 3,
  Atributos: { Principal: 'INT', FOR: forca, AGI: 2, INT: 3, PRE: 0 },
  Habilidades: { Lista: [] },
  Tecnicas: { Lista: [] },
  Inventario: { Armadura: { Nome: armadura } },
  ...extra,
})
const tem = (campo: 'Habilidades' | 'Tecnicas', nome: string) => ({ [campo]: { Lista: [{ [`[[${nome}]]`]: 'Manual' }] } })
const arma = (nome: string, grupo: string, ...propriedades: string[]) => ({ nome, grupo, propriedades })
const bastarda = arma('Espada Bastarda', 'cac-marcial', 'Força 3', 'Duas-mãos')
const arco = arma('Arco de Guerra', 'd-marcial', 'Alcance 15', 'Força 2')

describe('penalidade de Força', () => {
  it('corpo a corpo: −1 no ataque e no dano por ponto que falta', () => {
    expect(penalidadeDeForca(fmCom(1), bastarda)).toEqual({ ataque: -2, dano: -2, alcance: 0, requisito: 3, forca: 1 })
    expect(penalidadeDeForca(fmCom(3), bastarda)).toBeNull()
  })

  it('distância sem Recarga: −2 no dano e −5 no alcance por ponto; o ataque não muda', () => {
    expect(penalidadeDeForca(fmCom(1), arco)).toMatchObject({ ataque: 0, dano: -2, alcance: -5 })
  })

  it('distância com Recarga: não mexe em número', () => {
    expect(penalidadeDeForca(fmCom(0), arma('Besta Pesada', 'd-simples', 'Força 3', 'Recarga 2'))).toBeNull()
  })

  it('arma sem a propriedade nunca penaliza, nem com FOR negativa', () => {
    expect(penalidadeDeForca(fmCom(-1), arma('Adaga', 'cac-simples', 'Precisa'))).toBeNull()
  })

  it('Combatente conta a FOR 1 maior só nas armas da lista', () => {
    const fm = fmCom(1, tem('Habilidades', 'Estratagema (Combatente)'))
    expect(penalidadeDeForca(fm, arma('Alabarda', 'cac-marcial', 'Força 3'))).toMatchObject({ ataque: -1, forca: 2 })
    expect(penalidadeDeForca(fm, bastarda)).toMatchObject({ ataque: -2 })
  })

  it('Arma Monástica: bordão pede Força 1 com uma mão e 2 com duas', () => {
    const fm = fmCom(1, tem('Tecnicas', 'Arma Monástica'))
    const bordao = arma('Bordão', 'cac-simples', 'Força 3', 'Duas-mãos')
    expect(penalidadeDeForca(fm, bordao)).toBeNull()
    expect(penalidadeDeForca(fm, { ...bordao, duasMaos: true })).toMatchObject({ ataque: -1, requisito: 2 })
  })

  it('Corpo em Sintonia (Vento) tira a Força de espadas e arcos — só sem armadura', () => {
    const vento = tem('Habilidades', 'Corpo em Sintonia (Vento)')
    expect(penalidadeDeForca(fmCom(0, vento), bastarda)).toBeNull()
    expect(penalidadeDeForca(fmCom(0, vento), arco)).toBeNull()
    expect(penalidadeDeForca(fmCom(0, vento), arma('Alabarda', 'cac-marcial', 'Força 3'))).not.toBeNull()
    expect(penalidadeDeForca(fmCom(0, vento, '[[Cota de Malha]]'), bastarda)).not.toBeNull()
  })
})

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

describe('penalidade de Força na linha da arma', () => {
  it('entra no ataque, no dano e no alcance', async () => {
    const fm = JSON.parse(
      fs.readFileSync(path.join(vaultDataDir, 'Sistema/Criaturas/Heróis/Leonel Bravolla.json'), 'utf8'),
    ).frontmatter
    const linhaFm = (nome: string) => ({ Nome: `[[${nome}]]`, Atributo: 'FOR', Bonus_Item: 0, Bonus_Especial: 0, Categoria: null, Propriedade: null, Fonte: 'Manual' })
    fm.Inventario.Armas.Lista = [linhaFm('Espada Bastarda'), linhaFm('Arco de Guerra')]
    const id = createLocalEntity('Heroi', 'Fraco', fm)
    render(
      <CatalogProvider catalog={catalog}>
        <MemoryRouter initialEntries={[heroPath(id, 'combate')]}>
          <Routes>
            <Route path="/heroi/*" element={<FichaPage />} />
          </Routes>
        </MemoryRouter>
      </CatalogProvider>,
    )
    const linha = (n: string) => document.querySelector(`[data-ataque="${n}"]`)?.textContent ?? ''
    // FOR 1 numa arma Força 3: +1 vira −1 e o d8+4 vira d8+2
    await waitFor(() => expect(linha('Espada Bastarda')).toMatch(/-1⚔️ 1d8\+2/), { timeout: 8000 })
    // arco Força 2: alcance 15 → 10
    expect(linha('Arco de Guerra')).toContain('Alcance 10')
  })
})
