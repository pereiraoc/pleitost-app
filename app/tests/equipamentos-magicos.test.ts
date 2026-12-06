// @vitest-environment node
// LIMITE DE EQUIPAMENTOS MÁGICOS + estado inativo (pedido do dono, 2026-12).
// Regra: Sistema/Equipamento/Tesouros/Tesouros.md — "3 + PRE equipamentos
// mágicos vestidos, 5 + PRE no 4º nível e 7 + PRE no 7º"; imbuição só conta
// quando se usam os efeitos ativáveis. Docs REAIS da vault (vault-data).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { projectHeroRules } from '../src/rules/useHeroRules'
import {
  aplicarInativos,
  alternarTesouro,
  baseDoNivel,
  calcularEquipamentosMagicos,
  lerRegraLimite,
  editarTesouros,
  flagsInativosTesouros,
  imbuicaoPassiva,
  MOTIVO,
} from '../src/rules/equipamentos-magicos'
import { wikiTarget } from '../src/components/ficha/hero-model'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const load = (id: string): VaultDoc => JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc
const docDe = (raw: unknown): VaultDoc | undefined => {
  const r = catalog.resolve(wikiTarget(raw))
  return r.kind === 'doc' ? load(r.id) : undefined
}
const carlos = load('Sistema/Criaturas/Heróis/Carlos Facão de Andradas').frontmatter as Record<string, any>

const fmCom = (inv: Record<string, unknown>) => ({ Inventario: inv }) as Record<string, unknown>
const calc = (inv: Record<string, unknown>, nivel = 1, pre = 0) =>
  calcularEquipamentosMagicos({ fm: fmCom(inv), nivel, pre, docDe })

describe('limite por nível + PRE', () => {
  it('3 / 5 / 7 pela faixa de nível (a tabela é central)', () => {
    expect([1, 3].map((n) => baseDoNivel(n).base)).toEqual([3, 3])
    expect([4, 6].map((n) => baseDoNivel(n).base)).toEqual([5, 5])
    expect([7, 10].map((n) => baseDoNivel(n).base)).toEqual([7, 7])
  })
  it('soma PRE (positivo, zero, negativo) e nunca fica abaixo de 0', () => {
    expect(calc({}, 1, 2).limite).toBe(5)
    expect(calc({}, 4, 0).limite).toBe(5)
    expect(calc({}, 7, -1).limite).toBe(6)
    expect(calc({}, 1, -5).limite).toBe(0)
    const r = calc({}, 7, 2)
    expect(r.origem).toMatchObject({ base: 7, aPartirDoNivel: 7, nivel: 7, pre: 2 })
  })
})

