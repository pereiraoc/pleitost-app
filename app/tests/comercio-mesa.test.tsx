// @vitest-environment jsdom
// LOJA DA MESA (2026-12) — relato do dono: "os jogadores, quando estão em um
// lugar, não conseguem ver o que tem pra comprar — parece incompleto". Causa:
// a loja vivia só no localStorage de cada aparelho e a ComercioTab auto-rolava
// uma loja PRÓPRIA pra qualquer um → cada jogador via um sorteio diferente do
// do mestre; re-rolar/comprar não se propagava; "o mestre ainda não abriu"
// nunca refletia decisão do mestre.
// Agora (commerce-store): com sala viva o estoque é o que o MESTRE publicou em
// state.lojas; o jogador não rola nada; o mestre vê uma PRÉVIA local até abrir
// pros jogadores; re-rolar/travar publicam. Fora de sessão nada muda.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { CatalogProvider } from '../src/data/CatalogContext'
import { ComercioTab } from '../src/components/compendium/LocationSheet'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { getLiveSession, setLiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { __resetCommerceStoreForTests, acoesDaLoja, comprasDaLoja, estoqueEfetivo, getShopState } from '../src/data/commerce-store'
import { __resetSettingsForTests } from '../src/settings'
import { __resetSelectedCreatureForTests, setSelectedCreature } from '../src/data/selected-creature-store'
import { __resetHeroStoreMemoryForTests, getHeroEdits, writeHeroEdit } from '../src/data/hero-store'
import type { CompraLoja, LojaPublicada, SessionCharacter, SessionState } from '../src/data/session-repo/contract'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const readDoc = (id: string): VaultDoc =>
  JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc

const CANTO_ALTO_ID = 'Atlas/Mundo Livre/Principado das Flores/Canto Alto'
const LILA_ID = 'Atlas/Mundo Livre/Federação Áurea/Campos do Provento/Lilá'
const cantoAlto = readDoc(CANTO_ALTO_ID)
const ANEL_ID = 'Sistema/Equipamento/Tesouros/Equipamentos/Equipamentos de Perícia/Anel Canário'

/** Loja publicada à mão: SÓ o Anel Canário (o sorteio local nunca daria isso
 *  sozinho — prova que a tela mostra a publicação, não uma rolagem própria). */
function lojaDoAnel(rolagemId = 'rol-1', quantidade = 2): LojaPublicada {
  return {
    pronta: [{ key: ANEL_ID, nome: 'Anel Canário', label: 'Anel Canário', tier: 'A', quantidade, preco: 40 }],
    encomenda: [],
    travada: false,
    localType: 'Capital',
    rolagemId,
    em: '2026-12-06T10:00:00Z',
  }
}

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

beforeAll(() => {
  if (!window.localStorage) Object.defineProperty(window, 'localStorage', { value: makeStorage(), configurable: true })
  globalThis.fetch = (async (input: unknown) => {
    const rel = decodeURIComponent(String(input).replace(/^\/vault-data\//, ''))
    const file = path.join(vaultDataDir, rel)
    const ok = fs.existsSync(file)
    return { ok, status: ok ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }
  }) as typeof fetch
})
beforeEach(() => {
  window.localStorage.clear()
  __resetCommerceStoreForTests()
  __resetSettingsForTests()
  __resetSelectedCreatureForTests()
  __resetHeroStoreMemoryForTests()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setLiveSession(null)
  __setUserForTests(null)
})

async function mesa(userId: string, state: SessionState = {}) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'LJ1', state: structuredClone(state) })
  setLiveSession({ sessionId: sess.id, state: structuredClone(state), gmUserId: 'gm-1', characters: [], members: [], encounters: [] })
  __setUserForTests({ id: userId, nome: userId })
  // o Modo Mestre segue o papel na sala (#440 — o AppShell força; aqui direto)
  if (userId === 'gm-1') window.localStorage.setItem('pleitost.settings.mestre', 'true')
  __resetSettingsForTests()
  // jogador = MEMBRO da mesa (a RPC da loja exige membro ou mestre)
  if (userId !== 'gm-1') await repo.joinSessionByCode('LJ1', { userId, displayName: userId })
  repo.actingUserId = userId
  return { repo, sessId: sess.id }
}

