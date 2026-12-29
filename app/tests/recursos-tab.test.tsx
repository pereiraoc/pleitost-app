// @vitest-environment jsdom
// Aba RECURSOS v3 (2026-09-08): custo de vida numa tela só — três seções
// colapsáveis (ordem do contexto) que mostram o total do eixo mesmo fechadas;
// dentro, os planos em lista vertical (linha-rádio, valor alinhado) e a
// POSSE com a manutenção da nota; total do mês + fechar o mês no topo. Sem
// "ouro", sem número de classe, sem estoque, sem saldo de TRI. Dataset REAL
// da POA como oráculo (pula se ausente).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { DetailProvider } from '../src/data/detail-context'
import { setActiveContexto } from '../src/data/reskin'
import type { ContextoDef } from '../src/data/context-def'
import type { IndexManifest, VaultDoc } from '../src/data/types'
import { __resetHeroStoreMemoryForTests, writeHeroEdit } from '../src/data/hero-store'
import { abaFichaVisivel } from '../src/data/familia'
import { CHAR_TABS, TITLES } from '../src/components/layout/design-nav'
import { RecursosTab } from '../src/components/ficha/RecursosTab'
import { RECURSOS_FM } from '../src/recursos/hero-recursos'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const cyberDir = path.join(path.dirname(appDir), 'vault-data-cyberpunk')
const heroesDir = path.join(appDir, 'tests', 'fixtures', 'heroes')
const temDataset = fs.existsSync(path.join(cyberDir, 'contexto.json')) && fs.existsSync(path.join(cyberDir, 'Contexto/Recursos/Serviços/TRI Prata.json'))

const CARLOS_ID = 'Sistema/Criaturas/Heróis/Carlos Facão de Andradas'

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

let catalog: ReturnType<typeof buildCatalog>
let def: ContextoDef
let carlos: VaultDoc

