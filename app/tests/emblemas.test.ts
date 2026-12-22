// Emblemas dos lugares (E17, p6-177): lidos pelo nome do lugar.
import { describe, expect, it } from 'vitest'
import { buildAssetIndex } from '../src/data/assets'
import { caminhoEmblema, cssUrl, emblemaDe, emblemasDoLugar } from '../src/data/emblemas'
import type { AssetEntry } from '../src/data/types'

const NOMES = ["Baar'Shava", 'Líciae', 'Cúpula dos Céus', 'Federação Áurea', 'Pedra Fina', 'Lilá']
function ent(path: string): AssetEntry {
  const basename = path.split('/').pop()!
  return { path, basename, copiedTo: `assets/${path}`, sha256: 'x', referencedBy: [], orphan: true, ambiguous: false } as AssetEntry
}
const index = buildAssetIndex({
  counts: { total: 0, referenced: 0, orphan: 0, missing: 0, cifradas: 0 },
  // o mesmo nome também existe fora da pasta transparent (desenho colorido):
  // não pode ser pego.
  assets: [
    ...NOMES.map((n) => ent(caminhoEmblema(n))),
    ent('Recursos e Mídia/Imagens/Emblemas/Mapa-bw.png'),
    ent('Recursos e Mídia/Imagens/Emblemas/Safira-bw.png'),
  ],
  missing: [],
  cifrados: [],
} as never)

describe('emblemas dos lugares', () => {
  it('acha pelo nome, com acento e apóstrofo, em NFC ou NFD', () => {
    for (const n of NOMES) {
      expect(emblemaDe(index, n)?.basename).toBe(`${n}-bw.png`)
      expect(emblemaDe(index, n.normalize('NFD'))?.basename).toBe(`${n}-bw.png`)
    }
  })
  it('lugar sem desenho (ou só com desenho fora da pasta transparent) fica sem', () => {
    expect(emblemaDe(index, 'Safira')).toBeNull()
    expect(emblemaDe(index, 'Lugar Qualquer')).toBeNull()
    expect(emblemaDe(undefined, 'Líciae')).toBeNull()
    expect(emblemaDe(index, null)).toBeNull()
  })
  it('cidade mostra o seu e o da nação; a nação só o dela', () => {
    const cadeia = [
      { basename: 'Mundo Livre', subtipo: 'Mundo' },
      { basename: 'Federação Áurea', subtipo: 'Nação' },
      { basename: 'Pedra Fina', subtipo: 'Região' },
    ]
    const r = emblemasDoLugar(index, "Baar'Shava", 'Capital', cadeia)
    expect(r.proprio?.basename).toBe("Baar'Shava-bw.png")
    expect(r.nacao?.nome).toBe('Federação Áurea')
    const n = emblemasDoLugar(index, 'Federação Áurea', 'Nação', cadeia.slice(0, 1))
    expect(n.proprio?.basename).toBe('Federação Áurea-bw.png')
    expect(n.nacao).toBeNull()
    const sem = emblemasDoLugar(index, 'Lugar Qualquer', 'Capital', cadeia)
    expect(sem.proprio).toBeNull()
    expect(sem.nacao?.nome).toBe('Federação Áurea')
  })
  it('cssUrl escapa aspas e deixa o apóstrofo', () => {
    expect(cssUrl("a/Baar'Shava-bw.png")).toBe('url("a/Baar\'Shava-bw.png")')
    expect(cssUrl('a"b')).toBe('url("a%22b")')
  })
})