describe('o que conta (categoria vem da taxonomia da vault)', () => {
  it('equipamento, implemento e ARTEFATO contam; consumível/qualidade/peça não', () => {
    const r = calc({
      Tesouros: [
        '[[Colar da Eloquência|Colar da Eloquência (Latim) (Adepto)]]',
        '[[Anel Canário|Anel Canário (Adepto)]]',
        '[[Ferramenta Obra-prima|Ferramenta Obra-prima de Atletismo (Adepto)]]',
        '[[Garras do Rei-Mago|Garras do Rei-Mago (Adepto)]]',
        '[[Poção de Cura|Poção de Cura (Adepto)]]',
        '[[Item Que Não Existe|Item Que Não Existe (Adepto)]]',
      ],
      Implementos: [{ Nome: '[[Broche Artístico]]', Propriedade: '[[Foco da Repetição]]', Categoria: '[[Mestre]]' }],
    })
    expect(r.contam.map((x) => x.nome)).toEqual([
      'Colar da Eloquência (Latim)',
      'Anel Canário',
      'Garras do Rei-Mago',
      'Broche Artístico da Repetição',
    ])
    expect(r.contam.find((x) => x.alvo === 'Garras do Rei-Mago')).toMatchObject({ controle: true, motivo: MOTIVO.vestido })
    const nao = Object.fromEntries(r.naoContam.map((x) => [x.alvo, x.motivo]))
    expect(nao['Ferramenta Obra-prima']).toBe(MOTIVO.qualidade)
    expect(nao['Poção de Cura']).toBe(MOTIVO.consumivel)
    expect(nao['Item Que Não Existe']).toBe(MOTIVO.desconhecido)
  })

  it('implemento: COM foco conta 1; SEM foco não conta (motivo no tooltip)', () => {
    const com = calc({ Implementos: [{ Nome: '[[Broche Artístico]]', Propriedade: '[[Foco da Repetição]]', Categoria: '[[Adepto]]' }] })
    expect(com.contam).toHaveLength(1)
    expect(com.contam[0]!.controle).toBe(true)
    const sem = calc({ Implementos: [{ Nome: '[[Broche Artístico]]', Propriedade: '', Categoria: '[[Adepto]]' }] })
    expect(sem.contam).toHaveLength(0)
    expect(sem.naoContam).toEqual([expect.objectContaining({ motivo: MOTIVO.semFoco, controle: false })])
  })

  it('imbuição PASSIVA (usos: passivo nos 3 tiers = Aço Solar e Ferro Frio) não ocupa vaga nem tem botão; obra-prima também não aparece', () => {
    const r = calc({
      Armas: {
        Lista: [
          { Nome: '[[Espada Longa]]', Propriedade: '[[Imbuição de Aço Solar]]' },
          { Nome: '[[Espada Curta]]', Propriedade: '[[Imbuição de Ferro Frio]]', Inativo: true },
        ],
      },
      Armadura: { Nome: '[[Armadura Leve]]', Propriedade: '[[Armadura Obra-prima]]' },
    })
    expect(r.contam).toHaveLength(0)
    expect(r.naoContam).toHaveLength(2)
    for (const x of r.naoContam) expect(x).toMatchObject({ controle: false, motivo: MOTIVO.imbuicaoPassiva })
  })
  it('critério estreito: só as duas passivas da vault; as demais imbuições seguem ativáveis', () => {
    const doc = (n: string) => docDe(`[[${n}]]`)!
    const passivas = ['Aço Solar', 'Ferro Frio'].map((n) => `Imbuição de ${n}`)
    const outras = ['Ciclonal', 'Congelante', 'da Ventania', 'Enraizante', 'Explosiva', 'Flamejante', 'Hidratante', 'Incendiária', 'Mineral', 'Relampejante', 'Sísmica', 'Torrencial'].map((n) => `Imbuição ${n}`)
    expect(passivas.every((n) => imbuicaoPassiva(doc(n)))).toBe(true)
    expect(outras.some((n) => imbuicaoPassiva(doc(n)))).toBe(false)
  })

  it('regra do limite LIDA da nota Tesouros.md (faixas e atributo), não do código', () => {
    const regra = lerRegraLimite(docDe('[[Tesouros]]'))
    expect(regra).toEqual({ atributo: 'PRE', faixas: [{ aPartirDoNivel: 7, base: 7 }, { aPartirDoNivel: 4, base: 5 }, { aPartirDoNivel: 1, base: 3 }] })
    // doc com outros números muda o limite (prova que o app lê o dado)
    const falso = { frontmatter: { limite_equipamentos_magicos: { atributo: 'PRE', nivel_1: 2, nivel_5: 4 } } } as unknown as VaultDoc
    const r2 = lerRegraLimite(falso)!
    expect(r2.faixas).toEqual([{ aPartirDoNivel: 5, base: 4 }, { aPartirDoNivel: 1, base: 2 }])
    expect(baseDoNivel(5, r2).base).toBe(4)
    expect(calcularEquipamentosMagicos({ fm: fmCom({}), nivel: 5, pre: 1, docDe, regra: r2 }).limite).toBe(5)
    // sem o campo: cai na tabela de reserva
    expect(lerRegraLimite({ frontmatter: {} } as unknown as VaultDoc)).toBeUndefined()
    expect(baseDoNivel(4, undefined).base).toBe(5)
  })

  it('excesso = quantos acima do limite', () => {
    const t = (n: string) => `[[${n}|${n} (Adepto)]]`
    const r = calc({ Tesouros: ['Anel Canário', 'Anel Mensageiro', 'Brasão Tático', 'Capa Discreta', 'Cinto dos Ermos'].map(t) }, 1, 0)
    expect(r.contam).toHaveLength(5)
    expect(r.limite).toBe(3)
    expect(r.excesso).toBe(2)
    expect(calc({ Tesouros: ['Anel Canário'].map(t) }, 1, 0).excesso).toBe(0)
  })

  it('item inativo sai da contagem (e diz por quê); repetido idêntico é distinguível', () => {
    const t = '[[Anel Canário|Anel Canário (Adepto)]]'
    const base = { Inventario: { Tesouros: [t, t, t] } } as Record<string, unknown>
    expect(flagsInativosTesouros(base)).toEqual([false, false, false])
    const w = alternarTesouro(base, 1)
    const fm = { Inventario: { ...(base.Inventario as object), ...Object.fromEntries(w.map(([p, v]) => [p.replace('Inventario.', ''), v])) } }
    expect(flagsInativosTesouros(fm)).toEqual([false, true, false])
    const r = calcularEquipamentosMagicos({ fm, nivel: 1, pre: 0, docDe })
    expect(r.contam).toHaveLength(2)
    expect(r.naoContam).toEqual([expect.objectContaining({ indice: 1, ativo: false, motivo: MOTIVO.inativo })])
  })

  it('remover um tesouro leva o flag junto (não vaza pro vizinho)', () => {
    const a = '[[Anel Canário|Anel Canário (Adepto)]]'
    const b = '[[Anel Mensageiro|Anel Mensageiro (Adepto)]]'
    const fm0 = { Inventario: { Tesouros: [a, b] } } as Record<string, unknown>
    const ligado = Object.fromEntries(alternarTesouro(fm0, 0).map(([p, v]) => [p.replace('Inventario.', ''), v]))
    const fm1 = { Inventario: { Tesouros: [a, b], ...ligado } } as Record<string, unknown>
    const w = editarTesouros(fm1, (l, f) => ({ lista: l.filter((_, i) => i !== 0), flags: f.filter((_, i) => i !== 0) }))
    const fm2 = { Inventario: Object.fromEntries(w.map(([p, v]) => [p.replace('Inventario.', ''), v])) } as Record<string, unknown>
    expect(flagsInativosTesouros(fm2)).toEqual([false])
  })
})