beforeAll(() => {
  if (!window.localStorage) {
    Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
  }
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data(-cyberpunk)?\//, ''))
    const file = path.join(cyberDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
  if (!temDataset) return
  const manifest = JSON.parse(fs.readFileSync(path.join(cyberDir, 'index.json'), 'utf8')) as IndexManifest
  def = JSON.parse(fs.readFileSync(path.join(cyberDir, 'contexto.json'), 'utf8')) as ContextoDef
  catalog = { ...buildCatalog(manifest), contextoDef: def }
  carlos = JSON.parse(fs.readFileSync(path.join(heroesDir, 'Carlos Facão de Andradas.json'), 'utf8')) as VaultDoc
})
beforeEach(() => {
  window.localStorage.clear()
  __resetHeroStoreMemoryForTests()
})
afterEach(() => {
  cleanup()
  setActiveContexto(null)
})

function montar() {
  return render(
    <MemoryRouter>
      <CatalogProvider catalog={catalog}>
        <DetailProvider>
          <RecursosTab doc={carlos} />
        </DetailProvider>
      </CatalogProvider>
    </MemoryRouter>,
  )
}
const custoMes = () => (document.querySelector('[data-custo-mes]') as HTMLElement).dataset.custoMes
const eixo = (papel: string) => document.querySelector(`[data-eixo="${papel}"]`) as HTMLElement
const valorEixo = (papel: string) => (eixo(papel).querySelector('[data-eixo-valor]') as HTMLElement).dataset.eixoValor

describe('gate da aba RECURSOS', () => {
  it('CHAR_TABS/TITLES declaram a aba logo abaixo de ANOTAÇÕES; visível só com recursos no contexto', () => {
    const ids = CHAR_TABS.map((t) => t.id)
    expect(ids.indexOf('recursos')).toBe(ids.indexOf('anotacoes') + 1)
    expect(TITLES.recursos).toBe('RECURSOS')
    setActiveContexto(null)
    expect(abaFichaVisivel('Heroi', 'recursos')).toBe(false)
    if (!temDataset) return
    setActiveContexto(def)
    expect(abaFichaVisivel('Heroi', 'recursos')).toBe(true)
    expect(abaFichaVisivel('CompanheiroAnimal', 'recursos')).toBe(false)
  })
})

describe('o que o mês trouxe (regalia do Mago)', () => {
  const secao = () => document.querySelector('[data-secao="peca-do-mes"]') as HTMLElement
  const opcoes = () => [...secao().querySelectorAll('[data-opcao]')].map((o) => o.getAttribute('data-opcao'))

  it('mostra as três, fica com uma, o dinheiro entra no saldo e desfazer volta', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    writeHeroEdit(CARLOS_ID, 'fm', 'Classe', '[[Mago]]', { channel: 'imediato', origem: 'test' })
    writeHeroEdit(CARLOS_ID, 'fm', 'Nível', 1, { channel: 'imediato', origem: 'test' })
    writeHeroEdit(CARLOS_ID, 'fm', 'Inventario.Ouro', 50, { channel: 'imediato', origem: 'test' })
    montar()
    await screen.findByText('Fica com um dos três.', {}, { timeout: 15000 })
    await vi.waitFor(() => expect(opcoes()).toEqual(['item', 'consumivel', 'dinheiro']))
    expect(within(secao()).getByText('Cz$ 1.000')).toBeTruthy()
    fireEvent.click(within(secao().querySelector('[data-opcao="dinheiro"]') as HTMLElement).getByRole('button'))
    expect(opcoes()).toEqual([])
    expect(screen.getAllByText('Cz$ 51.000').length).toBeGreaterThan(0)
    fireEvent.click(within(secao()).getByText('Desfazer'))
    expect(opcoes()).toHaveLength(3)
    expect(screen.getAllByText('Cz$ 50.000').length).toBeGreaterThan(0)
    fireEvent.click(within(secao().querySelector('[data-opcao="item"]') as HTMLElement).getByRole('button'))
    const dado = vi.spyOn(Math, 'random')
    dado.mockReturnValue(0.5)
    fireEvent.click(within(secao()).getByText(/Amanheceu/))
    expect(secao().querySelector('[data-rolagem]')!.textContent).toMatch(/1d6 deu 4\. Aguentou/)
    dado.mockReturnValue(0)
    fireEvent.click(within(secao()).getByText(/^Usei/))
    dado.mockRestore()
    expect(within(secao()).getByText('ACABOU')).toBeTruthy()
    expect(within(secao()).queryByRole('button')).toBeNull()
  })

  it('classe sem peça do mês não ganha a seção', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    expect(secao()).toBeNull()
  })
})