function renderLoja(repo: InMemorySessionRepo | null) {
  return render(
    <CatalogProvider catalog={catalog}>
      <MemoryRouter>
        <SessionRepoProvider repo={repo}>
          <ComercioTab doc={cantoAlto} />
        </SessionRepoProvider>
      </MemoryRouter>
    </CatalogProvider>,
  )
}

/** Espera os candidatos carregarem (o botão de rolar do mestre habilita). */
async function rolarPronto(nome: RegExp) {
  const b = (await screen.findByRole('button', { name: nome })) as HTMLButtonElement
  await waitFor(() => expect(b.disabled).toBe(false))
  return b
}

describe('loja da MESA — jogador', () => {
  it('sem loja publicada: "o mestre ainda não abriu" e NÃO rola uma loja própria', async () => {
    const { repo } = await mesa('p1')
    renderLoja(repo)
    expect(await screen.findByText('O mestre ainda não abriu a loja deste lugar.')).toBeTruthy()
    // dá tempo do catálogo de candidatos carregar (era aí que o auto-rolar disparava)
    await new Promise((r) => setTimeout(r, 400))
    expect(getShopState(CANTO_ALTO_ID)).toBeNull()
    expect(screen.queryByText('O mestre ainda não abriu a loja deste lugar.')).toBeTruthy()
  })

  it('vê o estoque PUBLICADO pelo mestre (não um sorteio do próprio aparelho)', async () => {
    const { repo } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel() } })
    renderLoja(repo)
    fireEvent.click(await screen.findByRole('tab', { name: 'EQUIPAMENTOS' }))
    expect(await screen.findByText('Anel Canário')).toBeTruthy()
    expect(screen.getByText('×2')).toBeTruthy()
    // uma só entrada (a publicação), nada rolado aqui
    expect(screen.getAllByRole('button', { name: /^Comprar / })).toHaveLength(1)
    await new Promise((r) => setTimeout(r, 300))
    expect(getShopState(CANTO_ALTO_ID)).toBeNull()
  })

  it('o mestre RE-ROLA em outro aparelho → o jogador passa a ver a rolagem nova', async () => {
    const { repo } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    renderLoja(repo)
    fireEvent.click(await screen.findByRole('tab', { name: 'EQUIPAMENTOS' }))
    expect(await screen.findByText('×2')).toBeTruthy()
    act(() => {
      const live = getLiveSession()!
      setLiveSession({ ...live, state: { ...live.state, lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-2', 4) } } })
    })
    expect(await screen.findByText('×4')).toBeTruthy()
  })
})

describe('loja da MESA — mestre', () => {
  it('sem loja publicada: PRÉVIA local; ABRIR PROS JOGADORES publica exatamente a prévia', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { repo, sessId } = await mesa('gm-1')
    renderLoja(repo)
    expect(await screen.findByText(/PRÉVIA — OS JOGADORES AINDA NÃO VEEM ESTA LOJA/)).toBeTruthy()
    const abrir = await rolarPronto(/ABRIR PROS JOGADORES/)
    await waitFor(() => expect(getShopState(CANTO_ALTO_ID)).not.toBeNull())
    const previa = getShopState(CANTO_ALTO_ID)!
    await act(async () => {
      fireEvent.click(abrir)
    })
    await waitFor(async () => {
      const pub = (await repo.findSessionById(sessId))!.state.lojas?.[CANTO_ALTO_ID]
      expect(pub).toBeTruthy()
      expect(pub!.pronta).toEqual(previa.pronta)
      expect(pub!.rolagemId).toBeTruthy()
    })
    // a sala viva (otimista) já tem a loja → a tela sai da prévia
    expect(getLiveSession()!.state!.lojas?.[CANTO_ALTO_ID]).toBeTruthy()
    expect(await screen.findByText(/ABERTA PROS JOGADORES DA MESA/)).toBeTruthy()
  })

  it('a ENCOMENDA não vai pro state da sessão (peso): fica no aparelho do mestre e ele segue vendo', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01) // rng baixo: encomenda farta
    const { repo, sessId } = await mesa('gm-1')
    renderLoja(repo)
    const abrir = await rolarPronto(/ABRIR PROS JOGADORES/)
    await waitFor(() => expect(getShopState(CANTO_ALTO_ID)?.encomenda.length ?? 0).toBeGreaterThan(0))
    const nEncomenda = getShopState(CANTO_ALTO_ID)!.encomenda.length
    await act(async () => {
      fireEvent.click(abrir)
    })
    await screen.findByText(/ABERTA PROS JOGADORES DA MESA/)
    const pub = (await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!
    expect(pub.encomenda).toBeUndefined()
    expect(getShopState(CANTO_ALTO_ID)!.rolagemId).toBe(pub.rolagemId)
    fireEvent.click(screen.getByRole('button', { name: 'ENCOMENDA' }))
    // a aba ativa (ARMAS) mostra a parte dela da encomenda do cache — não zero
    const rotulo = (await screen.findByText(/DISPONÍVEL POR ENCOMENDA · \d+/)).textContent!
    expect(Number(rotulo.split('·')[1])).toBeGreaterThan(0)
    expect(nEncomenda).toBeGreaterThan(0)
  })

  it('RE-ROLAR na PRÉVIA é gesto explícito do mestre: publica a rolagem nova na mesa', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { repo, sessId } = await mesa('gm-1')
    renderLoja(repo)
    await screen.findByText(/PRÉVIA — OS JOGADORES AINDA NÃO VEEM ESTA LOJA/)
    const rerolar = await rolarPronto(/RE-ROLAR/)
    await act(async () => {
      fireEvent.click(rerolar)
    })
    await waitFor(async () => expect((await repo.findSessionById(sessId))!.state.lojas?.[CANTO_ALTO_ID]?.rolagemId).toBeTruthy())
    expect(await screen.findByText(/ABERTA PROS JOGADORES DA MESA/)).toBeTruthy()
  })

  it('RE-ROLAR loja publicada: rolagem nova (rolagemId novo) e NÃO apaga a loja de outro lugar', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { repo, sessId } = await mesa('gm-1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1') } })
    // outro aparelho do mestre abriu Lilá DEPOIS que esta sala viva foi lida
    await repo.updateSessionState(sessId, {
      lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1'), [LILA_ID]: { ...lojaDoAnel('rol-lila'), localType: 'Pequena Cidade' } },
    })
    renderLoja(repo)
    expect(await screen.findByText(/ABERTA PROS JOGADORES DA MESA/)).toBeTruthy()
    const rerolar = await rolarPronto(/RE-ROLAR/)
    await act(async () => {
      fireEvent.click(rerolar)
    })
    await waitFor(async () => {
      const lojas = (await repo.findSessionById(sessId))!.state.lojas!
      expect(lojas[CANTO_ALTO_ID]!.rolagemId).not.toBe('rol-1')
      expect(lojas[LILA_ID]?.rolagemId).toBe('rol-lila')
    })
  })

  it('TRAVAR grava na publicação e bloqueia o RE-ROLAR', async () => {
    const { repo, sessId } = await mesa('gm-1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1') } })
    renderLoja(repo)
    const rerolar = await rolarPronto(/RE-ROLAR/)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'TRAVAR' }))
    })
    await waitFor(async () => {
      const pub = (await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!
      expect(pub.travada).toBe(true)
      expect(pub.rolagemId).toBe('rol-1') // travar não é rolagem nova
    })
    await waitFor(() => expect(rerolar.disabled).toBe(true))
  })
})

