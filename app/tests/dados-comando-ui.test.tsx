// @vitest-environment jsdom
// Monitor de DADOS DE COMANDO na aba COMBATE (Assis Porenquanto, Comandante
// N1 real da vault-data). Regras das notas: começa o combate com 1 (Domínio
// Marcial, "ao rolar iniciativa"), fim do turno com mais de 2 → descarta até 2
// (Comandos de Batalha), perde todos no fim do combate; com ≥1 dado, +1 de
// especialização em Defesa (Domínio Marcial). O monitor só existe pra quem tem
// a habilidade que declara o recurso (Carlos, Bardo, não tem).
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveVaultFile } from './fixtures/frozen-heroes'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { FichaPage } from '../src/components/ficha/FichaPage'
import { heroPath } from '../src/paths'
import { __resetHeroStoreMemoryForTests } from '../src/data/hero-store'
import { setLiveSession } from '../src/data/session-repo/live-session'
import type { SessionCharacter } from '../src/data/session-repo/contract'
import type { IndexManifest } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)

const ASSIS = 'Sistema/Criaturas/Heróis/Assis Porenquanto'
const CARLOS = 'Sistema/Criaturas/Heróis/Carlos Facão de Andradas'
const GREEN = 'rgb(34, 197, 94)'

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  }
}

beforeAll(() => {
  if (!window.localStorage) {
    Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
  }
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = resolveVaultFile(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})

beforeEach(() => {
  window.localStorage.clear()
  __resetHeroStoreMemoryForTests()
  setLiveSession(null)
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
})

const dados = () => [...monitor()!.querySelectorAll<HTMLElement>('[data-dado-slot]')]
const estados = () => dados().map((d) => `${d.dataset.estado}:${d.dataset.faces}`)
const dump = () =>
  Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.getItem(window.localStorage.key(i)!))

function renderCombate(id: string, aba = 'combate') {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter initialEntries={[heroPath(id, aba)]}>
        <Routes>
          <Route path="/heroi/*" element={<FichaPage />} />
        </Routes>
      </MemoryRouter>
    </CatalogProvider>,
  )
}

/** Box de defesa pelo rótulo (mesmo atalho do interativa-ui.test). */
function boxValue(label: string): HTMLElement {
  const lab = screen.getByText(label)
  let el = lab.nextElementSibling as HTMLElement
  while (el && el.children.length === 1 && !el.style.color && el.firstElementChild) {
    el = el.firstElementChild as HTMLElement
  }
  return el
}

const monitor = () => document.querySelector<HTMLElement>('[data-recurso-combate="Dados_Comando"]')
const valor = () => monitor()!.querySelector('[data-valor]')!.textContent
const clicar = (nome: RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }))

async function abrirAssis() {
  renderCombate(ASSIS)
  await waitFor(() => expect(monitor()).toBeTruthy(), { timeout: 8000 })
  // Espera a regra derivada (Domínio Marcial) chegar no monitor.
  await waitFor(() => expect(monitor()!.querySelector('[data-efeito-recurso="Domínio Marcial"]')).toBeTruthy(), {
    timeout: 8000,
  })
}

