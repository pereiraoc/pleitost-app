// @vitest-environment node
// DADOS DE COMANDO do Comandante — recurso de combate declarado nas notas
// (vocabulário `recurso_combate*::`) + efeito de Domínio Marcial pelo motor da
// Interativa (guard `recurso: "DADOS_COMANDO>=1"`). Expectativas vêm das NOTAS
// da vault (números confirmados na prosa), nunca do código do app:
//   - Comandos de Batalha: "Se você terminar seu turno com mais de 2 dados de
//     comando, descarte ... até ter somente 2"; "perde todos ... no fim de um
//     combate".
//   - Estratagema (Estrategista): "pode manter até 4 dados de comando".
//   - Domínio Marcial: "+1 de bônus de especialização em Defesa e para Atacar
//     quando tem ao menos um dado de comando"; "1 dado de comando d6 ao rolar
//     iniciativa".
//   - Entravar: "Domínio Marcial também garante +1 de bônus de condição para
//     Manobras de Ataque quando tem ao menos um dado de comando".
//   - Treinamento de Comandante: recebe Comandos de Batalha, NÃO recebe Domínio
//     Marcial.
// Fichas reais: Assis Porenquanto (N1 Combatente) e Ex-Tenente Deodoro
// Fontesseca (N5 Senhor-da-Guerra Combatente), carregadas pelo caminho do app
// (migrarFichaLegada + projeção das regras → derivedFm → contexto da Interativa).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import type { IndexManifest, VaultDoc } from '../src/data/types'
import { projectHeroRules } from '../src/rules/useHeroRules'
import { migrarFichaLegada } from '../src/rules/renomes-vault'
import { computeInterativaCtx, CONDICOES_FOLDER, ERGUER_ESCUDO_ID } from '../src/interativa/hero-context'
import { applyTarget } from '../src/interativa/apply'
import type { ConditionEntry } from '../src/interativa/condition-context'
import { str, wikiTarget } from '../src/components/ficha/hero-model'
import {
  efeitosDoRecurso,
  fimCombateWrites,
  ganchoCombateDaSessao,
  inicioCombateWrites,
  recursosCombateDoHeroi,
  valorRecursoCombate,
} from '../src/interativa/recursos-combate'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const temVault = fs.existsSync(path.join(vaultDataDir, 'index.json'))

const catalog = temVault
  ? buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
  : (null as never)
const loadSync = (id: string): VaultDoc =>
  JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc
const load = async (id: string): Promise<VaultDoc> => loadSync(id)
const refDoc = (value: unknown): VaultDoc | undefined => {
  const target = wikiTarget(str(value))
  if (!target) return undefined
  const res = catalog.resolve(target)
  return res.kind === 'doc' ? loadSync(res.id) : undefined
}
const condicaoDocs = (): VaultDoc[] =>
  catalog.content.filter((e) => e.id.startsWith(CONDICOES_FOLDER) && e.basename !== 'Condições').map((e) => loadSync(e.id))

const HEROIS = 'Sistema/Criaturas/Heróis'
const lerHeroi = (n: string) => structuredClone(loadSync(`${HEROIS}/${n}`).frontmatter) as Record<string, unknown>

/** FM salvo com `Interativa.Recursos_Restantes.Dados_Comando` (undefined = sem gravar). */
function comDados(fm: Record<string, unknown>, dados: number | undefined): Record<string, unknown> {
  const inter = { ...((fm['Interativa'] as Record<string, unknown>) ?? {}) }
  const rest = { ...((inter['Recursos_Restantes'] as Record<string, unknown>) ?? {}) }
  if (dados === undefined) delete rest['Dados_Comando']
  else rest['Dados_Comando'] = dados
  return { ...fm, Interativa: { ...inter, Recursos_Restantes: rest } }
}

/** Caminho do app: FM salvo → migração → regras (derivedFm) → Interativa. */
async function interativaDe(fmSalvo: Record<string, unknown>) {
  const { projection } = await projectHeroRules(migrarFichaLegada(fmSalvo), catalog, load)
  const fm = projection.derivedFm
  const computed = computeInterativaCtx({ fm, refDoc, condicaoDocs: condicaoDocs(), extraDocs: [loadSync(ERGUER_ESCUDO_ID)] })
  return { fm, ...computed }
}

const doDominio = (entries: ConditionEntry[]) => entries.filter((e) => /Domínio Marcial/.test(e.label))