describe('imbuição: bônus numérico sempre, conta só com efeitos ativáveis em uso', () => {
  const arma = (extra: Record<string, unknown> = {}) => ({
    Armas: { Lista: [{ Nome: '[[Espada Longa]]', Propriedade: '[[Imbuição Flamejante]]', Categoria: '[[Adepto]]', ...extra }] },
  })
  it('ligada (padrão) conta; desligada não conta', () => {
    const lig = calc(arma())
    expect(lig.contam.map((x) => x.categoria)).toEqual(['imbuicao'])
    expect(lig.contam[0]!.motivo).toBe(MOTIVO.imbuicaoAtiva)
    const des = calc(arma({ Inativo: true }))
    expect(des.contam).toHaveLength(0)
    expect(des.naoContam[0]!.motivo).toBe(MOTIVO.imbuicaoInativa)
  })
  it('propriedade que não é imbuição (obra-prima) nem aparece', () => {
    const r = calc({ Armas: { Lista: [{ Nome: '[[Espada Longa]]', Propriedade: '[[Arma Obra-prima]]' }] } })
    expect(r.contam).toHaveLength(0)
    expect(r.naoContam).toHaveLength(0)
  })
  it('armadura e escudo com imbuição entram do mesmo jeito', () => {
    const r = calc({ Armadura: { Nome: '[[Armadura Leve]]', Propriedade: '[[Imbuição Flamejante]]' } })
    expect(r.contam).toHaveLength(1)
  })
})

