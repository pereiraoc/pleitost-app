// @vitest-environment node
// Concessões revogadas pela vault (2026-12): o Colar da Eloquência não concede
// mais a magia Compreender Idioma (e perdeu `usos`). Fichas já salvas guardam
// `"[[Compreender Idiomas]]": "Tesouro.[[Colar da Eloquência]]"` + o contador
// `tes:Colar da Eloquência|tier:X` — a migração na leitura tira os dois, sem
// mexer no inventário nem no bônus de perícia do colar. Também cobre o renome
// Pedido Puro → Renomado Negociador (Maestria + Planejamento).
import { describe, expect, it } from 'vitest'
import { migrarFichaLegada, migrarRenomesDaVault, CONCESSOES_REVOGADAS } from '../src/rules/renomes-vault'

const fichaViva = () => ({
  Classe: '[[Bardo]]',
  'Nível': 8,
  Magias: {
    Lista: [
      { Nome: 'Arcana Negra', Lista: [{ '[[Luz]]': 'Slot.B' }, { '[[Compreender Idiomas]]': 'Slot.E' }] },
      {
        Nome: 'Tesouros',
        Lista: [
          { '[[Visão no Escuro]]': 'Tesouro.[[Amplificador Audiovisual]]' },
          { '[[Compreender Idiomas]]': 'Tesouro.[[Colar da Eloquência]]' },
          { '[[Compreender Idioma|Idiomas]]': 'Tesouro.[[Colar da Eloquência]]' },
        ],
      },
    ],
  },
  Pericias: {
    Lista: [
      { Nome: 'Sociedades', Incrementos: [{ Bonus_Item: 'Regra.[[Colar da Eloquência]]' }] },
      { Nome: 'Diplomacia', Maestria: '[[Pedido Puro]]' },
    ],
  },
  Inventario: { Tesouros: ['[[Colar da Eloquência|Colar da Eloquência (Latim) (Experiente)]]'] },
  Planejamento: { gastosSlots: [{ nivel: 8, tipo: 'maestria', alvo: '[[Pedido Puro]]', contexto: 'Diplomacia' }] },
  Interativa: {
    Usos_Recursos: {
      'tes:Colar da Eloquência|tier:E': 1,
      'tes:Sensor Arcano|tier:E': 1,
    },
  },
})

describe('concessões revogadas (Colar da Eloquência → Compreender Idioma)', () => {
  it('tira a magia concedida pelo tesouro (nome antigo e novo) e o contador órfão', () => {
    const out = migrarFichaLegada(fichaViva())
    const s = JSON.stringify(out)
    expect(s).not.toContain('Tesouro.[[Colar da Eloquência]]')
    expect(s).not.toContain('tes:Colar da Eloquência')
    const tes = (out as any).Magias.Lista[1].Lista
    expect(tes).toEqual([{ '[[Visão no Escuro]]': 'Tesouro.[[Amplificador Audiovisual]]' }])
    expect((out as any).Interativa.Usos_Recursos).toEqual({ 'tes:Sensor Arcano|tier:E': 1 })
  })
  it('preserva inventário, bônus de perícia do colar e a magia aprendida por slot', () => {
    const s = JSON.stringify(migrarFichaLegada(fichaViva()))
    expect(s).toContain('Colar da Eloquência (Latim) (Experiente)')
    expect(s).toContain('Regra.[[Colar da Eloquência]]')
    expect(s).toContain('"[[Compreender Idioma]]":"Slot.E"')
  })
  it('Pedido Puro → Renomado Negociador em Maestria e Planejamento', () => {
    const s = JSON.stringify(migrarFichaLegada(fichaViva()))
    expect(s).not.toContain('Pedido Puro')
    expect(s).toContain('"Maestria":"[[Renomado Negociador]]"')
    expect(s).toContain('"alvo":"[[Renomado Negociador]]"')
  })
  it('idempotente e MESMO objeto quando não há o que revogar', () => {
    const uma = migrarFichaLegada(fichaViva())
    expect(migrarFichaLegada(uma)).toBe(uma)
    const limpa = { Magias: { Lista: [{ Nome: 'Tesouros', Lista: [{ '[[Luz]]': 'Tesouro.[[Sensor Arcano]]' }] }] } }
    expect(migrarRenomesDaVault(limpa)).toBe(limpa)
  })
  it('a tabela cobre só o par origem/nota declarado', () => {
    expect(CONCESSOES_REVOGADAS).toEqual([
      { origem: 'Colar da Eloquência', nota: 'Compreender Idioma' },
    ])
  })
})