describe('RecursosTab v3 (dataset real da POA)', () => {
  it('três seções na ordem do contexto com o total no sumário; planos em linhas-rádio; classe só pelo nome; fechar o mês', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    writeHeroEdit(CARLOS_ID, 'fm', 'Inventario.Ouro', 50, { channel: 'imediato', origem: 'test' })
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    // ordem do contexto: Moradia, Transporte, Alimentação — cada uma um <details> com valor no sumário
    const secoes = [...document.querySelectorAll('details[data-eixo]')].map((d) => d.getAttribute('data-eixo'))
    expect(secoes).toEqual(['moradia', 'transporte', 'alimentacao'])
    expect(valorEixo('transporte')).toBe('0')
    // seis planos de transporte (planos TRI) com nome de classe SEM número
    const linhas = within(eixo('transporte')).getAllByRole('radio')
    expect(linhas.map((l) => l.getAttribute('data-classe'))).toEqual(['1', '2', '3', '4', '5', '6'])
    // degrau 1 = "Sem Passe", Cz$ 0 — o plano se chama pelo produto, não pela
    // classe social de quem compra (2026-09-12)
    expect(within(linhas[0]!).getByText(/Sem Passe/)).toBeTruthy()
    expect(within(linhas[0]!).getByText('Cz$ 0')).toBeTruthy()
    expect(within(linhas[0]!).queryByText(/Classe/)).toBeNull()
    // figura do recurso (embed da nota) ou o emoji do Tipo em cada linha de plano
    expect(within(eixo('transporte')).getAllByRole('radio').every((l) => l.querySelector('[data-recurso-figura]'))).toBe(true)
    expect(within(linhas[1]!).getAllByText(/TRI Bronze/).length).toBeGreaterThan(0)
    expect(within(linhas[1]!).getByText('Cz$ 1.500')).toBeTruthy()
    expect(screen.queryByText(/classe 2/i)).toBeNull()
    expect(screen.queryByText(/Humilde/)).toBeNull()
    fireEvent.click(linhas[2]!) // TRI Prata (degrau 3)
    expect(linhas[2]!.getAttribute('aria-checked')).toBe('true')
    // o plano vale o preço da nota: imposto de plano não existe à parte
    expect(valorEixo('transporte')).toBe('2500')
    expect(custoMes()).toBe('2500')
    // O Carlos é Bardo nível 7 — o Ídolo —, e a regalia dele GARANTE o
    // Apartamento: a Kitnet (degrau 4) fica travada abaixo do piso, e o eixo
    // vale os 15.000 do Apartamento, pagos pela marca.
    const kitnet = within(eixo('moradia')).getAllByRole('radio')[3]!
    expect(kitnet.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(kitnet)
    expect(valorEixo('moradia')).toBe('15000')
    expect(eixo('moradia').querySelector('[data-eixo-bolso]')!.getAttribute('data-eixo-bolso')).toBe('0')
    fireEvent.click(within(eixo('alimentacao')).getAllByRole('radio')[4]!) // Churrascaria (degrau 5)
    // do BOLSO: 2.500 (TRI Prata) + 0 (moradia é da marca) + 4.000 da
    // Churrascaria — o nv 4 do Ressonante garante a Lancheria (5.000), então
    // subir pra Churrascaria (9.000) cobra só a diferença.
    expect(custoMes()).toBe('6500')
    // abrir o mês: 6.500 → 7 pra cima, e entram 50 de renda: 50 − 7 + 50 = 93
    fireEvent.click(screen.getByText(/Abrir o mês/))
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 93.000')
    // nenhum "ouro" à mostra, nenhum saldo de TRI, nenhum estoque
    expect(document.body.textContent).not.toMatch(/\bouro\b/i)
    expect(document.querySelector('[data-tri]')).toBeNull()
  }, 30000)

  it('posse dentro do eixo com a manutenção da nota; vender devolve metade', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    writeHeroEdit(CARLOS_ID, 'fm', 'Inventario.Ouro', 20, { channel: 'imediato', origem: 'test' })
    writeHeroEdit(
      CARLOS_ID,
      'fm',
      RECURSOS_FM,
      {
        // 'Moradia Classe Média' é o nome ANTIGO da nota (hoje "Kitnet"): a
        // ficha guarda o nome do plano, e o `aliases` da nota mantém a escolha
        // salva de pé depois do rename (2026-09-12).
        estilos: { transporte: 'TRI Ouro', moradia: 'Moradia Classe Média', alimentacao: null },
        itens: [
          { nome: 'Gurgel Carajás', aba: 'Transporte', qtd: 1, estado: 'usado', pago: 150000 },
          { nome: 'Kitnet do Aeromóvel', aba: 'Moradia', qtd: 1, pago: 600000 },
        ],
      },
      { channel: 'imediato', origem: 'test' },
    )
    montar()
    await screen.findByText('Gurgel Carajás', {}, { timeout: 15000 })
    // O imposto (2026-09-13) sobe com o NÍVEL do bem e entra na manutenção,
    // que é onde IPVA e IPTU sempre moraram.
    // O imposto vive só na POSSE. transporte: TRI Ouro 5.000 (plano, sem
    //   imposto) + Carajás (nível 5) 3.000 +75% = 5.250, e o USADO paga ×1,5 à
    //   centena pra cima = 7.900. moradia: Apartamento 15.000 do piso, pago
    //   pela marca, + kitnet de posse (nível 4) 1.500 +30% = 1.950
    expect(valorEixo('transporte')).toBe('12900')
    expect(valorEixo('moradia')).toBe('16950')
    expect(custoMes()).toBe('14850') // 12.900 do transporte + 1.950 da posse
    const carro = screen.getByText('Gurgel Carajás').closest('[data-item]') as HTMLElement
    expect(within(carro).getByText('usado')).toBeTruthy()
    expect(within(carro).getByText('Cz$ 7.900')).toBeTruthy()
    fireEvent.click(within(carro).getByText(/Vender \+Cz\$ 75\.000/))
    expect(screen.queryByText('Gurgel Carajás')).toBeNull()
    expect(valorEixo('transporte')).toBe('5000') // só o TRI Ouro, pelo preço da nota
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 95.000')
    // alimentação não tem posse nem estoque
    expect(within(eixo('alimentacao')).queryByText(/POSSE/)).toBeNull()
  }, 30000)
})

