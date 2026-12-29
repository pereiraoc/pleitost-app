// @vitest-environment jsdom
// Bônus de especialização (Perito) no mundo que renomeia perícias: a escolha
// grava o nome CANÔNICO, oferece também a perícia concedida pela classe, não
// aplica nada antes de escolher e não apaga a escolha irmã.
import { afterEach, describe, expect, it } from 'vitest'
import { choiceOptionsSiblingAware, writePericiaChoicePick, type HabChoice } from '../src/components/ficha/HabilidadesTab'
import type { ContextoDef } from '../src/data/context-def'
import { setActiveContexto } from '../src/data/reskin'
import { extractHeroRules } from '../src/rules/extract'
import { mergeCalculatedIntoFm } from '../src/rules/merge-calculated'
import { migrarFichaLegada } from '../src/rules/renomes-vault'
import { rulesModelFromFm } from '../src/rules/rules-model'
import type { VaultDoc } from '../src/data/types'

type Row = { Nome: string; Incrementos?: Record<string, string>[]; [k: string]: unknown }
const poa = () =>
  setActiveContexto({
    pericias: { Ladinagem: 'Malandragem', Arcana: 'Trônicos' },
    reskin: { notas: {}, notasFuturas: {}, termos: {}, excecoes: [] },
  } as unknown as ContextoDef)
afterEach(() => setActiveContexto(null))

const regra = (scope: unknown[], action: unknown) => ({ raw: '', parsed: { sourceNote: 'Perito', occurrenceIndex: 0, scope, condition: { kind: 'none' }, action, channel: 'editable', raw: '', provenance: [] } })
const doc = (basename: string, ruleElements: unknown[]) =>
  ({ id: basename, path: `${basename}.md`, basename, type: 'Habilidade', subtype: null, frontmatter: {}, inlineFields: {}, ruleElements }) as unknown as VaultDoc
const escolha = (n: number) =>
  regra([{ kind: 'escolha', label: 'Bônus', choiceKey: `Perito#${n}`, pick: null }], { kind: 'escolha-pericia-especial', label: 'Bônus', valueRaw: '2' })
const docs: Record<string, VaultDoc> = {
  Perito: doc('Perito', [
    escolha(1),
    escolha(2),
    // no lugar da concessão da classe: a perícia não está no FM salvo
    regra([], { kind: 'definir', targetRaw: 'Pericias.Lista.Furtividade.Proficiencia', valueRaw: 'A' }),
  ]),
}
const ficha = (lista: Row[]) => ({
  subcategoria: 'Heroi',
  Nível: 1,
  Classe: '[[Perito]]',
  Pericias: { Lista: lista },
})
const LISTA: Row[] = [
  { Nome: 'Furtividade', Atributo: 'AGI', Proficiencia: 'N', Incrementos: [] },
  { Nome: 'Ladinagem', Atributo: 'AGI', Proficiencia: 'A', Incrementos: [{ A: 'Passado' }] },
]

async function escolhas(fm: Record<string, unknown>) {
  const r = await extractHeroRules(rulesModelFromFm(fm), async (n) => docs[n] ?? null)
  return { r, bonus: r.choices.filter((c) => c.kind === 'escolha-pericia-especial') }
}

describe('bônus de especialização no POA', () => {
  it('sem escolher, nada é aplicado e não nasce perícia nova', async () => {
    poa()
    const { r, bonus } = await escolhas(ficha(LISTA))
    expect(bonus).toHaveLength(2)
    expect(bonus.map((c) => [c.pick, c.source])).toEqual([[null, 'none'], [null, 'none']])
    expect(Object.keys(r.calculated).filter((k) => /^Pericias.*Bonus_Especial$/.test(k))).toEqual([])
  })

  it('oferece a perícia da classe e a do Passado, pelo nome canônico; a tela mostra o do mundo', async () => {
    poa()
    const { bonus } = await escolhas(ficha(LISTA))
    expect(bonus[0]!.options).toEqual(['Furtividade', 'Ladinagem'])
    const c = { ...bonus[0]!, occ: 1 } as unknown as HabChoice
    expect(choiceOptionsSiblingAware(c, [c]).map((o) => o.label)).toEqual(['—', 'Furtividade', 'Malandragem'])
  })

  it('as duas escolhas ficam gravadas, cada uma na perícia certa', async () => {
    poa()
    const model = { fm: ficha(LISTA) as Record<string, unknown>, set: (_: string, v: unknown) => void (model.fm = { ...model.fm, Pericias: { Lista: v } }) }
    const gravar = (occ: number, wl: string) =>
      writePericiaChoicePick(model as never, 'Perito', { kind: 'escolha-pericia-especial', occ } as unknown as HabChoice, wl)
    gravar(1, '[[Ladinagem]]')
    gravar(2, '[[Furtividade]]')
    const { r, bonus } = await escolhas(model.fm)
    expect(bonus.map((c) => c.pick)).toEqual(['Ladinagem', 'Furtividade'])
    const derivada = mergeCalculatedIntoFm(model.fm, r.calculated, r.appliedRules) as ReturnType<typeof ficha>
    expect(derivada.Pericias.Lista.map((p) => [p.Nome, Number(p.Bonus_Especial)])).toEqual([['Furtividade', 2], ['Ladinagem', 2]])
    gravar(1, '')
    expect((await escolhas(model.fm)).bonus.map((c) => c.pick)).toEqual([null, 'Furtividade'])
  })

  it('ficha que já tinha a linha com o nome do mundo volta a ter uma só', () => {
    poa()
    const suja = ficha([...LISTA, { Nome: 'Malandragem', Atributo: '', Proficiencia: 'N', Incrementos: [{ Bonus_Especial: 'Escolha.01.[[Perito]]' }] }])
    const limpa = migrarFichaLegada(suja) as ReturnType<typeof ficha>
    expect(limpa.Pericias.Lista.map((p) => p.Nome)).toEqual(['Furtividade', 'Ladinagem'])
    expect(limpa.Pericias.Lista[1]!.Incrementos).toEqual([{ A: 'Passado' }, { Bonus_Especial: 'Escolha.01.[[Perito]]' }])
    expect(migrarFichaLegada(limpa)).toBe(limpa)
  })
})