describe('artefato: usa espaço, com botão; inativo não concede nada', () => {
  const garras = '[[Garras do Rei-Mago|Garras do Rei-Mago (Mestre)]]'
  const inativar = (fm: Record<string, any>, idx: number) => ({
    ...fm,
    Inventario: { ...fm.Inventario, ...Object.fromEntries(alternarTesouro(fm, idx).map(([p, v]) => [p.replace('Inventario.', ''), v])) },
  })
  it('vestido conta 1 com controle; inativo sai da conta com o motivo', () => {
    const lig = calc({ Tesouros: [garras] })
    expect(lig.contam).toEqual([expect.objectContaining({ categoria: 'artefato', controle: true, motivo: MOTIVO.vestido })])
    const des = calcularEquipamentosMagicos({ fm: inativar({ Inventario: { Tesouros: [garras] } }, 0), nivel: 1, pre: 0, docDe })
    expect(des.contam).toHaveLength(0)
    expect(des.naoContam).toEqual([expect.objectContaining({ ativo: false, controle: true, motivo: MOTIVO.inativo })])
  })
  it('motor de regras: artefato inativo para de conceder as magias que concedia', async () => {
    const base = { ...carlos, Inventario: { ...carlos.Inventario, Tesouros: [...(carlos.Inventario.Tesouros as string[]), garras] } }
    const idx = (base.Inventario.Tesouros as string[]).length - 1
    const proj = async (fm: Record<string, any>) =>
      JSON.stringify((await projectHeroRules(aplicarInativos(fm), catalog, async (id) => load(id))).projection.derivedFm)
    const ativo = await proj(base)
    const inativo = await proj(inativar(base, idx))
    expect(ativo).toContain('Entorpecer')
    expect(inativo).not.toContain('Entorpecer')
    expect(inativo).toBe(await proj(carlos))
  })
})

describe('inativo não concede os efeitos (motor de regras real)', () => {
  const sociedades = async (fm: Record<string, any>) => {
    const { projection } = await projectHeroRules(aplicarInativos(fm), catalog, async (id) => load(id))
    const d = projection.derivedFm as Record<string, any>
    return Number(d.Pericias.Lista.find((r: any) => r.Nome === 'Sociedades')?.Bonus_Item ?? 0)
  }
  const comColar = (extra: Record<string, unknown> = {}) => ({
    ...carlos,
    Inventario: {
      ...carlos.Inventario,
      Tesouros: [...(carlos.Inventario.Tesouros as string[]).filter((t) => !/Colar da Elo/.test(t)), '[[Colar da Eloquência|Colar da Eloquência (Latim) (Experiente)]]'],
      ...extra,
    },
  })
  it('Colar da Eloquência: ativo dá +2 em Sociedades; inativo, 0', async () => {
    const f = comColar()
    expect(await sociedades(f)).toBe(2)
    const idx = (f.Inventario.Tesouros as string[]).length - 1
    const w = Object.fromEntries(alternarTesouro(f, idx).map(([p, v]) => [p.replace('Inventario.', ''), v]))
    expect(await sociedades(comColar(w))).toBe(0)
  })
  it('Broche como implemento: Inativo:true tira o bônus de Atuação', async () => {
    const atuacao = async (inativo: boolean) => {
      const fm = {
        ...carlos,
        Inventario: {
          ...carlos.Inventario,
          Tesouros: (carlos.Inventario.Tesouros as string[]).filter((t) => !/Foco da/.test(t)),
          Implementos: [{ Nome: '[[Broche Artístico]]', Propriedade: '', Categoria: '[[Adepto]]', Fonte: 'Manual', ...(inativo ? { Inativo: true } : {}) }],
        },
      }
      const { projection } = await projectHeroRules(aplicarInativos(fm), catalog, async (id) => load(id))
      const d = projection.derivedFm as Record<string, any>
      return Number(d.Oficios.Lista.find((r: any) => r.Nome === 'Atuacao')?.Bonus_Item ?? 0)
    }
    expect(await atuacao(false)).toBe(1)
    expect(await atuacao(true)).toBe(0)
  })
  it('aplicarInativos é idempotente', () => {
    const f = comColar()
    const idx = (f.Inventario.Tesouros as string[]).length - 1
    const w = Object.fromEntries(alternarTesouro(f, idx).map(([p, v]) => [p.replace('Inventario.', ''), v]))
    const uma = aplicarInativos(comColar(w))
    expect(aplicarInativos(uma)).toBe(uma)
    expect(JSON.stringify(uma)).not.toContain('Colar da Eloquência (Latim)')
  })
})