describe('catálogo de posse (veículos e imóveis, com onde comprar)', () => {
  it('VEÍCULOS PRÓPRIOS / IMÓVEIS PRÓPRIOS aparecem mesmo sem posse; ver catálogo lista os recursos com preço e onde', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const transporte = eixo('transporte')
    expect(within(transporte).getByText(/VEÍCULOS PRÓPRIOS/)).toBeTruthy()
    expect(within(eixo('moradia')).getByText(/IMÓVEIS PRÓPRIOS/)).toBeTruthy()
    expect(within(eixo('alimentacao')).queryByText(/POSSE|PRÓPRIOS/)).toBeNull()
    fireEvent.click(within(transporte).getByText('ver catálogo'))
    const itens = transporte.querySelectorAll('[data-catalogo="transporte"] [data-catalogo-item]')
    expect(itens.length).toBeGreaterThan(20)
    const carajas = transporte.querySelector('[data-catalogo-item="Gurgel Carajás"]') as HTMLElement
    expect(within(carajas).getByText('Cz$ 400.000')).toBeTruthy() // preço de NOVO, sem usado
    expect(within(carajas).queryByText(/usado/)).toBeNull()
    expect(within(carajas).getByText('Concessionária Gurgel').closest('a')).not.toBeNull() // onde comprar
    expect(carajas.querySelector('[data-recurso-figura]')).not.toBeNull()
    // ordem por preço, do mais barato
    const precos = Array.from(itens).map((el) => el.textContent ?? '')
    expect(precos[0]).not.toContain('Cz$ 400.000')
    const moradia = eixo('moradia')
    fireEvent.click(within(moradia).getByText('ver catálogo'))
    const kitnet = moradia.querySelector('[data-catalogo-item="Kitnet do Aeromóvel"]') as HTMLElement
    expect(within(kitnet).getByText(/compra Cz\$ 600\.000/)).toBeTruthy()
    expect(within(kitnet).getByText(/Cz\$ 1\.500 \/ mês/)).toBeTruthy()
  }, 30000)

  it('catálogo agrupado por classe social, de baixo pra cima (ordem dos níveis do contexto), preço crescente dentro do grupo', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const transporte = eixo('transporte')
    fireEvent.click(within(transporte).getByText('ver catálogo'))
    const cat = transporte.querySelector('[data-catalogo="transporte"]') as HTMLElement
    const niveis = (def.recursos!.niveis as Record<string, string[]>).transporte
    // cabeçalhos = classes do contexto, em ordem crescente, só as que têm item
    const grupos = Array.from(cat.querySelectorAll('[data-catalogo-grupo]')).map((el) => el.getAttribute('data-catalogo-grupo') ?? '')
    expect(grupos.length).toBeGreaterThan(2)
    const idx = grupos.map((g) => niveis.indexOf(g))
    expect(idx.every((i) => i >= 0)).toBe(true)
    expect(idx).toEqual([...idx].sort((a, b) => a - b))
    // O degrau 1 ("Sem Passe") é a AUSÊNCIA de mensalidade, não uma faixa de
    // produto: o catálogo começa no degrau 2 (Carroça com Cavalo).
    expect(grupos[0]).toBe(niveis[1])
    expect(grupos).not.toContain(niveis[0])
    // cada item fica embaixo do cabeçalho da SUA classe: o Carajás (Nível 5) sob Classe Média Alta
    const carajas = cat.querySelector('[data-catalogo-item="Gurgel Carajás"]') as HTMLElement
    let cab: Element | null = carajas
    while (cab && !cab.hasAttribute('data-catalogo-grupo')) cab = cab.previousElementSibling
    expect(cab?.getAttribute('data-catalogo-grupo')).toBe(niveis[4])
    // dentro do grupo, preço crescente: Carajás (400.000) antes da Monza (700.000)
    const nomes = Array.from(cat.querySelectorAll('[data-catalogo-item]')).map((el) => el.getAttribute('data-catalogo-item'))
    expect(nomes.indexOf('Gurgel Carajás')).toBeLessThan(nomes.indexOf('Chevrolet Monza'))
    // o chip de classe sai da linha: a classe é o cabeçalho
    expect(within(carajas).queryByText(niveis[4])).toBeNull()
  }, 30000)
})

