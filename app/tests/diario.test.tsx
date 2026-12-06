// @vitest-environment jsdom
// DIÁRIO DA MESA — numeração derivada, ações (otimista/rollback), regras do fake
// (mesmas da RPC session_diario_*), aba DIÁRIO entre MURAL e DETALHES.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { SessionRepoProvider } from '../src/data/session-repo/provider'
import { setLiveSession, getLiveSession, type LiveSession } from '../src/data/session-repo/live-session'
import { __setUserForTests } from '../src/data/session-repo/auth-state'
import { __resetSettingsForTests } from '../src/settings'
import { DiarioPanel } from '../src/components/sessao/DiarioPanel'
import { DIARIO_DESCRICAO_MAX, DIARIO_TITULO_MAX, DiarioIndisponivelError, type DiarioEntrada } from '../src/data/session-repo/contract'
import { dataLocalHoje, numerarDiario } from '../src/data/session-repo/diario'
import { criarDiario, salvarDiario } from '../src/data/session-repo/diario-actions'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
})
beforeEach(() => {
  window.localStorage.clear()
  __resetSettingsForTests()
})
afterEach(() => {
  cleanup()
  setLiveSession(null)
  __setUserForTests(null)
})

const E = (id: string, data: string, criadoEm: string, titulo = '', descricao = ''): DiarioEntrada => ({ id, data, titulo, descricao, criadoEm })

async function mesa(userId: string, diario: DiarioEntrada[] = []) {
  const repo = new InMemorySessionRepo()
  const sess = await repo.createSession({ name: 'Mesa', gmUserId: 'gm-1', code: 'DI1', state: { diario } })
  await repo.insertMember({ sessionId: sess.id, userId: 'p1', role: 'player', displayName: 'p1' })
  repo.actingUserId = userId
  const live: LiveSession = { sessionId: sess.id, state: { diario }, gmUserId: 'gm-1', characters: [], members: [], encounters: [] }
  setLiveSession(live)
  __setUserForTests({ id: userId, nome: userId })
  return { repo, sessId: sess.id, live }
}
const painel = (repo: InMemorySessionRepo) =>
  render(
    <SessionRepoProvider repo={repo}>
      <DiarioPanel />
    </SessionRepoProvider>,
  )

describe('numeração derivada', () => {
  it('ordena por data, desempata por criadoEm, e renumera ao mudar a data', () => {
    const l = [E('c', '2026-03-01', '2026-03-01T10:00:00.000Z'), E('a', '2026-01-10', '2026-02-01T00:00:00.000Z'), E('b', '2026-01-10', '2026-01-11T00:00:00.000Z')]
    expect(numerarDiario(l).map((e) => [e.id, e.numero])).toEqual([['b', 1], ['a', 2], ['c', 3]])
    const mudou = l.map((e) => (e.id === 'c' ? { ...e, data: '2025-12-31' } : e))
    expect(numerarDiario(mudou).map((e) => [e.id, e.numero])).toEqual([['c', 1], ['b', 2], ['a', 3]])
  })
  it('data de hoje é LOCAL, não UTC', () => {
    expect(dataLocalHoje(new Date(2026, 11, 6, 23, 30))).toBe('2026-12-06')
    expect(dataLocalHoje(new Date(2026, 0, 2, 0, 5))).toBe('2026-01-02')
  })
})