const ZUKO_ID = 'Sistema/Criaturas/Heróis/Zuko'

/** Põe um herói do membro na sala (servidor + sala viva). */
async function heroiNaMesa(repo: InMemorySessionRepo, sessId: string, memberId: string, characterPath: string): Promise<SessionCharacter> {
  const c = await repo.insertCharacter({
    sessionId: sessId,
    memberId,
    kind: 'heroi',
    tutorCharacterId: null,
    characterPath,
    visibility: 'visible',
    summary: {
      nome: 'Zuko',
      family: 'Heroi',
      nivel: 1,
      atributos: { FOR: 0, AGI: 0, INT: 0, PRE: 0 },
      vitalidadeMax: 10,
      stats: { defesa: 0, vigor: 0, evasao: 0, impeto: 0, movimento: 0, percepcao: 0, intuicao: 0 },
    },
    state: { recursosRestantes: { vitalidade: 10, moral: 0, em: 0, moralTemp: 0 }, condicoesAtivas: {}, efeitosAtivos: {}, invocacoesAtivas: {} },
  })
  const live = getLiveSession()!
  setLiveSession({ ...live, characters: [...live.characters, c] })
  return c
}

function zukoComOuro(ouro = 500) {
  writeHeroEdit(ZUKO_ID, 'fm', 'Inventario.Ouro', ouro, { channel: 'imediato', origem: 'teste' })
  setSelectedCreature(ZUKO_ID)
}