/* v4 (2026-09-08): abrir o mês na entrada, dívida nas fontes da vault, eixo
 * pago por terceiro e o que a garagem guarda. Dataset REAL da POA. */
describe('RecursosTab v4 — mês na entrada, dívida e regalia', () => {
  const montarCom = (fmRecursos: Record<string, unknown>, ouro = 500) => {
    setActiveContexto(def)
    writeHeroEdit(CARLOS_ID, 'fm', 'Inventario.Ouro', ouro, { channel: 'imediato', origem: 'test' })
    writeHeroEdit(CARLOS_ID, 'fm', RECURSOS_FM, fmRecursos, { channel: 'imediato', origem: 'test' })
    montar()
  }

  it('o plano cedido por terceiro aparece e não sai do bolso', async () => {
    if (!temDataset) return
    montarCom({ estilos: { transporte: 'TRI Ouro', moradia: 'Moradia Classe Média', alimentacao: null }, pagoPor: { moradia: 'a firma' } })
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const moradia = eixo('moradia')
    expect(within(moradia).getByText(/plano pago por a firma/)).toBeTruthy()
    // o eixo mostra o que sai do bolso (0), mas guarda o custo cheio no atributo
    // o piso do Ídolo (Apartamento) ganha da Moradia Classe Média escolhida
    expect(moradia.querySelector('[data-eixo-valor]')!.getAttribute('data-eixo-valor')).toBe('15000')
    expect(moradia.querySelector('[data-eixo-bolso]')!.getAttribute('data-eixo-bolso')).toBe('0')
    // do herói sai só o TRI Ouro, pelo preço da nota
    expect(custoMes()).toBe('5000')
  }, 30000)

  // IMPOSTO E DISFARCE (2026-09-13): o freio de quem sobe é conta, não trava.
  // Quem não quer pagar põe o bem no nome de outro — e o bem deixa de ser dele.
  it('o plano não paga imposto; a posse paga, e o eixo diz quanto', async () => {
    if (!temDataset) return
    montarCom({
      estilos: { transporte: null, moradia: 'Moradia Classe Alta', alimentacao: null },
      itens: [{ nome: 'Chevrolet Opala Diplomata', aba: 'Transporte', qtd: 1, pago: 900000 }],
    })
    await screen.findByText('Chevrolet Opala Diplomata', {}, { timeout: 15000 })
    // Condomínio é nível 6 e custa os 50.000 da nota, sem imposto somado
    expect(valorEixo('moradia')).toBe('50000')
    expect(within(eixo('moradia')).queryByText(/imposto/)).toBeNull()
    // já o Opala (nível 5) paga: 6.000 de manutenção + 75% = 10.500
    expect(valorEixo('transporte')).toBe('10500')
    expect(within(eixo('transporte')).getByText(/imposto Cz\$ 4\.500/)).toBeTruthy()
  }, 30000)

  it('pôr o carro no nome da facção troca o imposto pela fração, e o carro deixa de ser vendável', async () => {
    if (!temDataset) return
    montarCom({
      estilos: { transporte: null, moradia: null, alimentacao: null },
      itens: [{ nome: 'Gurgel Carajás', aba: 'Transporte', qtd: 1, pago: 400000 }],
    })
    await screen.findByText('Gurgel Carajás', {}, { timeout: 15000 })
    const carro = screen.getByText('Gurgel Carajás').closest('[data-item]') as HTMLElement
    // nível 5: manutenção 3.000 + 75% = 5.250
    expect(within(carro).getByText('Cz$ 5.250')).toBeTruthy()
    expect(within(carro).getByText(/Vender/)).toBeTruthy()
    const campo = within(carro).getByLabelText(/Em nome de quem/) as HTMLInputElement
    fireEvent.blur(campo, { target: { value: 'a facção' } })
    const depois = screen.getByText('Gurgel Carajás').closest('[data-item]') as HTMLElement
    // sem imposto, mas paga metade dele a quem segura: 3.000 + 1.125 = 4.125
    expect(within(depois).getByText('Cz$ 4.125')).toBeTruthy()
    expect(within(depois).getByText(/no nome de a facção/)).toBeTruthy()
    expect(within(depois).queryByText(/Vender/)).toBeNull()
  }, 30000)

  it('Comprar debita e Adicionar não; o posto à mão sai sem devolver dinheiro', async () => {
    if (!temDataset) return
    montarCom({ estilos: { transporte: null, moradia: null, alimentacao: null } }, 500)
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    fireEvent.click(within(eixo('transporte')).getByText(/ver catálogo/))
    const linha = document.querySelector('[data-catalogo-item="Gurgel Carajás"]') as HTMLElement
    expect(linha).toBeTruthy()
    fireEvent.click(within(linha).getByText(/^Adicionar$/))
    const posto = document.querySelector('[data-item="Gurgel Carajás"]') as HTMLElement
    expect(within(posto).getByText(/posto à mão/)).toBeTruthy()
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 500.000') // nada saiu
    fireEvent.click(within(posto).getByText('Tirar'))
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 500.000') // nada voltou
    // e Comprar, esse sim, debita o preço de tabela
    fireEvent.click(within(document.querySelector('[data-catalogo-item="Gurgel Carajás"]') as HTMLElement).getByText(/^Comprar/))
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 100.000') // 500 − 400
  }, 30000)

  // A REGALIA SE ENTREGA SOZINHA (2026-09-13): o Carlos é Bardo nível 7, o
  // Ídolo — a marca paga o Apartamento e os direitos rendem Cz$ 40.000/mês.
  // Antes disso, nada disso existia na ficha: o jogador digitava à mão.
  it('o piso da regalia aparece marcado, trava o que está abaixo e diz quem paga', async () => {
    if (!temDataset) return
    montarCom({ estilos: { transporte: null, moradia: null, alimentacao: null } })
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const moradia = eixo('moradia')
    const linhas = within(moradia).getAllByRole('radio')
    // Apartamento é o degrau 5: marcado sem nada salvo, e os quatro abaixo travados
    expect(linhas[4]!.getAttribute('aria-checked')).toBe('true')
    expect(linhas.slice(0, 4).every((l) => l.getAttribute('aria-disabled') === 'true')).toBe(true)
    expect(within(moradia).getByText(/plano pago por a marca/)).toBeTruthy()
    expect(moradia.querySelector('[data-eixo-bolso]')!.getAttribute('data-eixo-bolso')).toBe('0')
    // e clicar num travado não muda nada, só avisa
    fireEvent.click(linhas[1]!)
    expect(moradia.querySelector('[data-eixo-bolso]')!.getAttribute('data-eixo-bolso')).toBe('0')
    expect(screen.getByRole('status').textContent).toMatch(/não dá pra descer/)
  }, 30000)

  it('a renda da regalia aparece no topo e entra ao abrir o mês', async () => {
    if (!temDataset) return
    montarCom({ estilos: { transporte: null, moradia: null, alimentacao: null } }, 0)
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    // 40.000 de direitos autorais + 10.000 que a marca repassa pelo carro
    expect(document.querySelector('[data-custo-renda]')!.getAttribute('data-custo-renda')).toBe('50000')
    expect(screen.getByText(/RENDA/)).toBeTruthy()
    // saldo zero, e ainda assim abre o mês: a renda cai antes da checagem
    fireEvent.click(screen.getByText(/Abrir o mês/))
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 50.000')
  }, 30000)

  it('pega empréstimo numa fonte da vault, mostra a parcela e quita', async () => {
    if (!temDataset) return
    montarCom({ estilos: { transporte: null, moradia: 'Moradia Classe Média', alimentacao: null } }, 0)
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const dividas = document.querySelector('[data-secao="dividas"]') as HTMLElement
    expect(dividas).not.toBeNull()
    fireEvent.change(within(dividas).getByLabelText('Fonte de crédito'), { target: { value: 'Agiota da Facção' } })
    fireEvent.change(within(dividas).getByLabelText('Quanto pegar'), { target: { value: '150000' } })
    fireEvent.click(within(dividas).getByText(/Pegar Cz\$ 150\.000/))
    // o principal entra na ficha e a parcela do mês aparece: 20% de 150.000 + um décimo
    expect(screen.getByText(/NA FICHA/).textContent).toContain('Cz$ 150.000')
    const linha = document.querySelector('[data-divida="Agiota da Facção"]') as HTMLElement
    expect(within(linha).getByText('juros Cz$ 30.000')).toBeTruthy()
    expect(within(linha).getByText('amortiza Cz$ 15.000')).toBeTruthy()
    // e entra no total do mês, junto do plano de moradia
    expect(custoMes()).toBe('45000') // só a parcela: a moradia do Ídolo é da marca
    fireEvent.click(within(linha).getByText('Quitar'))
    expect(document.querySelector('[data-divida="Agiota da Facção"]')).toBeNull()
    expect(custoMes()).toBe('0')
  }, 30000)

  it('veículo sem vaga na moradia dorme na rua', async () => {
    if (!temDataset) return
    montarCom({
      // A vaga sai do plano EFETIVO: o Carlos é o Ídolo, e o piso da regalia
      // dele é o Apartamento, que guarda DOIS. Ler só o nome salvo faria o
      // carro dormir na rua dentro do próprio apartamento.
      estilos: { transporte: null, moradia: 'Moradia Classe Média', alimentacao: null },
      itens: [
        { nome: 'Gurgel Carajás', aba: 'Transporte', qtd: 1, pago: 400000 },
        { nome: 'Chevrolet Monza', aba: 'Transporte', qtd: 1, pago: 700000 },
        { nome: 'Volkswagen Fusca', aba: 'Transporte', qtd: 1, pago: 90000 },
      ],
    })
    await screen.findByText('Volkswagen Fusca', {}, { timeout: 15000 })
    const primeiro = screen.getByText('Gurgel Carajás').closest('[data-item]') as HTMLElement
    const segundo = screen.getByText('Chevrolet Monza').closest('[data-item]') as HTMLElement
    const terceiro = screen.getByText('Volkswagen Fusca').closest('[data-item]') as HTMLElement
    expect(within(primeiro).queryByText(/na rua/)).toBeNull()
    expect(within(segundo).queryByText(/na rua/)).toBeNull()
    expect(within(terceiro).getByText(/na rua: sem vaga/)).toBeTruthy()
  }, 30000)
})

