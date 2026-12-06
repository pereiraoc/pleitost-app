// @vitest-environment node
// Fichas afetadas pelas mudanças da vault (2026-12): carregam pelo MESMO caminho
// do app (migrarFichaLegada + projectHeroRules) e não podem ficar com referência
// órfã, escolha pendente nem regra rejeitada relacionada: Compreender Idiomas →
// Idioma, Pedido Puro → Renomado Negociador, Colar da Eloquência sem a magia,
// Comandante com principal INT + secundário FOR/AGI.
// Fichas vivas reais (dados de jogadores) NÃO vivem no repo: aponte
// FICHAS_VIVAS_DIR pra uma pasta com os fm_blob .json pra rodar contra elas.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { projectHeroRules } from '../src/rules/useHeroRules'
import { migrarFichaLegada } from '../src/rules/renomes-vault'
import {
  buildLevelTimeline,
  gastosRegistrados,
  pinsFaltantes,
  sanitizarRegistros,
} from '../src/rules/level-timeline'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const temVault = fs.existsSync(path.join(vaultDataDir, 'index.json'))
const heroisDir = path.join(vaultDataDir, 'Sistema/Criaturas/Heróis')

const catalog = temVault
  ? buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
  : (null as never)
const load = async (id: string): Promise<VaultDoc> =>
  JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc

const VELHOS = ['Compreender Idiomas', 'Pedido Puro', 'Tesouro.[[Colar da Eloquência]]', 'tes:Colar da Eloquência']

/** Planejamento: seed → rebuild → heal tem que ser estável (sem pin faltando nem registro a curar). */
async function planejamentoEstavel(fm: Record<string, unknown>) {
  const nivel = Number(fm['Nível'] ?? fm['Nivel']) || 1
  const cards = await buildLevelTimeline(fm, catalog, load)
  const { registros: sane } = sanitizarRegistros(cards, gastosRegistrados(fm), nivel)
  const semeados = [...sane, ...pinsFaltantes(cards, sane)]
  const fm2 = { ...fm, Planejamento: { ...((fm['Planejamento'] as Record<string, unknown>) ?? {}), gastosSlots: semeados } }
  const cards2 = await buildLevelTimeline(fm2, catalog, load)
  return pinsFaltantes(cards2, semeados).length === 0 && !sanitizarRegistros(cards2, semeados, nivel).mudou
}

async function checa(fm: Record<string, unknown>) {
  const { projection } = await projectHeroRules(fm, catalog, load)
  const pendentes = projection.habilidadeChoices.filter((c) => c.pick == null || c.source === 'none')
  return { projection, pendentes, derivado: JSON.stringify(projection.derivedFm) }
}

describe.skipIf(!temVault)('fichas congeladas afetadas', () => {
  const lerHeroi = (n: string) =>
    (JSON.parse(fs.readFileSync(path.join(heroisDir, `${n}.json`), 'utf8')) as VaultDoc).frontmatter as Record<string, unknown>

  it('Pind Bund: sem Compreender Idioma (slot E livre), sem Colar-magia, sem pendência', async () => {
    const fm = lerHeroi('Pind Bund')
    const migrado = migrarFichaLegada(fm)
    expect(migrado).toBe(fm) // o dado já foi corrigido na própria ficha: nada a migrar
    const { derivado, pendentes } = await checa(fm)
    for (const v of VELHOS) expect(derivado).not.toContain(v)
    expect(derivado).not.toContain('Compreender Idioma')
    expect(derivado).toContain('Detectar Magia') // as outras magias de tesouro seguem
    expect(pendentes.map((c) => c.label)).toEqual([])
  })

  for (const [nome, nivel] of [
    ['Assis Porenquanto', 1],
    ['Ex-Tenente Deodoro Fontesseca', 5],
  ] as const) {
    it(`${nome}: principal INT 3, secundário FOR 2, Domínio Marcial, sem pendência`, async () => {
      const fm = lerHeroi(nome)
      expect(fm['Nível']).toBe(nivel)
      const { projection, derivado, pendentes } = await checa(fm)
      const at = projection.derivedFm['Atributos'] as Record<string, unknown>
      expect(at).toMatchObject({ Principal: 'INT', INT: 3, FOR: 2, AGI: 1, PRE: 0 })
      expect(projection.principalAllowed).toEqual(['INT'])
      expect(projection.secundarioAllowed).toEqual(['FOR', 'AGI'])
      expect(derivado).toContain('Domínio Marcial')
      expect(pendentes.map((c) => c.label)).toEqual([])
    })
  }
})

