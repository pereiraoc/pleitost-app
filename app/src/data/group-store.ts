// PERSISTÊNCIA local-first do estado de GRUPO (issue #36 — aba EXPLORAÇÃO):
// região ativa + trilha do grupo no mapa da região, um namespace por grupo em
// `pleitost.groupState.<groupId>`. Segue o padrão do hero-store (leitura
// SÍNCRONA pra hidratar no primeiro render, cache em memória + notify pra
// useSyncExternalStore); só existe o canal 'imediato' — cada mutação grava
// o localStorage na hora (não há edits de combate debounced aqui).
//
// Issue #48: a trilha deixou de ser pontos {x,y} soltos e passou a ser HEXES
// de uma grade sobreposta ao mapa hex-based (ver exploracao.ts). Cada hex é
// identificado por {col,row} da grade; o centro em pixels da fonte é derivado
// da geometria (hexCenter), nunca guardado.
//
// Issue #68 (região ativa): o GM escolhe, por grupo, em qual REGIÃO o grupo
// está (dentre as com mapa — region-maps.ts). O id do doc de Localização raiz
// da região é gravado em `regiaoAtiva`; o mapa e o mapeamento hex→localização
// (hexmap-store) exibidos são os DESSA região.
//
// Issue #69 (caminho ordenado): a ordem dos hexes deixou de ser derivada de
// data e passou a ser a ORDEM EXPLÍCITA do array `hexes[]` (o caminho). O
// jogador insere paradas (inclusive no meio) e reordena por drag — a trilha
// traçada no mapa segue essa ordem. O campo `data` virou metadado opcional da
// parada (sem papel na ordenação).
//
// Issue #71 (token de grupo): `atualId` guarda qual hex é o ATUAL (a "moeda"
// no mapa); default = última parada do caminho quando não setado.
//
// Migração das formas antigas: a forma {pontos:[{x,y}]} (pré-#48) e a ausência
// de regiaoAtiva/atualId simplesmente não hidratam (isHex filtra pontos; os
// campos novos são opcionais). Sem dados reais migráveis, sancionado trocar a
// forma.
//
// GRADE DO MUNDO (pedido do mestre — trilhas portadas pro atlas): as coords
// dos hexes passaram da grade do Mundo Livre pra grade CALIBRADA do mapa-múndi
// (atlas-grid.ts; célula ML (c,r) ⇔ mundo (c+44,r+5)). `grade:'mundo'` marca
// estados já na grade nova; blob SEM o marcador (local antigo OU remoto de
// cliente antigo via setGroupStateFull) migra na leitura com o shift PAR — a
// paridade odd-q é preservada e ids/atualId ficam intactos.

import { useSyncExternalStore } from 'react'
import { createKeyedStoreChannel } from './store-kit'
import { ATLAS_COL_SHIFT, ATLAS_ROW_SHIFT } from '../map/atlas-grid'
import { cellAt, getHexMapState, type HexMapCell } from './hexmap-store'
import { MAPA_MUNDO_ID } from './seed-hexmaps'

export interface GroupHex {
  id: string
  /** Coluna da grade hexagonal sobreposta ao mapa (ver exploracao.ts). */
  col: number
  /** Linha da grade hexagonal (offset odd-q; centro derivado por hexCenter). */
  row: number
  /** Data ISO (YYYY-MM-DD) — metadado opcional da parada; não ordena (#69). */
  data?: string
  /** Doc de Localização do Atlas associado (id do catálogo), opcional. */
  localId?: string
  /** Rótulo livre da PARADA pro log do grupo (#85) — ex.: "acampamos aqui". */
  label?: string
  /** Tipo do ponto (#85): 'parada' (marco proeminente, criado pelo "Adicionar
   *  Parada") x 'caminho' (ponto de rota discreto, "Adicionar Caminho"). Manda
   *  na hierarquia da lista/mapa; um lugar nomeado ou rótulo também é parada. */
  kind?: 'parada' | 'caminho'
  /** VIAGEM (2026-10-06, "um meio por trecho"): meio escolhido (nome de
   *  `viagem.meios` do Contexto-Def) pro TRECHO que CHEGA nesta parada.
   *  Ausente = automático. Fica preso ao hex ao reordenar/remover paradas. */
  meio?: string
  /** AJUSTE POR ITEM (2026-10-06, "trecho define, item ajusta"): meio SÓ do
   *  passo que ENTRA neste hex (vale em hex de caminho e na parada de
   *  chegada). Ausente = herda o `meio` do trecho. Trocar o meio do trecho
   *  limpa os ajustes dele (setMeioTrecho). */
  meioPasso?: string
}