describe('regalia da classe no topo do custo de vida', () => {
  it('mostra o que a classe do herói ganha de terceiro, com os degraus alcançados', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    writeHeroEdit(CARLOS_ID, 'fm', RECURSOS_FM, { estilos: { transporte: null, moradia: null, alimentacao: null } }, { channel: 'imediato', origem: 'test' })
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    // Carlos é Bardo nível 7 → no mundo, o Ressonante
    const bloco = document.querySelector('[data-secao="regalia"]') as HTMLElement
    expect(bloco).not.toBeNull()
    expect(within(bloco).getAllByText(/Ressonante/).length).toBeGreaterThan(0)
    // três degraus, todos alcançados no nível 7
    const degraus = bloco.querySelectorAll('[data-regalia-degrau]')
    expect(Array.from(degraus).map((d) => d.getAttribute('data-regalia-degrau'))).toEqual(['1', '4', '7'])
    expect(Array.from(degraus).every((d) => d.getAttribute('data-alcancado') === 'sim')).toBe(true)
    // o preço escondido aparece na versão completa (custo de vida)
    expect(within(bloco).getAllByText(/PREÇO/).length).toBeGreaterThan(0)
  }, 30000)
})

/* Pedido 2026-09-12: o sumário de cada eixo mostra a figura do MAIOR que tem
 * ali dentro — o plano ou a posse, o que for de degrau mais alto. */
