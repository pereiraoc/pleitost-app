// @vitest-environment node
// Imbuição em "SÓ O BÔNUS" (Inativo: true na linha da peça): o bônus numérico
// fica, os EFEITOS ATIVÁVEIS (Efeitos_Interativos + usos da nota da imbuição)
// somem. Regra: Tesouros.md "### Imbuições" — usar os efeitos ativáveis é o
// que faz a imbuição contar no limite. Docs REAIS da vault (Imbuição Incendiária).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import type { IndexManifest, VaultDoc } from '../src/data/types'
import { collectDescriptors, collectEffectTargets, CONDICOES_FOLDER } from '../src/interativa/hero-context'
import { buildDescansoUsoItems } from '../src/components/ficha/descanso'
import { str, wikiTarget } from '../src/components/ficha/hero-model'
import { efeitosAtivaveisEmUso } from '../src/rules/equipamentos-magicos'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const load = (id: string): VaultDoc => JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc
const refDoc = (v: unknown): VaultDoc | undefined => {
  const t = wikiTarget(str(v))
  if (!t) return undefined
  const r = catalog.resolve(t)
  return r.kind === 'doc' ? load(r.id) : undefined
}
const condicaoDocs = catalog.content.filter((e) => e.id.startsWith(CONDICOES_FOLDER) && e.basename !== 'Condições').map((e) => load(e.id))

const IMB = '[[Imbuição Incendiária]]'
const fmCom = (inativo: boolean, escudoImb = false): Record<string, unknown> => ({
  Nível: 5,
  Inventario: {
    Armas: {
      Lista: [
        { Nome: '[[Espada Longa]]', Categoria: '[[Adepto]]', Propriedade: IMB, Bonus_Item: 1, ...(inativo ? { Inativo: true } : {}) },
      ],
    },
    Armadura: {},
    Escudo: escudoImb ? { Nome: '[[Escudo Médio]]', Propriedade: IMB, ...(inativo ? { Inativo: true } : {}) } : {},
  },
})
const labels = (fm: Record<string, unknown>) =>
  collectDescriptors({ fm, refDoc, condicaoDocs }).map((d) => d.label)

describe('imbuição ativável desligada (SÓ O BÔNUS)', () => {
  it('helper: só Inativo:true desliga', () => {
    expect(efeitosAtivaveisEmUso({})).toBe(true)
    expect(efeitosAtivaveisEmUso({ Inativo: true })).toBe(false)
  })
  it('ligada: efeito interativo da imbuição presente', () => {
    expect(labels(fmCom(false))).toContain('Imbuição Incendiária Ativa')
  })
  it('desligada: efeito interativo ausente; a arma continua alvo (bônus numérico)', () => {
    const fm = fmCom(true)
    expect(labels(fm)).not.toContain('Imbuição Incendiária Ativa')
    const alvos = collectEffectTargets(fm)
    expect(alvos.some((a) => a.includes('Espada Longa'))).toBe(true)
    expect(alvos.some((a) => a.includes('Incendiária'))).toBe(false)
    expect((fm.Inventario as any).Armas.Lista[0].Bonus_Item).toBe(1)
  })
  it('escudo/armadura: idem', () => {
    expect(labels(fmCom(false, true))).toContain('Imbuição Incendiária Ativa')
    const fm = fmCom(true, true)
    ;(fm.Inventario as any).Armas.Lista = []
    expect(labels(fm)).not.toContain('Imbuição Incendiária Ativa')
  })
  it('usos da imbuição: presentes ligada, ausentes desligada', () => {
    const chave = (fm: Record<string, unknown>) =>
      buildDescansoUsoItems(fm, refDoc).filter((i) => i.key.includes('prop:'))
    expect(chave(fmCom(false)).length).toBe(1)
    expect(chave(fmCom(true)).length).toBe(0)
  })
})