async function comprarAnel() {
  fireEvent.click(await screen.findByRole('tab', { name: 'EQUIPAMENTOS' }))
  const b = (await screen.findByRole('button', { name: 'Comprar Anel Canário' })) as HTMLButtonElement
  await waitFor(() => expect(b.disabled).toBe(false))
  await act(async () => {
    fireEvent.click(b)
  })
}

describe('compra na loja da MESA', () => {
  it('jogador: a compra DECREMENTA a publicação (RPC atômica) e abate o estoque de TODOS', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    const heroi = await heroiNaMesa(repo, sessId, 'p1', ZUKO_ID)
    zukoComOuro()
    renderLoja(repo)
    await comprarAnel()
    // servidor: a publicação perdeu uma unidade; NADA gravado no personagem
    await waitFor(async () => {
      expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta[0]!.quantidade).toBe(1)
    })
    const c = (await repo.findCharactersBySession(sessId)).find((x) => x.id === heroi.id)!
    expect(c.state.comprasLoja).toBeUndefined()
    // o ouro sai do herói no aparelho e o estoque exibido abate
    await waitFor(() => expect(getHeroEdits(ZUKO_ID).fm['Inventario.Ouro']).toBe(460))
    expect(await screen.findByText('×1')).toBeTruthy()
  })

  it('última unidade: some da loja pra todo mundo', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 1) } })
    await heroiNaMesa(repo, sessId, 'p1', ZUKO_ID)
    zukoComOuro()
    renderLoja(repo)
    await comprarAnel()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Comprar Anel Canário' })).toBeNull())
    expect(screen.getByText('// SEM ESTOQUE')).toBeTruthy()
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta).toEqual([])
  })

  it('servidor recusa a RPC (não é membro / erro) → erro visível, nada debitado', async () => {
    const { repo } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    repo.lojaComprar = async () => {
      throw new Error('not a session member')
    }
    zukoComOuro()
    renderLoja(repo)
    await comprarAnel()
    expect(await screen.findByText(/not a session member/)).toBeTruthy()
    expect(getHeroEdits(ZUKO_ID).fm['Inventario.Ouro']).toBe(500)
  })

  it('mestre: a compra abate direto na publicação (mesma rolagem)', async () => {
    const { repo, sessId } = await mesa('gm-1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    zukoComOuro()
    renderLoja(repo)
    await comprarAnel()
    await waitFor(async () => {
      const pub = (await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!
      expect(pub.pronta[0]!.quantidade).toBe(1)
      expect(pub.rolagemId).toBe('rol-1')
    })
    await waitFor(() => expect(getHeroEdits(ZUKO_ID).fm['Inventario.Ouro']).toBe(460))
  })

  it('estoque efetivo = publicado − compras DA MESMA rolagem (re-rolar zera as antigas)', () => {
    const compra = (rolagemId: string, qtd = 1): CompraLoja => ({
      id: `c-${rolagemId}-${qtd}`,
      localId: CANTO_ALTO_ID,
      rolagemId,
      key: ANEL_ID,
      tier: 'A',
      qtd,
      em: '2026-12-06T11:00:00Z',
    })
    expect(estoqueEfetivo(lojaDoAnel('rol-1', 3), [compra('rol-1')]).pronta[0]!.quantidade).toBe(2)
    expect(estoqueEfetivo(lojaDoAnel('rol-2', 3), [compra('rol-1'), compra('rol-1', 2)]).pronta[0]!.quantidade).toBe(3)
    expect(estoqueEfetivo(lojaDoAnel('rol-1', 3), [compra('rol-1', 2), compra('rol-1', 2)]).pronta).toEqual([])
  })
})

