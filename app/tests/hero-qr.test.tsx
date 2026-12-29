// @vitest-environment jsdom
// HERÓI EM QR CODE: leva as escolhas da ficha e nasce como OUTRO personagem —
// nada do que o original viveu (sessão, marcas, anotações, grupo) vai junto.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jsQR from 'jsqr'
import qrcode from 'qrcode-generator'
import {
  base45,
  criarHeroiDoQr,
  deBase45,
  escolhasDaFicha,
  heroiDaLeitura,
  partesDoHeroi,
  somarParte,
  type Leitura,
} from '../src/data/hero-qr'
import { __resetLocalStoreForTests, createLocalEntity, getLocalEntity, localEntitiesOfKind } from '../src/data/local-entities'
import { CatalogProvider } from '../src/data/CatalogContext'
import type { Catalog } from '../src/data/catalog'
import { ImportarModal } from '../src/components/creatures/ImportarModal'
import { ExportarQrModal } from '../src/components/creatures/ExportarQrModal'

type Fm = Record<string, Record<string, unknown>>
const pasta = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/heroes')
const fichas = fs.readdirSync(pasta).map((f) => {
  const d = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')) as { basename: string; frontmatter: Fm }
  return { nome: d.basename, frontmatter: d.frontmatter }
})
const pind = fichas.find((f) => f.nome === 'Pind Bund')!

beforeEach(() => {
  window.localStorage.clear()
  __resetLocalStoreForTests()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** O QR desenhado e lido de volta por um leitor de verdade. */
function fotografar(texto: string): string | undefined {
  const qr = qrcode(0, 'L')
  qr.addData(texto, 'Alphanumeric')
  qr.make()
  const n = qr.getModuleCount()
  const escala = 4
  const lado = (n + 8) * escala
  const px = new Uint8ClampedArray(lado * lado * 4).fill(255)
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const [my, mx] = [Math.floor(y / escala) - 4, Math.floor(x / escala) - 4]
      if (my >= 0 && mx >= 0 && my < n && mx < n && qr.isDark(my, mx)) px.fill(0, (y * lado + x) * 4, (y * lado + x) * 4 + 3)
    }
  }
  return jsQR(px, lado, lado)?.data
}

async function lerTudo(partes: string[]) {
  let l: Leitura | null = null
  for (const p of partes) l = somarParte(l, p)
  return heroiDaLeitura(l!)
}

describe('escolhas da ficha', () => {
  it('leva a build inteira e deixa o que foi vivido', () => {
    const e = escolhasDaFicha(pind.frontmatter) as Fm
    for (const k of ['Nível', 'Classe', 'Sintonia', 'Atributos', 'Pericias', 'Oficios', 'Habilidades', 'Tecnicas', 'Magias']) {
      expect(e[k], k).toEqual(pind.frontmatter[k])
    }
    expect(e.Inventario!.Tesouros).toEqual(pind.frontmatter.Inventario!.Tesouros)
    expect(e.Biografia!.Passado).toBe('Coveiro')
    expect(e.grupo).toEqual([])
    expect(e.Experiencia).toEqual({ Marcas: [], Reconhecimentos: [] })
    expect(e.Biografia).not.toHaveProperty('Anotacoes')
    expect(e.Inventario).not.toHaveProperty('Tesouros_Especiais')
    const viva = e.Interativa as Record<string, Record<string, unknown>>
    expect(viva.Recursos_Restantes).toEqual({ Moral_Temporaria: 0, Escudo_Dano: 0 })
    expect(viva.Usos_Recursos).toEqual({})
    expect(viva).not.toHaveProperty('Invocacoes_Ativas')
  })

  it('o texto do QR não carrega anotação, marca nem grupo do original', async () => {
    const h = await lerTudo(await partesDoHeroi({ ...pind, mundo: 'fantasia' }))
    const tudo = JSON.stringify(h)
    for (const s of ['panquecas', 'Ordem Solar', 'Affonso', 'Orelha de Goblin']) expect(tudo).not.toContain(s)
  })
})