export interface GroupState {
  /** Id da VISTA ativa do mapa-múndi (mapa-vistas.ts; era o doc da região do
   *  registro antigo — o id do Mundo Livre é o mesmo), #68. */
  regiaoAtiva?: string
  /** Paradas do caminho na ORDEM explícita do array (#69). */
  hexes: GroupHex[]
  /** Hex ATUAL — a "moeda" do grupo no mapa (#71); default = última parada. */
  atualId?: string
  /** Coords na grade do MUNDO (atlas-grid). Ausente = blob antigo na grade do
   *  Mundo Livre → migra na leitura (shift +44,+5). */
  grade?: 'mundo'
  // (2026-10-06) o antigo `meios` (multi-seleção do grupo) foi substituído
  // pelo meio POR TRECHO (GroupHex.meio); blobs com `meios` são lidos e o
  // campo é ignorado (some na próxima gravação).
}

const STORE_PREFIX = 'pleitost.groupState.'

const memory = new Map<string, GroupState>()
const channel = createKeyedStoreChannel()

function emptyState(): GroupState {
  return { hexes: [], grade: 'mundo' }
}

/** Blob sem `grade:'mundo'` está na grade antiga do Mundo Livre → porta as
 *  coords pro mundo (shift par preserva o odd-q; ids/atualId intactos). */
function paraGradeMundo(hexes: GroupHex[], grade: unknown): GroupHex[] {
  if (grade === 'mundo') return hexes
  return hexes.map((h) => ({ ...h, col: h.col + ATLAS_COL_SHIFT, row: h.row + ATLAS_ROW_SHIFT }))
}

/** localStorage com try/catch — sem storage/quota degrada pra memória
 *  (mesma política do hero-store). */
function storage(): Storage | null {
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
}
function safeGet(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null
  } catch {
    return null
  }
}
function safeSet(key: string, value: string): void {
  try {
    storage()?.setItem(key, value)
  } catch {
    /* memória continua a fonte da sessão */
  }
}
function safeRemove(key: string): void {
  try {
    storage()?.removeItem(key)
  } catch {
    /* noop */
  }
}

function storageKey(groupId: string): string {
  return STORE_PREFIX + groupId
}

function isHex(raw: unknown): raw is GroupHex {
  if (!raw || typeof raw !== 'object') return false
  const h = raw as Record<string, unknown>
  return (
    typeof h.id === 'string' &&
    typeof h.col === 'number' &&
    Number.isFinite(h.col) &&
    typeof h.row === 'number' &&
    Number.isFinite(h.row) &&
    (h.data === undefined || typeof h.data === 'string') &&
    (h.localId === undefined || typeof h.localId === 'string') &&
    (h.label === undefined || typeof h.label === 'string') &&
    (h.kind === undefined || h.kind === 'parada' || h.kind === 'caminho') &&
    (h.meio === undefined || typeof h.meio === 'string') &&
    (h.meioPasso === undefined || typeof h.meioPasso === 'string')
  )
}

/** Blob CRU de trilha (localStorage, ou o `state.exploracao` da sala viva) →
 *  GroupState válido na grade do mundo: filtra hexes inválidos, porta a grade
 *  antiga; regiaoAtiva/atualId só valem se forem strings válidas e o atualId
 *  apontar um hex existente (senão cai no default = última parada). null =
 *  blob sem `hexes`. Fonte única da hidratação e do setGroupStateFull. */
export function normalizarGroupState(raw: unknown): GroupState | null {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<GroupState>
  if (!Array.isArray(parsed.hexes)) return null
  const hexes = paraGradeMundo(parsed.hexes.filter(isHex), parsed.grade)
  return {
    hexes,
    grade: 'mundo',
    ...(typeof parsed.regiaoAtiva === 'string' ? { regiaoAtiva: parsed.regiaoAtiva } : {}),
    ...(typeof parsed.atualId === 'string' && hexes.some((h) => h.id === parsed.atualId)
      ? { atualId: parsed.atualId }
      : {}),
  }
}