describe.skipIf(!temVault)('dados de comando: definição pelas notas', () => {
  it('Assis (Comandante Combatente N1): recurso "Dados de Comando", limite 2, 1 ao rolar iniciativa', async () => {
    const { fm, recursosCombate } = await interativaDe(lerHeroi('Assis Porenquanto'))
    const defs = recursosCombateDoHeroi(fm, refDoc)
    expect(recursosCombate).toEqual(defs)
    expect(defs).toHaveLength(1)
    expect(defs[0]).toMatchObject({ chave: 'Dados_Comando', nome: 'Dados de Comando', limite: 2, iniciativa: 1 })
    expect(defs[0]!.notaDeclarante).toMatch(/Comandos de Batalha$/)
  })

  it('Estratagema (Estrategista) mantém até 4 no fim do turno', async () => {
    const fm = lerHeroi('Assis Porenquanto')
    const hab = (fm['Habilidades'] as { Lista: Record<string, string>[] }).Lista.map((e) => {
      const k = Object.keys(e)[0]!
      return /Estratagema \(Combatente\)/.test(k) ? { '[[Estratagema (Estrategista)|Estrategista]]': e[k]! } : e
    })
    const { fm: derivado } = await interativaDe({ ...fm, Habilidades: { ...(fm['Habilidades'] as object), Lista: hab } })
    expect(JSON.stringify(derivado)).toContain('Estratagema (Estrategista)')
    const [def] = recursosCombateDoHeroi(derivado, refDoc)
    expect(def).toMatchObject({ limite: 4, iniciativa: 1 })
  })

  it('Treinamento de Comandante: tem os dados (Comandos de Batalha), sem iniciativa de Domínio Marcial', async () => {
    const fm = {
      Classe: '[[Guerreiro]]',
      'Nível': 1,
      Atributos: { Principal: 'FOR', FOR: 3, AGI: 1, INT: 2, PRE: 0 },
      Habilidades: { Lista: [{ '[[Treinamento de Comandante]]': 'Escolha.[[Treinamento de Classe Secundária]]' }] },
      Tecnicas: { Lista: [{ '[[Treinamento de Classe Secundária]]': 'Slot.A' }] },
    }
    const { fm: derivado } = await interativaDe(fm)
    const nomes = JSON.stringify((derivado['Habilidades'] as { Lista: unknown }).Lista)
    expect(nomes).toContain('Comandos de Batalha')
    expect(nomes).not.toContain('Domínio Marcial')
    const [def] = recursosCombateDoHeroi(derivado, refDoc)
    expect(def).toMatchObject({ chave: 'Dados_Comando', limite: 2, iniciativa: 0 })
  })

  it('quem não tem a habilidade não tem o recurso (Carlos, Bardo)', () => {
    const carlos = JSON.parse(
      fs.readFileSync(path.join(appDir, 'tests/fixtures/heroes/Carlos Facão de Andradas.json'), 'utf8'),
    ) as VaultDoc
    expect(recursosCombateDoHeroi(carlos.frontmatter as Record<string, unknown>, refDoc)).toEqual([])
  })
})