// FM sintético com a forma das fichas vivas (Bardo e Animista da mesa).
const sintetica = (classe: string): Record<string, unknown> => ({
  Classe: classe,
  'Nível': 8,
  Atributos: { Principal: 'PRE', FOR: 0, AGI: 1, INT: 2, PRE: 3 },
  Magias: {
    Lista: [
      { Nome: 'Arcana Negra', Lista: [] },
      {
        Nome: 'Tesouros',
        Lista: [
          { '[[Visão no Escuro]]': 'Tesouro.[[Amplificador Audiovisual]]' },
          { '[[Compreender Idiomas]]': 'Tesouro.[[Colar da Eloquência]]' },
        ],
      },
    ],
  },
  Pericias: {
    Lista: [
      { Nome: 'Sociedades', Incrementos: [{ Bonus_Item: 'Regra.[[Colar da Eloquência]]' }] },
      { Nome: 'Diplomacia', Atributo: 'PRE', Maestria: '[[Pedido Puro]]' },
    ],
  },
  Inventario: { Tesouros: ['[[Colar da Eloquência|Colar da Eloquência (Latim) (Experiente)]]'] },
  Planejamento: { gastosSlots: [{ nivel: 8, tipo: 'maestria', alvo: '[[Pedido Puro]]', contexto: 'Diplomacia' }] },
  Interativa: { Usos_Recursos: { 'tes:Colar da Eloquência|tier:E': 1 } },
})

describe.skipIf(!temVault)('fichas vivas (FM sintético, mesma forma)', () => {
  for (const classe of ['[[Bardo]]', '[[Animista|Avatar]]']) {
    it(`${classe}: migra, perde só a magia do Colar, mantém colar+bônus, sem pendência nova`, async () => {
      const fm = sintetica(classe)
      const base = await checa(migrarFichaLegada({ ...fm, Magias: { Lista: [] }, Planejamento: undefined }))
      const { derivado, pendentes } = await checa(fm)
      for (const v of VELHOS) expect(derivado).not.toContain(v)
      expect(derivado).toContain('Renomado Negociador')
      expect(derivado).toContain('Colar da Eloquência (Latim) (Experiente)')
      expect(derivado).toContain('Regra.[[Colar da Eloquência]]')
      expect(derivado).toContain('Amplificador Audiovisual')
      expect(pendentes.map((c) => c.label)).toEqual(base.pendentes.map((c) => c.label))
    })
  }
})

const vivasDir = process.env.FICHAS_VIVAS_DIR
describe.skipIf(!temVault || !vivasDir)('fichas vivas reais (local, via FICHAS_VIVAS_DIR)', () => {
  const arquivos = vivasDir ? fs.readdirSync(vivasDir).filter((f) => f.endsWith('.json')) : []
  for (const f of arquivos) {
    it(f, async () => {
      const fm = JSON.parse(fs.readFileSync(path.join(vivasDir!, f), 'utf8')) as Record<string, unknown>
      const { derivado, pendentes } = await checa(fm)
      for (const v of VELHOS) expect(derivado).not.toContain(v)
      const afetada = /Compreender Idiomas|Pedido Puro|Colar da Eloquência/.test(JSON.stringify(fm))
      const estavel = await planejamentoEstavel(fm)
      if (afetada) expect(estavel).toBe(true) // as não afetadas só reportam (estabilidade do Planejamento não é desta mudança)
      process.stderr.write(`VIVA ${f} ${String(fm['Classe'])} planejamento-estavel: ${estavel} pendentes: ${JSON.stringify(pendentes.map((c) => c.label))}\n`)
    })
  }
})