function hydrate(groupId: string): GroupState {
  const cached = memory.get(groupId)
  if (cached) return cached
  let state = emptyState()
  const raw = safeGet(storageKey(groupId))
  if (raw) {
    try {
      state = normalizarGroupState(JSON.parse(raw)) ?? emptyState()
    } catch {
      state = emptyState()
    }
  }
  memory.set(groupId, state)
  return state
}

/** Snapshot estável do estado do grupo (pra useSyncExternalStore). */
export function getGroupState(groupId: string): GroupState {
  return hydrate(groupId)
}

export function subscribeGroup(groupId: string, cb: () => void): () => void {
  return channel.subscribe(groupId, cb)
}

// F7: versão GLOBAL do store (qualquer grupo) — o gate do comércio
// (podeComerciar) precisa reagir a movimento em qualquer grupo.
let globalVersion = 0
const globalListeners = new Set<() => void>()
const notify = (groupId: string): void => {
  globalVersion++
  for (const cb of globalListeners) cb()
  channel.emit(groupId)
}

/** Reatividade global do group-store (React) — re-render quando QUALQUER grupo
 *  muda (usado pelo gate de comércio da LocationSheet). */
export function useGroupStoreVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      globalListeners.add(cb)
      return () => globalListeners.delete(cb)
    },
    () => globalVersion,
  )
}

/** Estado vazio (nenhuma parada, nenhuma região) → chave removida. */
function isEmpty(s: GroupState): boolean {
  return s.hexes.length === 0 && !s.regiaoAtiva
}

/** Canal 'imediato': memória (UI na hora) + notify + localStorage.
 *  `updatedAt` explícito preserva o carimbo de ORIGEM (pull do sync grava o
 *  carimbo do remoto — #379: senão a trilha puxada parecia "recém-editada" e
 *  vencia indevidamente a de outra sessão no last-writer-wins). */
function commit(groupId: string, next: GroupState, updatedAt?: string): void {
  memory.set(groupId, next)
  notify(groupId)
  if (isEmpty(next)) safeRemove(storageKey(groupId))
  else
    safeSet(
      storageKey(groupId),
      JSON.stringify({ ...next, updatedAt: updatedAt ?? new Date().toISOString() }),
    )
}

/** Migração única (bug: exploração da MESA vazava entre sessões): antes a
 *  exploração era keyed pela constante MESA_GRUPO_ID ('sessao:mesa') e virou
 *  escopada por sessão. Porta o estado ANTIGO (`from`) pro escopo `to` SE `to`
 *  está vazio e `from` tem dados — e depois LIMPA `from`, pra não portar duas
 *  vezes nem revazar entre sessões. Retorna true se portou algo. */
/** Carimbo da última edição LOCAL do grupo (gravado pelo commit no storage).
 *  Usado pelo sync da mesa (#379): pull não regride — local mais novo vence. */