describe('monitor de Dados de Comando', () => {
  it('Assis: sem nada gravado = 0 dados; ao ganhar 1, o +1 de Domínio Marcial pinta a Defesa', async () => {
    await abrirAssis()
    expect(monitor()!.textContent).toMatch(/DADOS DE COMANDO/)
    expect(valor()).toBe('0')
    expect(monitor()!.querySelector('[data-limite]')!.textContent).toBe('2')
    expect(monitor()!.querySelector('[data-efeito-recurso="Domínio Marcial"]')!.getAttribute('data-ativo')).toBe('nao')
    expect(boxValue('DEFESA').style.color).not.toBe(GREEN)
    const defesaSem = Number(boxValue('DEFESA').textContent)
    clicar(/Aumentar Dados de Comando/)
    await waitFor(() => expect(boxValue('DEFESA').style.color).toBe(GREEN))
    expect(Number(boxValue('DEFESA').textContent)).toBe(defesaSem + 1)
    expect(monitor()!.querySelector('[data-efeito-recurso="Domínio Marcial"]')!.getAttribute('data-ativo')).toBe('sim')
  })

  it('fica em ATAQUES, depois de Vantagem/Acerto Decisivo e antes da primeira arma', async () => {
    await abrirAssis()
    const antes = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const decisivo = screen.getByRole('button', { name: /Acerto Decisivo/ })
    expect(antes(screen.getByText('ATAQUES'), monitor()!)).toBe(true)
    expect(antes(decisivo, monitor()!)).toBe(true)
    expect(antes(monitor()!, document.querySelector('[data-ataque]')!)).toBe(true)
    expect(screen.queryByRole('button', { name: /NOVO COMBATE|FIM DO COMBATE/ })).toBeNull()
  })

  it('um espaço por dado: vazio ganha; clicar no que já tem vira d8 verde (só ele); de novo volta', async () => {
    await abrirAssis()
    expect(estados()).toEqual(['vazio:6', 'vazio:6'])
    fireEvent.click(dados()[1]!)
    await waitFor(() => expect(estados()).toEqual(['normal:6', 'normal:6']))
    fireEvent.click(dados()[1]!)
    await waitFor(() => expect(estados()).toEqual(['normal:6', 'buff:8']))
    expect(valor()).toBe('2')
    fireEvent.click(dados()[1]!)
    await waitFor(() => expect(estados()).toEqual(['normal:6', 'normal:6']))
  })

  it('− tira primeiro o dado normal, e o buff não ressuscita num dado novo', async () => {
    await abrirAssis()
    fireEvent.click(dados()[1]!)
    await waitFor(() => expect(valor()).toBe('2'))
    fireEvent.click(dados()[0]!)
    await waitFor(() => expect(estados()).toEqual(['buff:8', 'normal:6']))
    clicar(/Diminuir Dados de Comando/)
    await waitFor(() => expect(estados()).toEqual(['buff:8', 'vazio:6']))
    clicar(/Diminuir Dados de Comando/)
    await waitFor(() => expect(valor()).toBe('0'))
    clicar(/Aumentar Dados de Comando/)
    await waitFor(() => expect(estados()).toEqual(['normal:6', 'vazio:6']))
  })

  it('+ passa do limite e pede o descarte; o bônus não escala', async () => {
    await abrirAssis()
    clicar(/Aumentar Dados de Comando/)
    await waitFor(() => expect(boxValue('DEFESA').style.color).toBe(GREEN))
    const com1 = Number(boxValue('DEFESA').textContent)
    for (let i = 0; i < 2; i++) clicar(/Aumentar Dados de Comando/)
    await waitFor(() => expect(valor()).toBe('3'))
    expect(monitor()!.querySelector('[data-excede]')!.textContent).toMatch(/2/)
    expect(Number(boxValue('DEFESA').textContent)).toBe(com1)
  })

  for (const botao of [/Descansar/i, /Dormir/i]) {
    it(`${botao.source} zera os dados`, async () => {
      await abrirAssis()
      fireEvent.click(dados()[1]!)
      await waitFor(() => expect(valor()).toBe('2'))
      fireEvent.click(dados()[0]!)
      fireEvent.click(screen.getByText('RECUPERAÇÃO'))
      clicar(botao)
      await waitFor(() => expect(valor()).toBe('0'))
      clicar(/Aumentar Dados de Comando/)
      await waitFor(() => expect(estados()).toEqual(['normal:6', 'vazio:6']))
    })
  }

  it('gancho da SESSÃO: herói entra no combate do mestre → 1; volta pra Mesa → 0', async () => {
    await abrirAssis()
    expect(valor()).toBe('0')
    const heroi = (encounterId: string | null) =>
      ({
        id: 'c-assis',
        sessionId: 's1',
        memberId: 'm1',
        kind: 'heroi',
        tutorCharacterId: null,
        characterPath: ASSIS,
        visibility: 'visible',
        summary: { nome: 'Assis' },
        state: {},
        fmBlob: {},
        updatedAt: '2026-12-06T00:00:00Z',
        encounterId,
      }) as unknown as SessionCharacter
    const sala = (encounterId: string | null) => ({
      sessionId: 's1',
      state: null,
      gmUserId: 'gm',
      characters: [heroi(encounterId)],
      members: [],
      encounters: [],
    })
    act(() => setLiveSession(sala(null)))
    await new Promise((r) => setTimeout(r, 50))
    expect(valor()).toBe('0') // na Mesa sem combate visto: nada muda
    act(() => setLiveSession(sala('enc-1')))
    await waitFor(() => expect(valor()).toBe('1'))
    clicar(/Aumentar Dados de Comando/)
    await waitFor(() => expect(valor()).toBe('2'))
    act(() => setLiveSession(sala('enc-1')))
    await new Promise((r) => setTimeout(r, 50))
    expect(valor()).toBe('2') // o mesmo combate não reaplica
    act(() => setLiveSession(sala(null)))
    await waitFor(() => expect(valor()).toBe('0'))
  })

  it('combate da sessão vale com a ficha aberta em OUTRA aba', async () => {
    renderCombate(ASSIS, 'perfil')
    act(() =>
      setLiveSession({
        sessionId: 's1',
        state: null,
        gmUserId: 'gm',
        characters: [
          {
            id: 'c-assis',
            sessionId: 's1',
            memberId: 'm1',
            kind: 'heroi',
            tutorCharacterId: null,
            characterPath: ASSIS,
            visibility: 'visible',
            summary: { nome: 'Assis' },
            state: {},
            fmBlob: {},
            updatedAt: '2026-12-06T00:00:00Z',
            encounterId: 'enc-9',
          } as unknown as SessionCharacter,
        ],
        members: [],
        encounters: [],
      }),
    )
    await waitFor(() => expect(JSON.stringify({ ...window.localStorage, dump: dump() })).toMatch(/Dados_Comando\\?":1/), {
      timeout: 8000,
    })
  })

  it('monitor mostra o tamanho do dado (d6; decisivo d8) com a origem no hover', async () => {
    await abrirAssis()
    const dado = monitor()!.querySelector('[data-dado]')!
    expect(dado.textContent).toMatch(/d6/)
    expect(dado.textContent).toMatch(/d8/)
  })

  it('ações da aba HABILIDADES: Análise de Combate concede, Reposicionar consome (desabilitado com 0)', async () => {
    await abrirAssis()
    fireEvent.click(screen.getByText('HABILIDADES'))
    const acao = (nota: string) =>
      document.querySelector<HTMLButtonElement>(`[data-dados-acao="${nota}"] button`)
    await waitFor(() => expect(acao('Reposicionar')).toBeTruthy(), { timeout: 8000 })
    expect(valor()).toBe('0')
    expect(acao('Reposicionar')!.disabled).toBe(true)
    fireEvent.click(acao('Análise de Combate')!)
    await waitFor(() => expect(valor()).toBe('1'))
    expect(acao('Reposicionar')!.disabled).toBe(false)
    fireEvent.click(acao('Reposicionar')!)
    await waitFor(() => expect(valor()).toBe('0'))
    expect(acao('Reposicionar')!.disabled).toBe(true)
    expect(acao('Abater')!.disabled).toBe(true)
    fireEvent.click(acao('Análise de Combate')!)
    await waitFor(() => expect(valor()).toBe('1'))
    expect(acao('Reposicionar')!.disabled).toBe(false)
    // Estratagema (Combatente) é habilidade: concede 1 no ataque corpo-a-corpo
    expect(acao('Estratagema (Combatente)')).toBeTruthy()
  })

  it('quem não tem a habilidade não vê o monitor (Carlos, Bardo)', async () => {
    renderCombate(CARLOS)
    await waitFor(() => expect(screen.getByText('DEFESA')).toBeTruthy(), { timeout: 8000 })
    expect(monitor()).toBeNull()
  })
})
