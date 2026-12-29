// CARTAS DE OBJETIVO: leitura da nota, entrega na mesa, sigilo e mescla.
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAventura } from '../src/aventura/parse-aventura'
import { mergeRecordBlobsByUpdatedAt } from '../src/data/collection-merge'
import { escolhasDaFicha } from '../src/data/hero-qr'
import { comObjetivo, objetivosDe, semObjetivo } from '../src/data/objetivos'
import { applyFmEdits } from '../src/data/hero-store'
import { InMemorySessionRepo } from '../src/data/session-repo/in-memory'
import { setLiveSession, type LiveSession } from '../src/data/session-repo/live-session'
import { donoDaCarta, entregarCarta, entregasDe, receberCartas } from '../src/data/session-repo/objetivo-actions'
import { extractFmBlob } from '../src/data/session-repo/publish'
import type { CharacterState, CharacterSummary } from '../src/data/session-repo/contract'

const raiz = path.dirname(fileURLToPath(import.meta.url))
const body = fs.readFileSync(path.join(raiz, 'fixtures', 'aventuras', 'Pós Grenal.md'), 'utf8')
const cartas = parseAventura({ id: 'Aventuras/Pós Grenal', body }).objetivos

afterEach(() => setLiveSession(null))

describe('cartas na nota da aventura', () => {
  it('lê as simples e as duplas, com ícone e sem wikilink', () => {
    expect(cartas.map((c) => c.nome)).toEqual([
      'O Malandro', 'O Negociante', 'O Romântico', 'O Aproveitador', 'O Torcedor de Verdade', 'O Endividado',
      'O Taurilênico', 'O Profeta de Botequim', 'O Brigão', 'O Protetor Interesseiro', 'O Apostador', 'O Purista Político',
    ])
    expect(cartas.filter((c) => c.dupla)).toHaveLength(6)
    expect(cartas[0]).toMatchObject({ publico: 'Sair da noite com dinheiro no bolso.', privado: 'Vender algo que você roubou.' })
    expect(new Set(cartas.map((c) => c.icone)).size).toBe(12)
    for (const c of cartas) expect(c.publico + c.privado).not.toContain('[[')
  })
})

