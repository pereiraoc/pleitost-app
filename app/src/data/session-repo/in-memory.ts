// InMemorySessionRepo — fake COMPLETO do contrato (mesmo papel do
// tests/helpers/in-memory-session-repo.ts do pleitost-sync): implementa
// SessionRepo + SessionRealtime em memória, com notificação síncrona a cada
// mutação. É o transporte dos testes (unit/jsdom/E2E multi-cliente com dois
// "clientes" compartilhando a MESMA instância) — nenhum teste toca o Supabase.
import {
  SessionCodeCollisionError,
  SessionEncounterAlreadyActiveError,
  SessionEncounterNotFoundError,
  muralJaTem,
  DiarioIndisponivelError,
  type DiarioEntrada,
  type LojaComprarResultado,
  type MuralItem,
  type CharacterKind,
  type CharacterState,
  type CharacterStateDelta,
  type CharacterSummary,
  type CharacterSummaryDelta,
  type CharacterVisibility,
  type Encounter,
  type EncounterRoster,
  type EncounterTurnState,
  type GroupInventoryItem,
  type Session,
  type SessionCharacter,
  type SessionEvent,
  type SessionMember,
  type SessionRealtime,
  type SessionRepo,
  type SessionRole,
  type SyncEncounterDifficulty,
} from './contract'
import type { Tier } from '../commerce'
import { DIARIO_MAX_ENTRADAS, entradaParaGravar, upsertEntrada, validarDiarioEntrada } from './diario'

let seq = 0
const nextId = (prefix: string) => `${prefix}_${++seq}`
const now = () => new Date().toISOString()

export class InMemorySessionRepo implements SessionRepo, SessionRealtime {
  sessions = new Map<string, Session>()
  members: SessionMember[] = []
  characters = new Map<string, SessionCharacter>()
  events: SessionEvent[] = []
  encounters = new Map<string, Encounter>()
  private listeners = new Map<string, Set<() => void>>()

  /* ── realtime ── */
  subscribe(sessionId: string, onChange: () => void): () => void {
    let set = this.listeners.get(sessionId)
    if (!set) this.listeners.set(sessionId, (set = new Set()))
    set.add(onChange)
    return () => set!.delete(onChange)
  }
  private notify(sessionId: string) {
    for (const cb of this.listeners.get(sessionId) ?? []) cb()
  }