describe.skipIf(!temVault)('Domínio Marcial: +1 de especialização em Defesa e para Atacar com ≥1 dado', () => {
  for (const [nome, arma] of [
    ['Assis Porenquanto', 'Machado de Batalha'],
    ['Ex-Tenente Deodoro Fontesseca', 'Pique'],
  ] as const) {
    it(`${nome}: 1 dado → Defesa e ataque +1 com origem Domínio Marcial`, async () => {
      const { ctx } = await interativaDe(comDados(lerHeroi(nome), 1))
      const def = doDominio(applyTarget(ctx, { kind: 'number', key: 'defesa' }).entries)
      expect(def).toEqual([expect.objectContaining({ label: 'Especialização: Domínio Marcial', value: 1, tipoBonus: 'Especializacao' })])
      const atq = doDominio(applyTarget(ctx, { kind: 'attack', attr: 'FOR', sourceId: arma }).entries)
      expect(atq).toEqual([expect.objectContaining({ label: 'Especialização: Domínio Marcial', value: 1 })])
    })

    it(`${nome}: nada gravado = 0 dados (o combate é que dá o primeiro)`, async () => {
      const { ctx, fm, recursosCombate } = await interativaDe(comDados(lerHeroi(nome), undefined))
      expect(valorRecursoCombate(fm, recursosCombate[0]!)).toBe(0)
      expect(doDominio(applyTarget(ctx, { kind: 'number', key: 'defesa' }).entries)).toEqual([])
    })

    it(`${nome}: 0 dados → sem o bônus`, async () => {
      const { ctx } = await interativaDe(comDados(lerHeroi(nome), 0))
      expect(doDominio(applyTarget(ctx, { kind: 'number', key: 'defesa' }).entries)).toEqual([])
      expect(doDominio(applyTarget(ctx, { kind: 'attack', attr: 'FOR', sourceId: arma }).entries)).toEqual([])
    })

    it(`${nome}: 3 dados → continua +1 (não escala com a quantidade)`, async () => {
      const { ctx } = await interativaDe(comDados(lerHeroi(nome), 3))
      const def = doDominio(applyTarget(ctx, { kind: 'number', key: 'defesa' }).entries)
      expect(def.map((e) => e.value)).toEqual([1])
    })
  }

  it('Treinamento de Comandante com dados: SEM Domínio Marcial', async () => {
    const fm = comDados(
      {
        Classe: '[[Guerreiro]]',
        'Nível': 1,
        Atributos: { Principal: 'FOR', FOR: 3, AGI: 1, INT: 2, PRE: 0 },
        Habilidades: { Lista: [{ '[[Treinamento de Comandante]]': 'Escolha.[[Treinamento de Classe Secundária]]' }] },
      Tecnicas: { Lista: [{ '[[Treinamento de Classe Secundária]]': 'Slot.A' }] },
      },
      2,
    )
    const { ctx } = await interativaDe(fm)
    expect(doDominio(applyTarget(ctx, { kind: 'number', key: 'defesa' }).entries)).toEqual([])
    expect(doDominio(applyTarget(ctx, { kind: 'attack', attr: 'FOR' }).entries)).toEqual([])
  })

  it('Entravar: +1 de condição em Manobras com ≥1 dado (adição a Domínio Marcial)', async () => {
    const base = lerHeroi('Assis Porenquanto')
    const fm = { ...base, Tecnicas: { ...((base['Tecnicas'] as object) ?? {}), Lista: [{ '[[Entravar]]': 'Slot.A' }] } }
    const com = await interativaDe(comDados(fm, 1))
    expect(doDominio(applyTarget(com.ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([
      expect.objectContaining({ label: 'Condição: Domínio Marcial', value: 1, tipoBonus: 'Condicao' }),
    ])
    const sem = await interativaDe(comDados(fm, 0))
    expect(doDominio(applyTarget(sem.ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([])
    // Sem Entravar a manobra não ganha nada de Domínio Marcial.
    const semTecnica = await interativaDe(comDados(base, 1))
    expect(doDominio(applyTarget(semTecnica.ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([])
  })

  it('efeitosDoRecurso: lista Domínio Marcial (ativo com 1, inativo com 0)', async () => {
    const com = await interativaDe(comDados(lerHeroi('Assis Porenquanto'), 1))
    const def = com.recursosCombate[0]!
    expect(efeitosDoRecurso(com.descriptors, def, 1).map((e) => [e.label, e.ativo])).toEqual([['Domínio Marcial', true]])
    expect(efeitosDoRecurso(com.descriptors, def, 0).map((e) => [e.label, e.ativo])).toEqual([['Domínio Marcial', false]])
  })
})

describe('início/fim de combate e gancho da sessão', () => {
  const def = {
    chave: 'Dados_Comando',
    guarda: 'dados_comando',
    nome: 'Dados de Comando',
    notaDeclarante: 'x/Comandos de Batalha',
    limite: 2,
    iniciativa: 1,
    fontes: [],
  }

  it('início do combate = valor de iniciativa; fim = 0 (perde todos)', () => {
    // o buff por dado (_Buff, um bit por espaço) zera junto
    expect(inicioCombateWrites([def])).toEqual([
      ['Interativa.Recursos_Restantes.Dados_Comando', 1],
      ['Interativa.Recursos_Restantes.Dados_Comando_Buff', 0],
    ])
    expect(fimCombateWrites([def])).toEqual([
      ['Interativa.Recursos_Restantes.Dados_Comando', 0],
      ['Interativa.Recursos_Restantes.Dados_Comando_Buff', 0],
    ])
  })

  it('valor gravado; ausente = 0', () => {
    expect(valorRecursoCombate({}, def)).toBe(0)
    expect(valorRecursoCombate(comDados({}, 0), def)).toBe(0)
    expect(valorRecursoCombate(comDados({}, 3), def)).toBe(3)
  })

  it('gancho: entrou num combate novo da sessão → início; voltou pra Mesa → fim; resto → nada', () => {
    expect(ganchoCombateDaSessao(false, 'enc-1', null)).toBeNull() // fora da sessão: manual
    expect(ganchoCombateDaSessao(true, 'enc-1', null)).toEqual({ tipo: 'inicio', combate: 'enc-1' })
    expect(ganchoCombateDaSessao(true, 'enc-1', 'enc-1')).toBeNull() // já aplicado
    expect(ganchoCombateDaSessao(true, 'enc-2', 'enc-1')).toEqual({ tipo: 'inicio', combate: 'enc-2' })
    expect(ganchoCombateDaSessao(true, null, 'enc-1')).toEqual({ tipo: 'fim' })
    expect(ganchoCombateDaSessao(true, null, null)).toBeNull() // na Mesa sem combate visto
  })
})