describe('partes do QR', () => {
  it.each(fichas)('$nome vai e volta, em qualquer ordem e com repetição', async ({ nome, frontmatter }) => {
    const partes = await partesDoHeroi({ nome, mundo: 'fantasia', frontmatter })
    const h = await lerTudo([partes[0]!, ...[...partes].reverse(), partes[0]!])
    expect(h.nome).toBe(nome)
    expect(h.frontmatter).toEqual(JSON.parse(JSON.stringify(escolhasDaFicha(frontmatter))))
  })

  it('cada parte é lida de volta por um leitor de QR', async () => {
    for (const p of await partesDoHeroi({ ...pind, mundo: 'fantasia' })) expect(fotografar(p)).toBe(p)
  })

  it('parte de outro herói recomeça; QR qualquer é ignorado; parte trocada é recusada', async () => {
    const a = await partesDoHeroi({ ...pind, mundo: 'fantasia' })
    const b = await partesDoHeroi({ ...pind, nome: 'Outro', mundo: 'fantasia' })
    const l = somarParte(somarParte(null, a[0]!), b[1]!)!
    expect([...l.partes.keys()]).toEqual([2])
    expect(somarParte(l, 'https://exemplo.com')).toBeNull()
    const ruim = a.map((p, i) => (i ? p : p.slice(0, -2) + 'ZZ'))
    await expect(lerTudo(ruim)).rejects.toThrow(/leitura/)
  })

  it('base45 volta igual, com tamanho par e ímpar', () => {
    for (const n of [0, 1, 2, 7, 256]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 255)
      expect(deBase45(base45(b))).toEqual(b)
    }
  })
})

describe('importar cria outro personagem', () => {
  it('id novo, nome sem colisão e original intacto', async () => {
    const id = createLocalEntity('Heroi', pind.nome, pind.frontmatter, { session: { 'grupos.ativo': 'x' } })
    const h = await lerTudo(await partesDoHeroi({ ...pind, mundo: 'fantasia' }))
    const novo = criarHeroiDoQr(h, [pind.nome])
    expect(novo).not.toBe(id)
    expect(getLocalEntity(novo)!.basename).toBe('Pind Bund (cópia)')
    expect(getLocalEntity(novo)!.session).toEqual({})
    expect(getLocalEntity(id)!.frontmatter).toEqual(pind.frontmatter)
    expect(localEntitiesOfKind('Heroi')).toHaveLength(2)
  })
})

describe('tela de exportar', () => {
  it('mostra o QR e reveza as partes', async () => {
    render(<ExportarQrModal nome={pind.nome} frontmatter={pind.frontmatter} onClose={() => {}} />)
    const img = await screen.findByRole('img', { name: /partes em rodízio/ })
    const antes = img.innerHTML
    await waitFor(() => expect(screen.getByRole('img').innerHTML).not.toBe(antes))
  })
})

describe('tela de importar', () => {
  /** Câmera de mentira: cada quadro devolve o próximo texto da lista. */
  function camera(quadros: string[]) {
    const parar = vi.fn()
    let i = 0
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats = async () => ['qr_code']
        detect = async () => [{ rawValue: quadros[i++ % quadros.length]! }]
      },
    )
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop: parar }] }) },
      configurable: true,
    })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    return parar
  }
  const abrir = (onImported: (id: string) => void) => {
    render(
      <CatalogProvider catalog={{ folderByPath: new Map() } as unknown as Catalog}>
        <ImportarModal kind="Heroi" folder="x" mesclaComABase={false} onClose={() => {}} onImported={onImported} />
      </CatalogProvider>,
    )
    fireEvent.click(screen.getByText(/Ler QR code/))
  }

  it('lê as partes, cria um herói só e desliga a câmera', async () => {
    const parar = camera(await partesDoHeroi({ ...pind, mundo: 'fantasia' }))
    const pronto = vi.fn()
    abrir(pronto)
    await waitFor(() => expect(pronto).toHaveBeenCalledTimes(1))
    expect(localEntitiesOfKind('Heroi').map((h) => h.basename)).toEqual(['Pind Bund'])
    cleanup()
    expect(parar).toHaveBeenCalled()
  })

  it('herói de outro mundo é recusado, sem criar nada', async () => {
    camera(await partesDoHeroi({ ...pind, mundo: 'outro' as never }))
    abrir(vi.fn())
    expect((await screen.findByRole('alert')).textContent).toMatch(/outro mundo/)
    expect(localEntitiesOfKind('Heroi')).toHaveLength(0)
  })

  it('câmera bloqueada explica o que fazer', async () => {
    camera(['x'])
    navigator.mediaDevices.getUserMedia = async () => {
      throw Object.assign(new Error('não'), { name: 'NotAllowedError' })
    }
    abrir(vi.fn())
    expect((await screen.findByRole('alert')).textContent).toMatch(/Libere a câmera/)
  })
})