  /* ── sessões ── */
  async createSession(input: { name: string; gmUserId: string; code: string; state?: Partial<Session['state']> }): Promise<Session> {
    for (const s of this.sessions.values()) {
      if (s.code === input.code) throw new SessionCodeCollisionError(input.code)
    }
    const sess: Session = {
      id: nextId('sess'),
      code: input.code.toUpperCase(),
      gmUserId: input.gmUserId,
      name: input.name,
      state: structuredClone(input.state ?? {}),
      createdAt: now(),
      endedAt: null,
    }
    this.sessions.set(sess.id, sess)
    return sess
  }
  async findSessionByCode(code: string): Promise<Session | null> {
    const up = code.toUpperCase()
    return [...this.sessions.values()].find((s) => s.code === up && !s.endedAt) ?? null
  }
  async joinSessionByCode(code: string, who: { userId: string; displayName: string }): Promise<Session | null> {
    const sess = await this.findSessionByCode(code.trim())
    if (!sess) return null
    if (!(await this.findMember(sess.id, who.userId))) {
      await this.insertMember({
        sessionId: sess.id,
        userId: who.userId,
        role: sess.gmUserId === who.userId ? 'gm' : 'player',
        displayName: who.displayName.trim() || 'Convidado',
      })
    }
    return structuredClone(sess)
  }
  /** SÓ testes: modela a RLS do Supabase pra um usuário "logado". null (default)
   *  = sem checagem (os testes antigos escrevem como quiserem). Com um id:
   *  updateSessionState só pro MESTRE (RLS gm-only de `sessions`) e as RPCs de
   *  membro (inventário) só pra membro ou mestre — mesma regra do servidor. */
  actingUserId: string | null = null
  private exigirMestre(sess: Session, op: string) {
    if (this.actingUserId !== null && this.actingUserId !== sess.gmUserId) {
      throw new Error(`${op}: sem permissão pra editar esta sessão (ou sessão inexistente)`)
    }
  }
  private exigirMembro(sess: Session, op: string) {
    if (this.actingUserId === null || this.actingUserId === sess.gmUserId) return
    if (!this.members.some((m) => m.sessionId === sess.id && m.userId === this.actingUserId)) {
      throw new Error(`${op}: not a session member`)
    }
  }
  async updateSessionState(sessionId: string, patch: Partial<Session['state']>): Promise<void> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return
    this.exigirMestre(sess, 'updateSessionState')
    sess.state = { ...sess.state, ...patch }
    this.notify(sessionId)
  }
  /* ── mural (storage fake) ── */
  /** SÓ testes: uploads/remoções do bucket `mural` (o storage real é o Supabase). */
  muralUploads: { sessionId: string; url: string; imagem: Blob }[] = []
  muralRemovidos: string[] = []
  async uploadMuralImagem(sessionId: string, imagem: Blob): Promise<string> {
    const url = `blob:mural/${sessionId}/${nextId('img')}.jpg`
    this.muralUploads.push({ sessionId, url, imagem })
    return url
  }
  async removerMuralImagem(url: string): Promise<void> {
    this.muralRemovidos.push(url)
  }
  async muralAdd(sessionId: string, item: MuralItem): Promise<MuralItem[] | null> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return null
    const mural = sess.state.mural ?? []
    // MESMA regra da RPC: só deduplica por target/url (item-loja sempre entra —
    // o dedupe dele é do cliente, mural-actions)
    if (muralJaTem(mural, { target: item.target, url: item.url })) return structuredClone(mural)
    sess.state = { ...sess.state, mural: [...mural, structuredClone(item)] }
    this.notify(sessionId)
    return structuredClone(sess.state.mural!)
  }
  async muralRemove(sessionId: string, id: string): Promise<MuralItem | null> {
    const sess = this.sessions.get(sessionId)
    const item = sess?.state.mural?.find((m) => m.id === id)
    if (!sess || !item) return null
    sess.state = { ...sess.state, mural: sess.state.mural!.filter((m) => m.id !== id) }
    this.notify(sessionId)
    return structuredClone(item)
  }
  /** SÓ testes: false = a RPC session_diario_* não foi aplicada (PGRST202). */
  diarioRpc = true
  /** Espelha session_diario_upsert: membro ou mestre; valida forma/limites;
   *  preserva criadoEm existente; carimba atualizadoEm. Sem a RPC, só o mestre
   *  grava (read-merge-write sob a RLS gm-only); membro → DiarioIndisponivelError. */
  async diarioUpsert(sessionId: string, entrada: DiarioEntrada): Promise<boolean> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return false
    if (!this.diarioRpc) {
      if (this.actingUserId !== null && this.actingUserId !== sess.gmUserId) throw new DiarioIndisponivelError()
    } else {
      this.exigirMembro(sess, 'session_diario_upsert')
    }
    if (validarDiarioEntrada(entrada)) return false
    const lista = sess.state.diario ?? []
    const existente = lista.find((e) => e.id === entrada.id)
    if (!existente && lista.length >= DIARIO_MAX_ENTRADAS) return false
    const nova: DiarioEntrada = {
      ...entradaParaGravar(entrada),
      criadoEm: existente?.criadoEm ?? entrada.criadoEm,
      atualizadoEm: now(),
    }
    sess.state = { ...sess.state, diario: upsertEntrada(lista, nova) }
    this.notify(sessionId)
    return true
  }
  async diarioRemove(sessionId: string, id: string): Promise<boolean> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return false
    if (this.actingUserId !== null && this.actingUserId !== sess.gmUserId) return false
    sess.state = { ...sess.state, diario: (sess.state.diario ?? []).filter((e) => e.id !== id) }
    this.notify(sessionId)
    return true
  }
  async inventarioSet(sessionId: string, chave: string, item: GroupInventoryItem | null): Promise<void> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return
    this.exigirMembro(sess, 'inventarioSet')
    const pool = { ...(sess.state.inventarioGrupo ?? {}) }
    if (item) pool[chave] = structuredClone(item)
    else delete pool[chave]
    sess.state = { ...sess.state, inventarioGrupo: pool }
    this.notify(sessionId)
  }
  async inventarioTirar(sessionId: string, chaves: string[]): Promise<string[]> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return []
    this.exigirMembro(sess, 'inventarioTirar')
    const pool = { ...(sess.state.inventarioGrupo ?? {}) }
    const sairam = [...new Set(chaves)].filter((k) => k in pool)
    if (!sairam.length) return []
    for (const k of sairam) delete pool[k]
    sess.state = { ...sess.state, inventarioGrupo: pool }
    this.notify(sessionId)
    return sairam
  }
  /** SÓ testes: false = a RPC session_loja_comprar não foi aplicada (PGRST202). */
  lojaRpc = true
  /** Espelha session_loja_comprar: membro ou mestre; confere a rolagem; decrementa
   *  a entrada (some ao zerar); null/'esgotou' quando não havia. */
  async lojaComprar(sessionId: string, localId: string, rolagemId: string, key: string, tier: Tier): Promise<LojaComprarResultado> {
    if (!this.lojaRpc) return { status: 'sem-rpc' }
    const sess = this.sessions.get(sessionId)
    if (!sess) throw new Error('lojaComprar: not a session member')
    this.exigirMembro(sess, 'lojaComprar')
    const loja = sess.state.lojas?.[localId]
    if (!loja || loja.rolagemId !== rolagemId) return { status: 'esgotou' }
    const idx = loja.pronta.findIndex((e) => e.key === key && e.tier === tier)
    const qtd = idx < 0 ? 0 : loja.pronta[idx]!.quantidade
    if (!(qtd >= 1)) return { status: 'esgotou' }
    const pronta =
      qtd === 1
        ? loja.pronta.filter((_, i) => i !== idx)
        : loja.pronta.map((e, i) => (i === idx ? { ...e, quantidade: qtd - 1 } : e))
    sess.state = { ...sess.state, lojas: { ...sess.state.lojas, [localId]: { ...loja, pronta } } }
    this.notify(sessionId)
    return { status: 'ok', restante: qtd - 1 }
  }
  async setExploracao(sessionId: string, exploracao: Session['state']['exploracao']): Promise<void> {
    const sess = this.sessions.get(sessionId)
    if (!sess) return
    sess.state = { ...sess.state, exploracao }
    this.notify(sessionId)
  }
  async findSessionsByUser(userId: string): Promise<Session[]> {
    const ids = new Set(
      [...this.members.values()].flat().filter((m) => m.userId === userId).map((m) => m.sessionId),
    )
    return [...this.sessions.values()].filter((s) => ids.has(s.id) && !s.endedAt)
  }
  async findSessionById(id: string): Promise<Session | null> {
    return this.sessions.get(id) ?? null
  }
  async endSession(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId)
    if (s) {
      s.endedAt = now()
      this.notify(sessionId)
    }
  }
  async updateSessionName(sessionId: string, name: string): Promise<void> {
    const s = this.sessions.get(sessionId)
    if (s) {
      s.name = name
      this.notify(sessionId)
    }
  }

  /* ── members ── */
  async insertMember(input: {
    sessionId: string
    userId: string
    role: SessionRole
    displayName: string
  }): Promise<SessionMember> {
    const m: SessionMember = { ...input, joinedAt: now() }
    this.members.push(m)
    this.notify(input.sessionId)
    return structuredClone(m)
  }
  async findMember(sessionId: string, userId: string): Promise<SessionMember | null> {
    return this.members.find((m) => m.sessionId === sessionId && m.userId === userId) ?? null
  }
  async updateMemberDisplayName(sessionId: string, userId: string, displayName: string): Promise<void> {
    const m = this.members.find((x) => x.sessionId === sessionId && x.userId === userId)
    if (m) {
      m.displayName = displayName
      this.notify(sessionId)
    }
  }
  async removeMember(sessionId: string, userId: string): Promise<void> {
    this.members = this.members.filter((m) => !(m.sessionId === sessionId && m.userId === userId))
    this.notify(sessionId)
  }
  async listMembers(sessionId: string): Promise<SessionMember[]> {
    // clones (como o Supabase devolve objetos novos): instância interna vazada
    // seria mutada in-place pelo repo e o merge da sala viva veria "igual"
    return this.members.filter((m) => m.sessionId === sessionId).map((m) => structuredClone(m))
  }

  /* ── personagens ── */
  async insertCharacter(
    input: Parameters<SessionRepo['insertCharacter']>[0],
  ): Promise<SessionCharacter> {
    const c: SessionCharacter = {
      id: nextId('char'),
      sessionId: input.sessionId,
      memberId: input.memberId,
      kind: input.kind,
      tutorCharacterId: input.tutorCharacterId,
      characterPath: input.characterPath,
      visibility: input.visibility,
      summary: structuredClone(input.summary),
      state: structuredClone(input.state),
      fmBlob: structuredClone(input.fmBlob ?? {}),
      updatedAt: now(),
      encounterId: input.encounterId ?? null,
      createdByEncounterId: input.createdByEncounterId ?? null,
    }
    this.characters.set(c.id, c)
    this.notify(c.sessionId)
    return structuredClone(c)
  }
  private char(id: string): SessionCharacter | undefined {
    return this.characters.get(id)
  }
  async updateCharacterState(characterId: string, delta: CharacterStateDelta): Promise<void> {
    const c = this.char(characterId)
    if (!c) return
    // merge per top-level (semântica do servidor — transport.md)
    c.state = { ...c.state, ...structuredClone(delta) } as CharacterState
    c.updatedAt = now()
    this.notify(c.sessionId)
  }
  async updateCharacterSummary(characterId: string, delta: CharacterSummaryDelta): Promise<void> {
    const c = this.char(characterId)
    if (!c) return
    c.summary = { ...c.summary, ...structuredClone(delta) } as CharacterSummary
    c.updatedAt = now()
    this.notify(c.sessionId)
  }
  async updateCharacterFmBlob(characterId: string, newBlob: Record<string, unknown>): Promise<void> {
    const c = this.char(characterId)
    if (!c) return
    c.fmBlob = structuredClone(newBlob)
    c.updatedAt = now()
    this.notify(c.sessionId)
  }
  async updateCharacterPath(characterId: string, characterPath: string): Promise<void> {
    const c = this.char(characterId)
    if (!c) return
    c.characterPath = characterPath
    c.updatedAt = now()
    this.notify(c.sessionId)
  }
  async removeCharacter(characterId: string): Promise<void> {
    const c = this.char(characterId)
    if (c) {
      this.characters.delete(characterId)
      this.notify(c.sessionId)
    }
  }
  async setCharacterVisibility(characterId: string, visibility: CharacterVisibility): Promise<void> {
    const c = this.char(characterId)
    if (c) {
      c.visibility = visibility
      c.updatedAt = now()
      this.notify(c.sessionId)
    }
  }
  async findCharactersBySession(sessionId: string): Promise<SessionCharacter[]> {
    // CLONES, como um transporte de rede: cada fetch devolve objetos novos.
    // Devolver as instâncias internas (mutadas no lugar pelos updates)
    // escondia bugs de efeito no cliente — `meuChar` nunca mudava de
    // identidade e nem backflow nem publicação reagiam (#573).
    return [...this.characters.values()].filter((c) => c.sessionId === sessionId).map((c) => structuredClone(c))
  }
  async findHeroiByMember(sessionId: string, memberId: string): Promise<SessionCharacter | null> {
    return (
      [...this.characters.values()].find(
        (c) => c.sessionId === sessionId && c.memberId === memberId && c.kind === 'heroi',
      ) ?? null
    )
  }

  /* ── eventos ── */
  async insertEvent(input: Parameters<SessionRepo['insertEvent']>[0]): Promise<SessionEvent> {
    const e: SessionEvent = { id: nextId('evt'), createdAt: now(), ...input }
    this.events.push(e)
    this.notify(input.sessionId)
    return e
  }

  /* ── encounters (F7b) ── */
  async insertEncounter(input: {
    sessionId: string
    sourceNotePath: string
    name: string
    roster: EncounterRoster
    difficulty: SyncEncounterDifficulty | null
  }): Promise<Encounter> {
    const e: Encounter = {
      id: nextId('enc'),
      sessionId: input.sessionId,
      sourceNotePath: input.sourceNotePath,
      name: input.name,
      status: 'prepared',
      roster: structuredClone(input.roster),
      difficulty: input.difficulty ? structuredClone(input.difficulty) : null,
      revealedCharacterIds: [],
      turnState: null,
      createdAt: now(),
      startedAt: null,
      archivedAt: null,
    }
    this.encounters.set(e.id, e)
    this.notify(e.sessionId)
    // clone: quem recebe pode pôr no live (otimista) — a instância interna é
    // mutada in-place pelo repo e o merge da sala a veria "igual"
    return structuredClone(e)
  }
  async listEncountersBySession(sessionId: string): Promise<Encounter[]> {
    // clones (ver listMembers)
    return [...this.encounters.values()].filter((e) => e.sessionId === sessionId).map((e) => structuredClone(e))
  }
  async startEncounter(
    encounterId: string,
    createNpcInputs: ReadonlyArray<{
      memberId: string
      kind: CharacterKind
      characterPath: string
      summary: CharacterSummary
      state: CharacterState
    }> = [],
  ): Promise<void> {
    const enc = this.encounters.get(encounterId)
    if (!enc) throw new SessionEncounterNotFoundError(encounterId)
    const active = [...this.encounters.values()].find(
      (e) => e.sessionId === enc.sessionId && e.status === 'active',
    )
    if (active) throw new SessionEncounterAlreadyActiveError(enc.sessionId)
    enc.status = 'active'
    enc.startedAt = now()
    // herói+companheiro entram no combate; NPCs do roster são criados
    for (const c of this.characters.values()) {
      if (c.sessionId === enc.sessionId && (c.kind === 'heroi' || c.kind === 'companheiro')) {
        c.encounterId = enc.id
      }
    }
    for (const npc of createNpcInputs) {
      await this.insertCharacter({
        sessionId: enc.sessionId,
        memberId: npc.memberId,
        kind: npc.kind,
        tutorCharacterId: null,
        characterPath: npc.characterPath,
        visibility: 'visible',
        summary: npc.summary,
        state: npc.state,
        encounterId: enc.id,
        createdByEncounterId: enc.id,
      })
    }
    this.notify(enc.sessionId)
  }
  async endEncounter(encounterId: string): Promise<void> {
    const enc = this.encounters.get(encounterId)
    if (!enc) throw new SessionEncounterNotFoundError(encounterId)
    enc.status = 'archived'
    enc.archivedAt = now()
    for (const c of this.characters.values()) {
      if (c.sessionId !== enc.sessionId || c.encounterId !== enc.id) continue
      // pré-existentes voltam pra Mesa; NPCs criados PELO combate arquivam junto
      if (c.createdByEncounterId !== enc.id) c.encounterId = null
    }
    this.notify(enc.sessionId)
  }
  async toggleRevealCharacter(encounterId: string, characterId: string): Promise<string[]> {
    const enc = this.encounters.get(encounterId)
    if (!enc) throw new SessionEncounterNotFoundError(encounterId)
    const i = enc.revealedCharacterIds.indexOf(characterId)
    if (i >= 0) enc.revealedCharacterIds.splice(i, 1)
    else enc.revealedCharacterIds.push(characterId)
    this.notify(enc.sessionId)
    return [...enc.revealedCharacterIds]
  }
  async updateEncounterTurnState(
    encounterId: string,
    turnState: EncounterTurnState | null,
  ): Promise<void> {
    const enc = this.encounters.get(encounterId)
    if (!enc) throw new SessionEncounterNotFoundError(encounterId)
    enc.turnState = turnState ? structuredClone(turnState) : null
    this.notify(enc.sessionId)
  }
}
