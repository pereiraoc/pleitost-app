// @vitest-environment node
// Pulseira da Potência: bônus de item nos ataques DESARMADOS. Pelo autor das
// regras: o Ataque Desarmado, as armas naturais (guardião ou espírito do xamã)
// e as armas especiais da Arte Marcial (as que não ocupam mão). Arma Monástica
// e Corpo em Sintonia (Vento) liberam TÉCNICAS de desarmado, não o bônus.
import { beforeAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { projectHeroRules } from '../src/rules/useHeroRules'
import { loadDoc } from '../src/data/useDoc'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)

beforeAll(() => {
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = path.join(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})

const linha = (nome: string) => ({ Nome: `[[${nome}]]`, Atributo: 'FOR', Bonus_Item: 0, Bonus_Especial: 0, Categoria: null, Propriedade: null, Fonte: 'Manual' })

async function bonus(tesouros: string[]) {
  const fm = {
    categoria: 'Criatura',
    subcategoria: 'Heroi',
    Nível: 7,
    Classe: '[[Monge]]',
    Atributos: { Principal: 'FOR', FOR: 3, AGI: 2, INT: 1, PRE: 0 },
    Habilidades: { Lista: [] },
    Tecnicas: { Lista: [] },
    Acoes: { Lista: [] },
    Ataques: { Proficiencia: 'A', Lista: [linha('Presas'), linha('Garra de Tigre'), linha('Cauda de Dragão')] },
    Inventario: { Tesouros: tesouros, Armas: { Lista: [linha('Ataque Desarmado'), linha('Bordão'), linha('Espada Longa')] } },
    Pericias: { Slots: { A: 0, E: 0, M: 0 }, Lista: [] },
    Magias: { Slots: {}, Lista: [] },
    Vida: { Vitalidade: 0, Moral: 0 },
  }
  const { projection } = await projectHeroRules(fm as never, catalog, loadDoc)
  const d = projection.derivedFm as Record<string, any>
  const linhas = [...d.Ataques.Lista, ...d.Inventario.Armas.Lista] as Array<Record<string, unknown>>
  return Object.fromEntries(
    linhas.map((l) => [String(l['Nome']).replace(/^\[\[|\]\]$/g, ''), Number(l['Bonus_Item'])]),
  )
}

describe('Pulseira da Potência nos ataques desarmados', () => {
  it('vale em desarmado, armas naturais e especiais; não em bordão nem espada', async () => {
    expect(await bonus(['[[Pulseira da Potência|Pulseira da Potência (Mestre)]]'])).toMatchObject({
      Presas: 3,
      'Garra de Tigre': 3,
      'Cauda de Dragão': 3,
      'Ataque Desarmado': 3,
      Bordão: 0,
      'Espada Longa': 0,
    })
  }, 60000)

  it('sem a pulseira nada muda', async () => {
    expect(await bonus([])).toMatchObject({ Presas: 0, 'Ataque Desarmado': 0 })
  }, 60000)
})
