// @vitest-environment node
// Renomes de notas da vault (Compreender Idiomas → Compreender Idioma, Pedido
// Puro → Renomado Negociador): migração central na leitura da ficha + o heal
// do Planejamento idempotente mesmo com referência ÓRFÃ (nota que sumiu).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { migrarFichaLegada, migrarRenomesDaVault, RENOMES_NOTAS } from '../src/rules/renomes-vault'
import {
  buildLevelTimeline,
  gastosRegistrados,
  pinsFaltantes,
  sanitizarRegistros,
} from '../src/rules/level-timeline'
import type { IndexManifest, VaultDoc } from '../src/data/types'

describe('migrarRenomesDaVault', () => {
  it('renomeia chaves de mapa, valores, listas e aliases de wikilink', () => {
    const fm = {
      Magias: { Lista: [{ Nome: 'ArcanaEssencial', Lista: [{ '[[Compreender Idiomas]]': 'Slot.E' }] }] },
      Tesouros: [{ '[[Compreender Idiomas|Idiomas]]': 'Tesouro.[[Colar da Eloquência]]' }],
      Pericias: { Lista: [{ Nome: 'Diplomacia', Maestria: '[[Pedido Puro]]' }] },
      Planejamento: { gastosSlots: [{ nivel: 4, tipo: 'magia', alvo: '[[Compreender Idiomas]]' }] },
    }
    const out = migrarRenomesDaVault(fm)
    const s = JSON.stringify(out)
    expect(s).not.toContain('Compreender Idiomas')
    expect(s).not.toContain('Pedido Puro')
    expect(s).toContain('"[[Compreender Idioma]]":"Slot.E"')
    expect(s).toContain('"[[Compreender Idioma|Idiomas]]":"Tesouro.[[Colar da Eloquência]]"')
    expect(s).toContain('"Maestria":"[[Renomado Negociador]]"')
    expect(s).toContain('"alvo":"[[Compreender Idioma]]"')
  })
  it('Essências Mestre renomeadas (2026-12-22): o slot gasto e a magia assada acompanham', () => {
    const fm = {
      Habilidades: { Lista: [{ '[[Essência do Sol]]': 'Slot.M' }, { '[[Essência do Metal]]': 'Slot.M' }] },
      Magias: { Lista: [{ Nome: 'Anima', Lista: [{ '[[Furacão Repulsivo]]': 'Regra.[[Essência do Furacão]]' }] }] },
      Planejamento: { gastosSlots: [{ nivel: 7, tipo: 'magia', contexto: 'Anima', alvo: '[[Essência do Sol]]' }] },
    }
    expect(migrarRenomesDaVault(fm)).toEqual({
      Habilidades: { Lista: [{ '[[Essência da Ignição]]': 'Slot.M' }, { '[[Essência das Dunas]]': 'Slot.M' }] },
      Magias: { Lista: [{ Nome: 'Anima', Lista: [{ '[[Turbilhão]]': 'Regra.[[Essência do Furacão]]' }] }] },
      Planejamento: { gastosSlots: [{ nivel: 7, tipo: 'magia', contexto: 'Anima', alvo: '[[Essência da Ignição]]' }] },
    })
  })
  it('idempotente, devolve o MESMO objeto sem o que migrar, e não toca texto livre', () => {
    const limpo = { Nome: 'Pedido Puro de Fé', Bio: 'ele leu Compreender Idiomas', X: [{ '[[Luz]]': 'Slot.B' }] }
    expect(migrarRenomesDaVault(limpo)).toBe(limpo)
    const sujo = { X: [{ '[[Pedido Puro]]': 'a' }] }
    const uma = migrarRenomesDaVault(sujo)
    expect(migrarRenomesDaVault(uma)).toBe(uma)
  })
  it('a tabela nunca tem o nome novo como chave (idempotência por construção)', () => {
    for (const novo of Object.values(RENOMES_NOTAS)) expect(RENOMES_NOTAS[novo]).toBeUndefined()
  })
})

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
// snapshot (2026-12) do Pind com a magia em Slot.E + Tesouro do Colar e vários
// Slot.B: com a nota órfã o pool Essencial E libera e um B transborda pra ele
const fixtura = path.join(appDir, 'tests/fixtures/pind-bund-orfa-2026-12.json')
const temVault = fs.existsSync(path.join(vaultDataDir, 'index.json'))

describe.skipIf(!temVault)('Pind Bund (ficha real antiga) com a nota renomeada/órfã', () => {
  const catalog = temVault
    ? buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
    : (null as never)
  const load = async (id: string): Promise<VaultDoc> =>
    JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc
  const fmOriginal = (JSON.parse(fs.readFileSync(fixtura, 'utf8')) as VaultDoc).frontmatter as Record<string, unknown>

  /** seed → rebuild → heal; devolve se o 2º heal reescreveria. */
  async function cicloMudou(fm: Record<string, unknown>) {
    const nivel = Number(fm['Nível'] ?? fm['Nivel']) || 1
    const cards = await buildLevelTimeline(fm, catalog, load)
    const { registros: sane } = sanitizarRegistros(cards, gastosRegistrados(fm), nivel)
    const semeados = [...sane, ...pinsFaltantes(cards, sane)]
    const fm2 = {
      ...fm,
      Planejamento: { ...((fm['Planejamento'] as Record<string, unknown>) ?? {}), gastosSlots: semeados },
    }
    const cards2 = await buildLevelTimeline(fm2, catalog, load)
    return {
      pins2: pinsFaltantes(cards2, semeados),
      heal2: sanitizarRegistros(cards2, semeados, nivel),
      semeados,
    }
  }

  it('REFERÊNCIA ÓRFÃ sintética (nota inexistente): heal idempotente e a ficha não perde a entrada', async () => {
    const orfa = JSON.parse(JSON.stringify(fmOriginal).replaceAll('Compreender Idiomas', 'Nota Que Nunca Existiu'))
    const { pins2, heal2, semeados } = await cicloMudou(orfa)
    expect(pins2).toHaveLength(0)
    expect(heal2.mudou).toBe(false)
    expect(JSON.stringify(orfa)).toContain('Nota Que Nunca Existiu') // nada apagado em silêncio
    expect(semeados.length).toBeGreaterThan(0)
  })

  it('ficha antiga (nome velho) lida pela migração: resolve no catálogo e o ciclo é idempotente', async () => {
    const migrada = migrarFichaLegada(fmOriginal)
    expect(JSON.stringify(migrada)).not.toContain('Compreender Idiomas')
    const { pins2, heal2 } = await cicloMudou(migrada)
    expect(pins2).toHaveLength(0)
    expect(heal2.mudou).toBe(false)
    // sem migrar (o build migra por dentro): idêntico
    const cru = await cicloMudou(fmOriginal)
    expect(cru.heal2.mudou).toBe(false)
  })
})
