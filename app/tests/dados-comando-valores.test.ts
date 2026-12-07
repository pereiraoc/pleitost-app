// @vitest-environment node
// DADOS DE COMANDO — tamanho do dado, quanto cada ação CONCEDE/CONSOME e a
// lacuna do Treinamento. Tudo declarado nas NOTAS (vocabulário inline
// `recurso_combate_dado*::`, `recurso_combate_concede*::`, `recurso_combate_consome*::`
// em interativa/recursos-combate.ts); o app não conhece classe nenhuma.
// Expectativas vêm da prosa das notas:
//   - Comandos de Batalha / Análise de Combate: d6 (d8 em sucesso decisivo).
//   - Treinamento de Comandante: "reduzido para um d4 (d6 se decisivo)".
//   - Estratagema Superior (Estrategista): +1 passo; Supremo: +2 passos (não
//     acumulam: "aumente em DOIS passos" já inclui o do Superior).
//   - Reposicionar/Abater/... "consomem seus dados de comando"; Ataque
//     Combinado/Avanço Conjunto: "precisa ter ao menos um dado".
//   - Gambito de Combate: dois dados d6; Vantagem Numérica/Mitigar Dificuldades: 1.
//   - Treinamento NÃO recebe Domínio Marcial nem as adições das técnicas a ele.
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
import { str, wikiTarget } from '../src/components/ficha/hero-model'
import {
  acoesDoRecurso,
  aplicarPassosDado,
  podeConsumir,
  recursosCombateDoHeroi,
  ajusteRecursoWrites,
  alternarBuffWrite,
  dadosDoRecurso,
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

/** FM mínimo só com listas (as funções puras leem Habilidades/Tecnicas/Acoes.Lista). */
const fmListas = (hab: string[], tec: string[] = [], acoes: string[] = []) => ({
  Habilidades: { Lista: hab.map((h) => ({ [`[[${h}]]`]: 'Regra.[[x]]' })) },
  Tecnicas: { Lista: tec.map((h) => ({ [`[[${h}]]`]: 'Slot.A' })) },
  Acoes: { Lista: acoes.map((h) => ({ [`[[${h}]]`]: 'Regra.[[x]]' })) },
})

async function interativaDe(fmSalvo: Record<string, unknown>) {
  const { projection } = await projectHeroRules(migrarFichaLegada(fmSalvo), catalog, load)
  const fm = projection.derivedFm
  const computed = computeInterativaCtx({ fm, refDoc, condicaoDocs: condicaoDocs(), extraDocs: [loadSync(ERGUER_ESCUDO_ID)] })
  return { fm, ...computed }
}

describe('passos de dado', () => {
  it('sobe/desce na escada d4–d12 e trava nas pontas', () => {
    expect(aplicarPassosDado(6, 1)).toBe(8)
    expect(aplicarPassosDado(8, 1)).toBe(10)
    expect(aplicarPassosDado(6, 2)).toBe(10)
    expect(aplicarPassosDado(8, 2)).toBe(12)
    expect(aplicarPassosDado(6, -1)).toBe(4)
    expect(aplicarPassosDado(8, -1)).toBe(6)
    expect(aplicarPassosDado(12, 3)).toBe(12)
    expect(aplicarPassosDado(4, -3)).toBe(4)
  })
})

describe.skipIf(!temVault)('tamanho do dado de comando — vem das notas', () => {
  it('Comandante: d6 base, d8 em sucesso decisivo', () => {
    const [def] = recursosCombateDoHeroi(fmListas(['Comandos de Batalha', 'Domínio Marcial']), refDoc)
    expect(def!.dado).toMatchObject({ faces: 6, decisivo: 8, passo: 0 })
  })

  it('Estrategista Superior: +1 passo (d8; decisivo d10)', () => {
    const [def] = recursosCombateDoHeroi(
      fmListas(['Comandos de Batalha', 'Estratagema (Estrategista)', 'Estratagema Superior (Estrategista)']),
      refDoc,
    )
    expect(def!.dado).toMatchObject({ faces: 8, decisivo: 10, passo: 1 })
  })

  it('Estrategista Supremo: +2 passos (d10; decisivo d12) — não soma com o Superior', () => {
    const [def] = recursosCombateDoHeroi(
      fmListas([
        'Comandos de Batalha',
        'Estratagema (Estrategista)',
        'Estratagema Superior (Estrategista)',
        'Estratagema Supremo (Estrategista)',
      ]),
      refDoc,
    )
    expect(def!.dado).toMatchObject({ faces: 10, decisivo: 12, passo: 2 })
    expect(def!.dado!.fontes.map((f) => f.nota.split('/').pop())).toContain('Estratagema Supremo (Estrategista)')
  })

  it('Treinamento de Comandante: d4 (d6 se decisivo)', () => {
    const [def] = recursosCombateDoHeroi(fmListas(['Treinamento de Comandante', 'Comandos de Batalha']), refDoc)
    expect(def!.dado).toMatchObject({ faces: 4, decisivo: 6, passo: -1 })
  })
})

describe.skipIf(!temVault)('ações/técnicas que concedem e consomem dados — declarado nas notas', () => {
  const mapa = acoesDoRecurso(
    fmListas(
      ['Comandos de Batalha', 'Estratagema (Combatente)'],
      ['Gambito de Combate', 'Vantagem Numérica', 'Mitigar Dificuldades', 'Entravar', 'Confirmar Abate', 'Marcar Alvo'],
      ['Análise de Combate', 'Reposicionar', 'Abater', 'Ataque Combinado', 'Avanço Conjunto', 'Abatimento Rápido'],
    ),
    refDoc,
  )
  const por = (nome: string) => [...mapa.values()].find((a) => a.nota.endsWith(`/${nome}`))

  it('concedem', () => {
    expect(por('Análise de Combate')?.concede).toMatchObject({ qtd: 1 })
    expect(por('Estratagema (Combatente)')?.concede).toMatchObject({ qtd: 1 })
    expect(por('Gambito de Combate')?.concede).toMatchObject({ qtd: 2 })
    expect(por('Vantagem Numérica')?.concede).toMatchObject({ qtd: 1 })
    expect(por('Mitigar Dificuldades')?.concede).toMatchObject({ qtd: 1 })
    // a condição vem em texto curto da própria nota
    expect(por('Análise de Combate')?.concede?.quando).toBeTruthy()
  })

  it('consomem (e exigem ao menos esse tanto)', () => {
    for (const n of ['Reposicionar', 'Abater', 'Ataque Combinado', 'Avanço Conjunto', 'Abatimento Rápido', 'Entravar', 'Marcar Alvo', 'Confirmar Abate']) {
      expect(por(n)?.consome, n).toMatchObject({ qtd: 1 })
    }
  })

  it('o que não mexe nos dados não aparece', () => {
    expect(por('Análise de Combate')?.consome).toBeUndefined()
    expect(por('Reposicionar')?.concede).toBeUndefined()
  })

  it('chave do recurso vem da nota', () => {
    expect(por('Reposicionar')).toMatchObject({ chave: 'Dados_Comando', guarda: 'dados_comando' })
  })
})

describe('aplicar ganho/gasto', () => {
  const def = { chave: 'Dados_Comando' }
  const PATH = 'Interativa.Recursos_Restantes.Dados_Comando'
  const com = (n: number, buff = 0) => ({
    Interativa: { Recursos_Restantes: { Dados_Comando: n, Dados_Comando_Buff: buff } },
  })
  it('conceder soma dados normais, mantendo os buffados no lugar', () => {
    expect(ajusteRecursoWrites(com(1, 0b1), def, 2)).toEqual([
      [PATH, 3],
      [`${PATH}_Buff`, 0b001],
    ])
  })
  it('consumir gasta primeiro o normal e nunca passa de 0', () => {
    expect(ajusteRecursoWrites(com(2, 0b01), def, -1)).toEqual([
      [PATH, 1],
      [`${PATH}_Buff`, 0b1],
    ])
    // o buffado do fim anda pra esquerda quando o normal sai
    expect(ajusteRecursoWrites(com(2, 0b10), def, -1)).toEqual([
      [PATH, 1],
      [`${PATH}_Buff`, 0b1],
    ])
    expect(ajusteRecursoWrites(com(0), def, -1)).toEqual([
      [PATH, 0],
      [`${PATH}_Buff`, 0],
    ])
  })
  it('só buffados: consumir tira o último', () => {
    expect(ajusteRecursoWrites(com(2, 0b11), def, -1)[1]).toEqual([`${PATH}_Buff`, 0b1])
  })
  it('um bit por dado; bit acima da quantidade é ignorado', () => {
    expect(dadosDoRecurso(com(2, 0b110), def)).toEqual([false, true])
    expect(alternarBuffWrite(com(2, 0b110), def, 0)).toEqual([`${PATH}_Buff`, 0b11])
  })
  it('exige ao menos N dados', () => {
    expect(podeConsumir(0, 1)).toBe(false)
    expect(podeConsumir(1, 1)).toBe(true)
    expect(podeConsumir(1, 2)).toBe(false)
  })
})

const doDominio = (entries: { label: string }[]) => entries.filter((e) => /Domínio Marcial/.test(e.label))
const comDados = (fm: Record<string, unknown>, n: number) => ({
  ...fm,
  Interativa: { Recursos_Restantes: { Dados_Comando: n } },
})

describe.skipIf(!temVault)('lacuna do Treinamento: adição de técnica só vale pra quem TEM a habilidade-base', () => {
  const treino = {
    Classe: '[[Guerreiro]]',
    'Nível': 1,
    Atributos: { Principal: 'FOR', FOR: 3, AGI: 1, INT: 2, PRE: 0 },
    Habilidades: { Lista: [{ '[[Treinamento de Comandante]]': 'Escolha.[[Treinamento de Classe Secundária]]' }] },
    Tecnicas: { Lista: [{ '[[Treinamento de Classe Secundária]]': 'Slot.A' }, { '[[Entravar]]': 'Slot.A' }] },
  }

  it('Treinamento de Comandante + Entravar: SEM o +1 de Manobra de Domínio Marcial', async () => {
    const { ctx } = await interativaDe(comDados(treino, 2))
    expect(doDominio(applyTarget(ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([])
  })

  it('Comandante de verdade + Entravar: mantém o +1', async () => {
    const assis = structuredClone(
      loadSync('Sistema/Criaturas/Heróis/Assis Porenquanto').frontmatter,
    ) as Record<string, unknown>
    const fm = { ...assis, Tecnicas: { ...(assis['Tecnicas'] as object), Lista: [{ '[[Entravar]]': 'Slot.A' }] } }
    const { ctx } = await interativaDe(comDados(fm, 1))
    expect(doDominio(applyTarget(ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([
      expect.objectContaining({ label: 'Condição: Domínio Marcial', value: 1 }),
    ])
  })

  const bardoAtivo = (fm: Record<string, unknown>) => ({
    ...fm,
    Interativa: { Efeitos_Ativos: { 'Performance Bárdica Ativa': { on: true } } },
  })
  const autoConf = (entries: { label: string }[]) => entries.filter((e) => /Auto-Confiança/.test(e.label))

  it('Treinamento de Bardo + Manobras Inspiradas: SEM Auto-Confiança em Manobra', async () => {
    const fm = bardoAtivo({
      Classe: '[[Guerreiro]]',
      'Nível': 1,
      Atributos: { Principal: 'FOR', FOR: 3, AGI: 1, INT: 0, PRE: 2 },
      Habilidades: { Lista: [{ '[[Treinamento de Bardo]]': 'Escolha.[[Treinamento de Classe Secundária]]' }, { '[[Performance Bárdica]]': 'Regra.[[Treinamento de Bardo]]' }] },
      Tecnicas: { Lista: [{ '[[Treinamento de Classe Secundária]]': 'Slot.A' }, { '[[Manobras Inspiradas]]': 'Slot.A' }] },
    })
    const { ctx } = await interativaDe(fm)
    expect(autoConf(applyTarget(ctx, { kind: 'number', key: 'manobra' }).entries)).toEqual([])
  })

  it('Bardo de verdade (Auto-Confiança) + Manobras Inspiradas: o +1 vale', async () => {
    const fm = bardoAtivo({
      Classe: '[[Bardo]]',
      'Nível': 1,
      Atributos: { Principal: 'PRE', FOR: 1, AGI: 1, INT: 0, PRE: 3 },
      Habilidades: { Lista: [{ '[[Auto-Confiança]]': 'Regra.[[Bardo]]' }, { '[[Performance Bárdica]]': 'Regra.[[Bardo]]' }] },
      Tecnicas: { Lista: [{ '[[Manobras Inspiradas]]': 'Slot.A' }] },
    })
    const { ctx } = await interativaDe(fm)
    expect(autoConf(applyTarget(ctx, { kind: 'number', key: 'manobra' }).entries).length).toBeGreaterThan(0)
  })
})
