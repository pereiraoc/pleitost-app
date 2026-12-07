// @vitest-environment node
// Report 2026-12-07 (Gaspar): no Planejamento, trocar a Classe Secundária
// (Guerreiro → Comandante) mantinha o ganho "via Treinamento de Guerreiro"
// (Especialização Menor em Arma + seleção Duelo) NO MESMO nível, junto do
// Comandante. Causa: o pick salvo no FM (Treinamento de Guerreiro) coexistia
// com o pick TRANSIENTE do plano em vez de ser substituído por ele.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { buildLevelTimeline } from '../src/rules/level-timeline'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const dir = path.join(path.dirname(appDir), 'vault-data')
const catalog = buildCatalog(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')) as IndexManifest)
const load = async (id: string) => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as VaultDoc

async function ganhosN3(habs: Array<Record<string, string>>, pick: string | null) {
  const fm = {
    Classe: '[[Ladino]]',
    'Nível': 1,
    Habilidades: { Lista: habs },
    Planejamento: {
      gastosSlots: [{ nivel: 3, tipo: 'tecnica', rank: 'A', alvo: '[[Treinamento de Classe Secundária]]' }],
      picks: pick ? { __esc_h_ab7d307d: pick } : {},
    },
  }
  const cards = await buildLevelTimeline(fm, catalog, load, 4)
  return Object.keys(cards[2]!.fonteDe)
}

describe('Planejamento — pick do plano SUBSTITUI o pick salvo da mesma escolha', () => {
  const salvoGuerreiro = [
    { '[[Treinamento de Guerreiro]]': 'Escolha.[[Treinamento de Classe Secundária]]' },
    { '[[Especialização Menor em Arma (Duelo)]]': 'Escolha.[[Especialização Menor em Arma]]' },
  ]
  it('salvo=Guerreiro + plano=Comandante: só Comandante concede', async () => {
    const g = await ganhosN3(salvoGuerreiro, '[[Treinamento de Comandante]]')
    expect(g).toContain('[[Comandos de Batalha]]')
    expect(g).not.toContain('[[Especialização Menor em Arma]]')
    expect(g.some((k) => k.includes('Especialização Menor em Arma'))).toBe(false)
  })
  it('sanidade: sem pick no plano, o salvo (Guerreiro) segue valendo', async () => {
    const g = await ganhosN3(salvoGuerreiro, null)
    expect(g).toContain('[[Especialização Menor em Arma]]')
    expect(g).not.toContain('[[Comandos de Batalha]]')
  })
  it('sanidade: plano=Guerreiro (igual ao salvo) mantém a Especialização', async () => {
    const g = await ganhosN3(salvoGuerreiro, '[[Treinamento de Guerreiro]]')
    expect(g).toContain('[[Especialização Menor em Arma]]')
  })
})