describe('fake do repo (mesmas regras da RPC)', () => {
  it('recusa não-membro; valida limites; preserva criadoEm; só mestre remove', async () => {
    const { repo, sessId } = await mesa('p1')
    const e = E('x', '2026-05-05', '2026-05-05T10:00:00.000Z', 'T', 'D')
    expect(await repo.diarioUpsert(sessId, e)).toBe(true)
    // atualiza com criadoEm diferente: servidor preserva o original
    expect(await repo.diarioUpsert(sessId, { ...e, titulo: 'T2', criadoEm: '2030-01-01T00:00:00.000Z' })).toBe(true)
    const salvo = (await repo.findSessionById(sessId))!.state.diario!
    expect(salvo).toHaveLength(1)
    expect(salvo[0]).toMatchObject({ titulo: 'T2', criadoEm: '2026-05-05T10:00:00.000Z' })
    expect(salvo[0]!.atualizadoEm).toBeTruthy()
    // limites e forma
    expect(await repo.diarioUpsert(sessId, { ...e, titulo: 'x'.repeat(DIARIO_TITULO_MAX + 1) })).toBe(false)
    expect(await repo.diarioUpsert(sessId, { ...e, descricao: 'x'.repeat(DIARIO_DESCRICAO_MAX + 1) })).toBe(false)
    expect(await repo.diarioUpsert(sessId, { ...e, data: '2026-02-31' })).toBe(false)
    expect(await repo.diarioUpsert(sessId, { ...e, id: ' ' })).toBe(false)
    // jogador não remove; mestre remove
    expect(await repo.diarioRemove(sessId, 'x')).toBe(false)
    repo.actingUserId = 'gm-1'
    expect(await repo.diarioUpsert(sessId, E('y', '2026-05-06', '2026-05-06T10:00:00.000Z'))).toBe(true)
    expect(await repo.diarioRemove(sessId, 'x')).toBe(true)
    expect((await repo.findSessionById(sessId))!.state.diario!.map((d) => d.id)).toEqual(['y'])
    // não-membro
    repo.actingUserId = 'intruso'
    await expect(repo.diarioUpsert(sessId, e)).rejects.toThrow(/not a session member/)
  })
  it('entradas diferentes não se atropelam', async () => {
    const { repo, sessId } = await mesa('p1')
    await Promise.all([
      repo.diarioUpsert(sessId, E('a', '2026-01-01', '2026-01-01T00:00:00.000Z', 'A')),
      repo.diarioUpsert(sessId, E('b', '2026-01-02', '2026-01-02T00:00:00.000Z', 'B')),
    ])
    expect((await repo.findSessionById(sessId))!.state.diario!.map((d) => d.id).sort()).toEqual(['a', 'b'])
  })
})

describe('ações', () => {
  it('criar usa a data de hoje; erro faz rollback e relança', async () => {
    const { repo, live, sessId } = await mesa('p1')
    const e = await criarDiario(repo, live)
    expect(e.data).toBe(dataLocalHoje())
    expect(getLiveSession()!.state!.diario!.map((d) => d.id)).toEqual([e.id])
    expect((await repo.findSessionById(sessId))!.state.diario).toHaveLength(1)
    repo.actingUserId = 'intruso'
    await expect(salvarDiario(repo, live, { ...e, titulo: 'nao' })).rejects.toThrow()
    expect(getLiveSession()!.state!.diario![0]!.titulo).toBe('')
  })
  it('membro sem a RPC: erro visível; mestre cai no read-merge-write', async () => {
    const { repo, live, sessId } = await mesa('p1')
    repo.diarioRpc = false
    await expect(criarDiario(repo, live)).rejects.toBeInstanceOf(DiarioIndisponivelError)
    expect(getLiveSession()!.state!.diario).toEqual([])
    repo.actingUserId = 'gm-1'
    await criarDiario(repo, live)
    expect((await repo.findSessionById(sessId))!.state.diario).toHaveLength(1)
  })
})