export function groupStateUpdatedAt(groupId: string): string | null {
  try {
    const raw = localStorage.getItem(storageKey(groupId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { updatedAt?: unknown }
    return typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null
  } catch {
    return null
  }
}

/** Serialização canônica pro compare do sync (ignora updatedAt/ordem de chaves). */
export function groupStateJson(s: GroupState): string {
  return JSON.stringify({
    hexes: s.hexes,
    ...(s.regiaoAtiva ? { regiaoAtiva: s.regiaoAtiva } : {}),
    ...(s.atualId ? { atualId: s.atualId } : {}),
    // grade REAL do blob (não normalizada): remoto antigo ≠ local migrado de
    // propósito — o sync resolve por carimbo e o push carrega o marcador. Só
    // acompanha hexes: estado VAZIO serializa igual ao sentinel EMPTY do sync
    // (#379 — vazio nunca pode "parecer diferente" e sobrescrever trilha).
    ...(s.grade && s.hexes.length ? { grade: s.grade } : {}),
  })
}

/** Aplica um estado COMPLETO no store (sync da mesa: remoto→local). Filtra hexes
 *  inválidos, como a hidratação. */
export function setGroupStateFull(groupId: string, next: GroupState): void {
  const carimboRemoto = (next as { updatedAt?: unknown })?.updatedAt
  commit(
    groupId,
    normalizarGroupState(next) ?? normalizarGroupState({ ...(next ?? {}), hexes: [] })!,
    typeof carimboRemoto === 'string' ? carimboRemoto : undefined,
  )
}

export function migrateGroupState(from: string, to: string): boolean {
  if (from === to) return false
  const fromState = hydrate(from)
  if (isEmpty(fromState)) return false
  const toState = hydrate(to)
  if (!isEmpty(toState)) return false // destino já tem dados — nunca sobrescreve
  // Clobber 2026-08-18: migrar é MOVER, não editar — o carimbo de ORIGEM viaja
  // junto. Carimbar "agora" fazia um blob velho vencer o remoto consolidado no
  // sync ("local mais novo" → push) e apagar a trilha de todo mundo.
  commit(
    to,
    {
      hexes: fromState.hexes,
      grade: fromState.grade,
      ...(fromState.regiaoAtiva ? { regiaoAtiva: fromState.regiaoAtiva } : {}),
      ...(fromState.atualId ? { atualId: fromState.atualId } : {}),
    },
    groupStateUpdatedAt(from) ?? undefined,
  )
  commit(from, emptyState()) // remove a chave antiga
  return true
}

function newHexId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `hex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Data local de hoje em ISO (YYYY-MM-DD) — default do input de data. */
export function todayISO(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

// ── Região ativa (#68) ─────────────────────────────────────────────────────

/** Define a REGIÃO ativa do grupo (id do doc raiz da região com mapa). Ao
 *  trocar de região a trilha some do mapa (hexes são coordenadas relativas à
 *  grade da região); mantemos a trilha guardada mas o atualId volta ao default. */
export function setRegiaoAtiva(groupId: string, regionId: string): void {
  const cur = hydrate(groupId)
  if (cur.regiaoAtiva === regionId) return
  commit(groupId, { ...cur, regiaoAtiva: regionId })
}

// ── Meio por trecho (viagem do hexcrawl, 2026-10-06) ───────────────────────

/** Define o meio do TRECHO que chega na parada `hexId` (nome da config
 *  `viagem.meios`); null/'' volta ao automático (remove o campo). Limpa, no
 *  mesmo commit, os ajustes por item (`meioPasso`) dos hexes do trecho — da
 *  parada anterior (exclusive) até esta (inclusive). */
export function setMeioTrecho(groupId: string, hexId: string, meio: string | null): void {
  const cur = hydrate(groupId)
  const idx = cur.hexes.findIndex((h) => h.id === hexId)
  if (idx === -1) return
  const alvo = meio && meio.trim() ? meio : undefined
  let ini = idx
  while (ini > 0 && cur.hexes[ini - 1]!.kind === 'caminho') ini--
  const temAjuste = cur.hexes.slice(ini, idx + 1).some((h) => h.meioPasso !== undefined)
  if (cur.hexes[idx]!.meio === alvo && !temAjuste) return
  const next = cur.hexes.map((h, i) => {
    if (i < ini || i > idx) return h
    const c = { ...h }
    delete c.meioPasso
    if (i === idx) {
      if (alvo) c.meio = alvo
      else delete c.meio
    }
    return c
  })
  commit(groupId, { ...cur, hexes: next })
}

/** Ajusta o meio SÓ do passo que entra no hex `hexId` (`meioPasso`);
 *  null/'' = herdar do trecho (remove o campo). */
export function setMeioPasso(groupId: string, hexId: string, meio: string | null): void {
  const cur = hydrate(groupId)
  const idx = cur.hexes.findIndex((h) => h.id === hexId)
  if (idx === -1) return
  const alvo = meio && meio.trim() ? meio : undefined
  if (cur.hexes[idx]!.meioPasso === alvo) return
  const next = cur.hexes.slice()
  const h = { ...next[idx]! }
  if (alvo) h.meioPasso = alvo
  else delete h.meioPasso
  next[idx] = h
  commit(groupId, { ...cur, hexes: next })
}

// ── Trilha / caminho (#69) ──────────────────────────────────────────────────

/** Hex já marcado numa dada célula (col,row), ou null — pra toggle/lookup. */
export function hexAt(hexes: GroupHex[], col: number, row: number): GroupHex | null {
  return hexes.find((h) => h.col === col && h.row === row) ?? null
}

/** Acrescenta uma parada AO FINAL do caminho (id gerado aqui) e devolve o hex
 *  criado. Por padrão dedup (célula já parada → devolve a existente);
 *  `allowDuplicate` permite REVISITAR o mesmo lugar (#82). */
export function addGroupHex(
  groupId: string,
  hex: Omit<GroupHex, 'id'>,
  allowDuplicate = false,
): GroupHex {
  return insertGroupHex(groupId, hex, Infinity, allowDuplicate)
}

/** Insere uma parada no caminho na posição `index` (0 = início; ≥ length =
 *  fim). Por padrão, se a célula já for parada devolve a existente sem mover;
 *  `allowDuplicate=true` cria uma NOVA parada mesmo no mesmo hex (revisitar o
 *  mesmo lugar no caminho, #82). */
export function insertGroupHex(
  groupId: string,
  hex: Omit<GroupHex, 'id'>,
  index: number,
  allowDuplicate = false,
): GroupHex {
  const cur = hydrate(groupId)
  if (!allowDuplicate) {
    const existente = hexAt(cur.hexes, hex.col, hex.row)
    if (existente) return existente
  }
  const created: GroupHex = { ...hex, id: newHexId() }
  const at = Math.max(0, Math.min(cur.hexes.length, Math.floor(index)))
  const hexes = cur.hexes.slice()
  hexes.splice(at, 0, created)
  commit(groupId, { ...cur, hexes })
  return created
}

/** Move a parada `hexId` pra posição `toIndex` (drag-reorder do caminho, #69). */
export function moveGroupHex(groupId: string, hexId: string, toIndex: number): void {
  const cur = hydrate(groupId)
  const from = cur.hexes.findIndex((h) => h.id === hexId)
  if (from === -1) return
  const hexes = cur.hexes.slice()
  const [moved] = hexes.splice(from, 1)
  const to = Math.max(0, Math.min(hexes.length, Math.floor(toIndex)))
  hexes.splice(to, 0, moved!) // from !== -1 garante que splice removeu um item
  // no-op se a ordem não mudou (evita render/gravação inútil)
  if (hexes.every((h, i) => h.id === cur.hexes[i]!.id)) return
  commit(groupId, { ...cur, hexes })
}

/** Atualiza data/local de uma parada existente. */
export function updateGroupHex(
  groupId: string,
  hexId: string,
  patch: Partial<Omit<GroupHex, 'id'>>,
): void {
  const cur = hydrate(groupId)
  const idx = cur.hexes.findIndex((h) => h.id === hexId)
  if (idx === -1) return
  const next = cur.hexes.slice()
  const merged = { ...next[idx]!, ...patch } // idx !== -1 garante a parada
  // localId/data/label vazios removem o campo (o JSON não guarda undefined).
  if (!merged.localId) delete merged.localId
  if (!merged.data) delete merged.data
  if (!merged.label || !merged.label.trim()) delete merged.label
  next[idx] = merged
  commit(groupId, { ...cur, hexes: next })
}

/** Remove uma parada do caminho (× do popover / da lista). Se era o ATUAL,
 *  o atualId cai no default (última parada). */
export function removeGroupHex(groupId: string, hexId: string): void {
  const cur = hydrate(groupId)
  const next = cur.hexes.filter((h) => h.id !== hexId)
  if (next.length === cur.hexes.length) return
  const nextState: GroupState = { ...cur, hexes: next }
  // era o ATUAL → volta ao default (última parada); o ...cur carrega o antigo
  // atualId, então apago explicitamente.
  if (cur.atualId === hexId) delete nextState.atualId
  commit(groupId, nextState)
}

// ── Token / hex atual (#71) ─────────────────────────────────────────────────

/** Define o hex ATUAL (a moeda). null volta ao default (última parada). */
export function setAtualHex(groupId: string, hexId: string | null): void {
  const cur = hydrate(groupId)
  if (hexId && !cur.hexes.some((h) => h.id === hexId)) return
  const next: GroupState = { ...cur }
  if (hexId) next.atualId = hexId
  else delete next.atualId
  if (next.atualId === cur.atualId) return
  commit(groupId, next)
}

/** Hex ATUAL = o setado explicitamente (#71) ou, no default, a última parada
 *  do caminho (ordem explícita, #69). NÃO muta a lista. */
export function hexAtual(state: GroupState): GroupHex | null {
  if (state.atualId) {
    const t = state.hexes.find((h) => h.id === state.atualId)
    if (t) return t
  }
  return state.hexes.length ? state.hexes[state.hexes.length - 1]! : null
}

/** LUGAR de uma parada — a MESMA resolução da exploração (#214/#37): a célula
 *  pintada no mapa do mundo (o mestre marcou o lugar no mapa:mundo) vence; sem
 *  célula, o `localId` carimbado no próprio hex (associação manual/legado). */
export function localIdDaParada(
  h: Pick<GroupHex, 'col' | 'row' | 'localId'>,
  cells: readonly HexMapCell[],
): string | undefined {
  return cellAt(cells as HexMapCell[], h.col, h.row)?.localId ?? h.localId
}

/** Contexto do gate do comércio além das trilhas deste aparelho. */
export interface ContextoComercio {
  /** Trilhas a mais (blob cru): a da SALA VIVA (`state.exploracao`, por
   *  sessão) — chega aqui sem depender da aba GRUPO ter sincronizado. */
  extras?: readonly unknown[]
  /** Células do mapa do mundo; default = hexmap-store (mapa:mundo). */
  cells?: readonly HexMapCell[]
  /** Lugar DONO da loja que `id` mostra (ele mesmo, ou o bairro/cidade que
   *  contém o ponto de interesse) — null = sem loja. Ausente = só o lugar exato. */
  lojaDe?: (id: string) => string | null
}

/** Lugares onde algum grupo conhecido está PARADO agora (hex atual de cada
 *  trilha: as do aparelho + as `extras`), resolvidos como na exploração. */
export function locaisAtuaisDosGrupos(ctx: ContextoComercio = {}): string[] {
  const cells = ctx.cells ?? getHexMapState(MAPA_MUNDO_ID).cells
  const estados: GroupState[] = []
  const ids = new Set<string>(memory.keys())
  const s = storage()
  if (s) {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(STORE_PREFIX)) ids.add(k.slice(STORE_PREFIX.length))
    }
  }
  for (const gid of ids) estados.push(getGroupState(gid))
  for (const raw of ctx.extras ?? []) {
    const st = normalizarGroupState(raw)
    if (st) estados.push(st)
  }
  const out = new Set<string>()
  for (const st of estados) {
    const atual = hexAtual(st)
    const lid = atual ? localIdDaParada(atual, cells) : undefined
    if (lid) out.add(lid)
  }
  return [...out]
}

/** F7 (#347, report a751ea41): o COMÉRCIO de um local só libera quando algum
 *  GRUPO está PARADO nele — hex ATUAL com o lugar do doc (célula do mapa OU
 *  hex carimbado, como a exploração resolve). Ponto de interesse sem loja
 *  própria mostra a loja de quem o contém (`lojaDe`): libera se o grupo está
 *  em qualquer lugar que mostra ESSA loja (o bairro ou um ponto dentro dele).
 *  O Modo Mestre e a loja no mural não passam por aqui (comercio-gate). */
export function podeComerciar(docId: string, ctx: ContextoComercio = {}): boolean {
  if (!docId) return false
  const atuais = locaisAtuaisDosGrupos(ctx)
  if (atuais.includes(docId)) return true
  const dono = ctx.lojaDe?.(docId)
  return !!dono && atuais.some((id) => ctx.lojaDe!(id) === dono)
}

/** SÓ testes: zera a memória (não o localStorage) — simula reload da página. */
export function __resetGroupStoreMemoryForTests(): void {
  memory.clear()
}