describe('figura do maior do eixo no sumário', () => {
  const figuraDoSumario = (papel: string) =>
    eixo(papel).querySelector('summary [data-recurso-figura]') as HTMLElement | null

  it('sem plano nem posse o sumário não tem figura; escolher o plano põe a dele', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    // moradia nunca fica vazia: o piso da regalia do Ídolo já põe a figura do
    // Apartamento. O eixo sem regalia nenhuma (transporte) é que começa limpo.
    expect(figuraDoSumario('moradia')).toBeTruthy()
    expect(figuraDoSumario('transporte')).toBeNull()
    fireEvent.click(within(eixo('transporte')).getAllByRole('radio')[3]!) // TRI Ouro
    expect(figuraDoSumario('transporte')).toBeTruthy()
  }, 30000)

  it('o imóvel de degrau mais alto que o plano é quem aparece', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    writeHeroEdit(
      CARLOS_ID,
      'fm',
      RECURSOS_FM,
      {
        estilos: { moradia: 'Kitnet', transporte: null, alimentacao: null },
        itens: [{ nome: 'Apartamento em Petrópolis', aba: 'Moradia', qtd: 1, pago: 900000 }],
      },
      { channel: 'imediato', origem: 'test' },
    )
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    // a figura do sumário é a do apartamento (degrau 5), não a da Kitnet (4):
    // o card do hover diz de quem é
    const fig = figuraDoSumario('moradia')!
    expect(fig).toBeTruthy()
    expect(fig.closest('[data-breakdown-html]')?.getAttribute('data-breakdown-html')).toContain(
      'Apartamento em Petrópolis',
    )
  }, 30000)
})