describe('aba DIÁRIO (painel)', () => {
  it('sem sala viva: vazio explicando', () => {
    render(
      <SessionRepoProvider repo={new InMemorySessionRepo()}>
        <DiarioPanel />
      </SessionRepoProvider>,
    )
    expect(screen.getByText(/diário é da mesa/i)).toBeTruthy()
    expect(screen.queryByText(/NOVA SESSÃO/)).toBeNull()
  })

  it('lista da mais recente pra mais antiga, com #N derivado; clicar expande', async () => {
    const { repo } = await mesa('p1', [
      E('a', '2026-01-10', '2026-01-10T10:00:00.000Z', 'Início da Jornada', 'Chegamos.'),
      E('b', '2026-02-10', '2026-02-10T10:00:00.000Z', 'A Ponte'),
    ])
    painel(repo)
    const cabs = document.querySelectorAll('.diario-cab')
    expect(cabs[0]!.textContent).toContain('#2 A Ponte')
    expect(cabs[1]!.textContent).toContain('#1 Início da Jornada')
    expect(cabs[1]!.textContent).toContain('10/01/2026')
    expect(screen.queryByDisplayValue('Chegamos.')).toBeNull()
    fireEvent.click(cabs[1]!)
    expect(screen.getByDisplayValue('Chegamos.')).toBeTruthy()
  })

  it('membro cria (data de hoje, já em edição) e edita título/descrição; salva no blur', async () => {
    const { repo, sessId } = await mesa('p1')
    painel(repo)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /NOVA SESSÃO/ }))
    })
    await waitFor(() => expect(screen.getByPlaceholderText(/nome a esta sessão/i)).toBeTruthy())
    expect((document.querySelector('input[type=date]') as HTMLInputElement).value).toBe(dataLocalHoje())
    const t = screen.getByPlaceholderText(/nome a esta sessão/i)
    fireEvent.change(t, { target: { value: 'Início da Jornada' } })
    fireEvent.change(screen.getByPlaceholderText(/Conte o que aconteceu/), { target: { value: 'Tudo começou.' } })
    await act(async () => {
      fireEvent.blur(t)
    })
    await waitFor(async () => {
      const d = (await repo.findSessionById(sessId))!.state.diario![0]!
      expect(d).toMatchObject({ titulo: 'Início da Jornada', descricao: 'Tudo começou.' })
    })
    expect(document.querySelector('.diario-cab')!.textContent).toContain('#1 Início da Jornada')
    // jogador não vê REMOVER
    expect(screen.queryByRole('button', { name: /Remover do diário/ })).toBeNull()
  })

  it('mestre edita e só ele remove (com confirmação)', async () => {
    const { repo, sessId } = await mesa('gm-1', [E('a', '2026-01-10', '2026-01-10T10:00:00.000Z', 'Velho')])
    painel(repo)
    fireEvent.click(document.querySelector('.diario-cab')!)
    const t = screen.getByDisplayValue('Velho')
    fireEvent.change(t, { target: { value: 'Novo' } })
    await act(async () => {
      fireEvent.blur(t)
    })
    await waitFor(async () => expect((await repo.findSessionById(sessId))!.state.diario![0]!.titulo).toBe('Novo'))
    const conf = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Remover do diário/ }))
    })
    expect(conf).toHaveBeenCalled()
    await waitFor(async () => expect((await repo.findSessionById(sessId))!.state.diario).toEqual([]))
  })

  it('erro de escrita aparece na tela (membro sem a RPC)', async () => {
    const { repo } = await mesa('p1')
    repo.diarioRpc = false
    painel(repo)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /NOVA SESSÃO/ }))
    })
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/ainda não está habilitado no servidor/))
  })
})

describe('abas da Sessão', () => {
  it('DIÁRIO fica entre MURAL e DETALHES', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/sessao/SessaoPage.tsx'), 'utf8')
    const ids = [...src.slice(src.indexOf('const SESS_TABS'), src.indexOf(']', src.indexOf('const SESS_TABS'))).matchAll(/id: '(\w+)'/g)].map((m) => m[1])
    expect(ids).toEqual(['iniciativa', 'mural', 'diario', 'detalhes'])
    const track = src.slice(src.indexOf('<PanelTrack index={tabIdx}>'))
    expect(track.indexOf('<MuralPanel')).toBeLessThan(track.indexOf('<DiarioPanel'))
    expect(track.indexOf('<DiarioPanel')).toBeLessThan(track.indexOf('<DetalhesPanel'))
  })
})