const acoesDoJogador = (repo: InMemorySessionRepo, userId: string) =>
  acoesDaLoja({ repo, mestre: false, userId }, CANTO_ALTO_ID)
const ENTRADA_ANEL = lojaDoAnel().pronta[0]!
/** Sala viva do jogador = a publicação como ele a leu (pode estar defasada). */
const liveComLoja = (sessId: string, loja: LojaPublicada) =>
  setLiveSession({ sessionId: sessId, state: { lojas: { [CANTO_ALTO_ID]: loja } }, gmUserId: 'gm-1', characters: [], members: [], encounters: [] })

describe('compra atômica (session_loja_comprar)', () => {
  it('dois jogadores disputam a ÚLTIMA unidade: só um leva, o outro vê erro e não é debitado', async () => {
    const loja = lojaDoAnel('rol-1', 1)
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: loja } })
    await repo.joinSessionByCode('LJ1', { userId: 'p2', displayName: 'p2' })
    const efetuar1 = vi.fn(() => ({ ok: true, ouroRestante: 460 }))
    const efetuar2 = vi.fn(() => ({ ok: true, ouroRestante: 460 }))
    const saldo = () => 500
    const r1 = await acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, 'h1', efetuar1, saldo)
    expect(r1.ok).toBe(true)
    // o p2 ainda vê a loja com 1 unidade (sala viva defasada)
    liveComLoja(sessId, loja)
    await expect(acoesDoJogador(repo, 'p2').comprar(ENTRADA_ANEL, 'h2', efetuar2, saldo)).rejects.toThrow(/esgotou/)
    expect(efetuar1).toHaveBeenCalledTimes(1)
    expect(efetuar2).not.toHaveBeenCalled()
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta).toEqual([])
  })

  it('quem não é membro nem mestre é recusado pela RPC (mesma regra do SQL)', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    repo.actingUserId = 'intruso'
    await expect(repo.lojaComprar(sessId, CANTO_ALTO_ID, 'rol-1', ANEL_ID, 'A')).rejects.toThrow(/not a session member/)
    repo.actingUserId = 'gm-1' // o mestre também pode
    await expect(repo.lojaComprar(sessId, CANTO_ALTO_ID, 'rol-1', ANEL_ID, 'A')).resolves.toEqual({ status: 'ok', restante: 1 })
  })

  it('rolagem trocada (mestre re-rolou) → erro e nada debitado', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-2', 3) } })
    liveComLoja(sessId, lojaDoAnel('rol-1', 3)) // o jogador ainda tem a rolagem velha
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 0 }))
    await expect(acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, 'h1', efetuar, () => 500)).rejects.toThrow(/re-rol/)
    expect(efetuar).not.toHaveBeenCalled()
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta[0]!.quantidade).toBe(3)
  })

  it('saldo insuficiente: NÃO chama a RPC (nada a desfazer) e devolve ok:false', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    const espia = vi.spyOn(repo, 'lojaComprar')
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 0 }))
    const r = await acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, 'h1', efetuar, () => 0)
    expect(r).toEqual({ ok: false, reason: 'ouro-insuficiente', ouroRestante: 0 })
    expect(espia).not.toHaveBeenCalled()
    expect(efetuar).not.toHaveBeenCalled()
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta[0]!.quantidade).toBe(2)
  })

  it('servidor SEM a RPC (PGRST202): cai no registro antigo em comprasLoja', async () => {
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    repo.lojaRpc = false
    const heroi = await heroiNaMesa(repo, sessId, 'p1', ZUKO_ID)
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 460 }))
    const r = await acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, ZUKO_ID, efetuar, () => 500)
    expect(r.ok).toBe(true)
    const c = (await repo.findCharactersBySession(sessId)).find((x) => x.id === heroi.id)!
    expect(c.state.comprasLoja).toEqual([
      expect.objectContaining({ localId: CANTO_ALTO_ID, rolagemId: 'rol-1', key: ANEL_ID, tier: 'A', qtd: 1 }),
    ])
    // a publicação não mudou: quem abate é o registro
    expect((await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!.pronta[0]!.quantidade).toBe(2)
  })

  it('fallback sem herói na mesa: erro visível, efetuar não roda', async () => {
    const { repo } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 2) } })
    repo.lojaRpc = false
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 0 }))
    await expect(acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, 'h1', efetuar, () => 500)).rejects.toThrow(/entre na sessão com um herói/)
    expect(efetuar).not.toHaveBeenCalled()
  })

  it('compra LEGADA (comprasLoja de rolagem vigente) segue abatendo UMA vez; a RPC não a conta em dobro', async () => {
    // publicado 3, uma compra legada na mesma rolagem → efetivo 2
    const legada: CompraLoja = { id: 'c1', localId: CANTO_ALTO_ID, rolagemId: 'rol-1', key: ANEL_ID, tier: 'A', qtd: 1, em: '2026-12-06T11:00:00Z' }
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 3) } })
    const heroi = await heroiNaMesa(repo, sessId, 'p1', ZUKO_ID)
    await repo.updateCharacterState(heroi.id, { comprasLoja: [legada] })
    const live = getLiveSession()!
    setLiveSession({ ...live, characters: live.characters.map((c) => ({ ...c, state: { ...c.state, comprasLoja: [legada] } })) })
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 460 }))
    await acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, ZUKO_ID, efetuar, () => 500)
    // publicação: 3→2 (RPC); efetivo: 2 − 1 legada = 1 (nem 0 por contar a nova em dobro, nem 2)
    const pub = (await repo.findSessionById(sessId))!.state.lojas![CANTO_ALTO_ID]!
    expect(pub.pronta[0]!.quantidade).toBe(2)
    expect(estoqueEfetivo(pub, comprasDaLoja(getLiveSession(), CANTO_ALTO_ID)).pronta[0]!.quantidade).toBe(1)
    // o registro legado não foi reescrito/ampliado
    const c = (await repo.findCharactersBySession(sessId)).find((x) => x.id === heroi.id)!
    expect(c.state.comprasLoja).toEqual([legada])
    // re-rolar: a compra legada deixa de contar
    expect(estoqueEfetivo(lojaDoAnel('rol-2', 3), [legada]).pronta[0]!.quantidade).toBe(3)
  })

  it('compra legada que zera o estoque efetivo bloqueia a compra (não "ressuscita" unidade)', async () => {
    const legada: CompraLoja = { id: 'c1', localId: CANTO_ALTO_ID, rolagemId: 'rol-1', key: ANEL_ID, tier: 'A', qtd: 1, em: '2026-12-06T11:00:00Z' }
    const { repo, sessId } = await mesa('p1', { lojas: { [CANTO_ALTO_ID]: lojaDoAnel('rol-1', 1) } })
    const heroi = await heroiNaMesa(repo, sessId, 'p1', ZUKO_ID)
    const live = getLiveSession()!
    setLiveSession({ ...live, characters: [{ ...heroi, state: { ...heroi.state, comprasLoja: [legada] } }] })
    const espia = vi.spyOn(repo, 'lojaComprar')
    const efetuar = vi.fn(() => ({ ok: true, ouroRestante: 0 }))
    await expect(acoesDoJogador(repo, 'p1').comprar(ENTRADA_ANEL, ZUKO_ID, efetuar, () => 500)).rejects.toThrow(/esgotou/)
    expect(espia).not.toHaveBeenCalled()
  })
})

describe('fora de sessão', () => {
  it('segue local: a loja auto-rola no aparelho', async () => {
    renderLoja(null)
    await waitFor(() => expect(getShopState(CANTO_ALTO_ID)).not.toBeNull(), { timeout: 4000 })
  })
})