describe('entrega na mesa', () => {
  async function mesa() {
    const repo = new InMemorySessionRepo()
    const s = await repo.createSession({ name: 'Mesa', gmUserId: 'gm', code: 'ABC123' })
    const heroi = (memberId: string, nome: string) =>
      repo.insertCharacter({
        sessionId: s.id, memberId, kind: 'heroi', tutorCharacterId: null, characterPath: `local:Heroi:${nome}`, visibility: 'visible',
        summary: { nome, family: 'Heroi' } as unknown as CharacterSummary, state: {} as CharacterState,
      })
    const a = await heroi('u1', 'Ana')
    const b = await heroi('u2', 'Bento')
    const live = (): LiveSession => ({ sessionId: s.id, gmUserId: 'gm', state: {}, characters: [a, b], members: [], encounters: [] })
    setLiveSession(live())
    const linha = async (id: string) => (await repo.findCharactersBySession(s.id)).find((c) => c.id === id)!
    return { repo, s, a, b, live, linha }
  }
  function ficha() {
    let fm: Record<string, unknown> = { Biografia: { Anotacoes: 'minhas notas' } }
    return { ler: () => fm, gravar: (e: [string, unknown][]) => void (fm = applyFmEdits(fm, Object.fromEntries(e))) }
  }

  it('entregar habilita a parte; ao receber, a carta fica na ficha e a mesa só guarda o recibo', async () => {
    const { repo, s, a, live, linha } = await mesa()
    const f = ficha()
    await entregarCarta(repo, live(), cartas[0]!, a.id)
    expect((await repo.findSessionById(s.id))!.state.cartasObjetivo).toBe(true)
    expect(await receberCartas(repo, s.id, a.id, f.ler, f.gravar)).toEqual(['O Malandro'])
    expect(objetivosDe(f.ler())).toMatchObject([{ nome: 'O Malandro', privado: 'Vender algo que você roubou.' }])
    expect((f.ler()['Biografia'] as Record<string, unknown>)['Anotacoes']).toBe('minhas notas')
    expect(JSON.stringify((await linha(a.id)).state)).not.toContain('Vender algo')
    expect(entregasDe(await linha(a.id))).toMatchObject([{ nome: 'O Malandro', recebida: true }])
    expect(await receberCartas(repo, s.id, a.id, f.ler, f.gravar)).toEqual([])
  })

  it('passar a carta a outro personagem tira de quem a tinha', async () => {
    const { repo, s, a, b, live, linha } = await mesa()
    const f = ficha()
    await entregarCarta(repo, live(), cartas[0]!, a.id)
    await receberCartas(repo, s.id, a.id, f.ler, f.gravar)
    await entregarCarta(repo, live(), cartas[0]!, b.id)
    expect(donoDaCarta(await repo.findCharactersBySession(s.id), cartas[0]!.id)?.id).toBe(b.id)
    await receberCartas(repo, s.id, a.id, f.ler, f.gravar)
    expect(objetivosDe(f.ler())).toEqual([])
    expect(entregasDe(await linha(a.id))).toEqual([])
  })

  it('recolher antes de chegar não deixa rastro; sem a ficha no aparelho nada é recebido', async () => {
    const { repo, s, a, live, linha } = await mesa()
    await entregarCarta(repo, live(), cartas[1]!, a.id)
    expect(await receberCartas(repo, s.id, a.id, () => null, () => {})).toEqual([])
    expect(entregasDe(await linha(a.id))).toHaveLength(1)
    await entregarCarta(repo, live(), cartas[1]!, '')
    expect(entregasDe(await linha(a.id))).toEqual([])
  })
})

describe('na ficha', () => {
  const carta = { id: 'x', nome: 'Vingança', icone: '🩸', publico: 'p', privado: 'segredo' }
  const com = (fm: Record<string, unknown>, iso: string) => applyFmEdits(fm, Object.fromEntries(comObjetivo(fm, carta, new Date(iso))))

  it('não vai pra mesa nem pro QR', () => {
    const fm = com({ Biografia: { Apelido: 'Zé' } }, '2026-12-01T00:00:00Z')
    expect(extractFmBlob(fm)['Biografia']).toEqual({ Apelido: 'Zé' })
    expect(objetivosDe(fm)).toHaveLength(1)
    expect(JSON.stringify(escolhasDaFicha(fm))).not.toContain('segredo')
  })

  it('edição em outro aparelho não perde a carta, e a removida não volta', () => {
    const blob = (updatedAt: string, frontmatter: unknown) => JSON.stringify({ h: { id: 'h', kind: 'Heroi', updatedAt, frontmatter } })
    const velho = com({ Biografia: { Anotacoes: 'a' } }, '2026-12-01T00:00:00Z')
    const ler = (r: { value: string }) => (JSON.parse(r.value) as { h: { frontmatter: Record<string, unknown> } }).h.frontmatter
    const novo = ler(mergeRecordBlobsByUpdatedAt(blob('2026-12-01T00:00:00Z', velho), blob('2026-12-02T00:00:00Z', { Biografia: { Anotacoes: 'b' } })))
    expect((novo['Biografia'] as Record<string, unknown>)['Anotacoes']).toBe('b')
    expect(objetivosDe(novo)).toHaveLength(1)
    const sem = applyFmEdits(velho, Object.fromEntries(semObjetivo(velho, 'x', new Date('2026-12-03T00:00:00Z'))))
    expect(objetivosDe(ler(mergeRecordBlobsByUpdatedAt(blob('2026-12-02T00:00:00Z', velho), blob('2026-12-03T00:00:00Z', sem))))).toEqual([])
  })
})
