// #605 — Encorajar / Retomar Fôlego mostram quanto recuperam: o campo
// estruturado `recupera:: EH 3 + 1d6/proficiência` da nota da ação (fonte de
// verdade) + o nº de níveis de proficiência da perícia da linha.
import { describe, expect, it } from 'vitest'
import { recuperacaoDaAcao } from '../src/components/ficha/acoes-pericia'
import type { VaultDoc } from '../src/data/types'

const doc = (recupera?: unknown): VaultDoc =>
  ({ inlineFields: recupera === undefined ? {} : { recupera }, frontmatter: {} }) as unknown as VaultDoc

describe('recuperacaoDaAcao (#605)', () => {
  const campo = 'EH 3 + 1d6/proficiência'
  it('Adepto 1d6+3, Experiente 2d6+3, Mestre 3d6+3', () => {
    expect(recuperacaoDaAcao(doc(campo), 'A')).toEqual({ expr: '1d6+3', recurso: 'EH' })
    expect(recuperacaoDaAcao(doc(campo), 'E')).toEqual({ expr: '2d6+3', recurso: 'EH' })
    expect(recuperacaoDaAcao(doc(campo), 'M')).toEqual({ expr: '3d6+3', recurso: 'EH' })
  })
  it('sem proficiência → null', () => {
    expect(recuperacaoDaAcao(doc(campo), 'N')).toBeNull()
  })
  it('campo ausente ou malformado → null', () => {
    expect(recuperacaoDaAcao(doc(), 'E')).toBeNull()
    expect(recuperacaoDaAcao(doc('EH 3 + 1d6'), 'E')).toBeNull()
    expect(recuperacaoDaAcao(doc('3 + 1d6/proficiência'), 'E')).toBeNull()
    expect(recuperacaoDaAcao(doc(42), 'E')).toBeNull()
  })
})