/* CLASSE SOCIAL (pedido 2026-09-12): o banner no topo da aba — a letra que a
 * cidade lê no herói, do mês inteiro junto, e não o nome de um plano. */
describe('banner de classe social', () => {
  const banner = () => document.querySelector('[data-classe-social]') as HTMLElement

  it('o PISO da profissão segura o Ídolo em Média Alta mesmo sem plano nenhum', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    expect(banner()).toBeTruthy()
    // Carlos é Bardo de nível 7 — Ressonante Ídolo, tier 3: o piso declarado no
    // Contexto (degrau 5) o segura em Média Alta mesmo sem plano escolhido, que
    // é a tendência pedida ("de Ídolo, passa o Executivo").
    expect(banner().dataset.classeSocial).toBe('B')
    expect(within(banner()).getByText(/CLASSE MÉDIA ALTA/)).toBeTruthy()
    expect(within(banner()).getByText(/PISO DA PROFISSÃO/)).toBeTruthy()
    for (const rotulo of ['PADRÃO DE VIDA', 'PATRIMÔNIO', 'EQUIPAMENTO', 'EM MÃOS']) {
      expect(within(banner()).getByText(rotulo)).toBeTruthy()
    }
  }, 30000)

  it('padrão no topo sem carro nem dinheiro CAI um degrau; com posse e caixa, chega em A', async () => {
    if (!temDataset) return
    setActiveContexto(def)
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    const topo = () => {
      for (const papel of ['moradia', 'transporte', 'alimentacao']) {
        fireEvent.click(within(eixo(papel)).getAllByRole('radio')[5]!)
      }
    }
    topo()
    // Condomínio + Carro com Motorista + Cozinheira é padrão 6, mas ele não tem
    // carro, nem imóvel, nem dinheiro em caixa: o que se TEM puxa um degrau
    // pra baixo, e ele fica em Média Alta.
    expect(banner().dataset.classeDegrau).toBe('5')
    expect(banner().dataset.classeSocial).toBe('B')
    cleanup()

    writeHeroEdit(CARLOS_ID, 'fm', 'Inventario.Ouro', 800, { channel: 'imediato', origem: 'test' })
    writeHeroEdit(
      CARLOS_ID,
      'fm',
      RECURSOS_FM,
      { itens: [{ nome: 'Chevrolet Monza', aba: 'Transporte', qtd: 1, pago: 700000 }] },
      { channel: 'imediato', origem: 'test' },
    )
    montar()
    await screen.findAllByRole('radio', {}, { timeout: 15000 })
    topo()
    expect(banner().dataset.classeSocial).toBe('A')
    expect(within(banner()).queryByText(/PISO DA PROFISSÃO/)).toBeNull()
  }, 30000)
})
