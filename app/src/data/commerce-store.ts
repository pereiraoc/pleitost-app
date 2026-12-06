// PERSISTÊNCIA da loja por Localização (issues #72/#93) — espelha o padrão dos
// demais stores (leitura síncrona pra hidratar no 1º render, cache em memória +
// notify pra useSyncExternalStore). A rolagem é PERSISTIDA por local: reabrir a
// ficha NÃO re-rola — mostra a última. O GM RE-ROLA (nova) ou TRAVA (fixa).
//
// v2 (#93): o estado guarda PRONTA ENTREGA (estoque, decrementa na compra) e
// ENCOMENDA (só referência do GM). A compra decrementa a quantidade de uma
// entrada da pronta (o débito de ouro / adição ao herói é do hero-store).
//
// Chave: `pleitost.commerce.<locationId>` → { pronta, encomenda, travada, localType }.
//
// LOJA DA MESA (2026-12): com SALA VIVA a loja deixa de ser do aparelho. O
// MESTRE publica o estoque em `state.lojas[localId]` (LojaPublicada = ShopState
// + rolagemId) e TODO cliente da mesa lê dali — o jogador não rola mais uma
// loja própria (era o "cada um vê um sorteio diferente"). Sem publicação, o
// jogador vê a loja FECHADA (agora verdade: o mestre ainda não abriu) e o
// mestre vê uma PRÉVIA (a rolagem automática da 1ª visita, só no aparelho
// dele) até ABRIR PROS JOGADORES, RE-ROLAR ou pôr no mural — esses gestos
// publicam. Fora de sessão nada
// muda: localStorage do aparelho. A decisão local × mesa mora SÓ aqui
// (useLoja/useShopState + acoesDaLoja) — os componentes não testam sessão.
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { ProntaEntry, EncomendaEntry, LocalType, RolledShop, Tier } from './commerce'
import { createStoreChannel } from './store-kit'
import { stableStringify } from './stable-stringify'
import { getLiveSession, setLiveSession, useLiveSelector, type LiveSession } from './session-repo/live-session'
import type { CompraLoja, LojaPublicada, SessionCharacter, SessionRepo } from './session-repo/contract'
import { useSessionRepo, useSessionUser } from './session-repo/provider'
import { useIsSessionMestre } from './session-mestre'
import type { PurchaseResult } from './purchase'

export interface ShopState {
  /** Estoque atual (pronta entrega) — quantidade decrementa na compra. */
  pronta: ProntaEntry[]
  /** Disponível por encomenda (referência do GM, sem quantidade). */
  encomenda: EncomendaEntry[]
  /** Rolagem travada pelo GM (re-rolar bloqueado). */
  travada: boolean
  /** Tipo de local efetivo usado na rolagem (subcategoria ou "Iluminada"). */
  localType: LocalType | null
  /** Só no aparelho do MESTRE: rolagem da mesa que este cache espelha — a
   *  ENCOMENDA não vai pro state da sessão, fica aqui (ver publicarLoja). */
  rolagemId?: string
}

const STORE_PREFIX = 'pleitost.commerce.'

const memory = new Map<string, ShopState>()
const channel = createStoreChannel()
const bump = channel.emit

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

function key(locationId: string): string {
  return STORE_PREFIX + locationId
}

export function subscribeCommerce(cb: () => void): () => void {
  return channel.subscribe(cb)
}
export function commerceVersion(): number {
  return channel.version()
}

/** Estado da loja guardado, ou null se o local ainda não foi rolado (ou se o
 *  dado persistido é do formato antigo v1 → re-rola no novo formato). */
export function getShopState(locationId: string): ShopState | null {
  if (memory.has(locationId)) return memory.get(locationId)!
  const raw = safeGet(key(locationId))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<ShopState>
    // Migração: sem `pronta` array = formato v1 (entries) → trata como não-rolado.
    if (!Array.isArray(parsed.pronta)) return null
    const state: ShopState = {
      pronta: parsed.pronta as ProntaEntry[],
      encomenda: Array.isArray(parsed.encomenda) ? (parsed.encomenda as EncomendaEntry[]) : [],
      travada: parsed.travada === true,
      localType: (parsed.localType ?? null) as LocalType | null,
      ...(typeof parsed.rolagemId === 'string' ? { rolagemId: parsed.rolagemId } : {}),
    }
    memory.set(locationId, state)
    return state
  } catch {
    return null
  }
}

function persist(locationId: string, state: ShopState): void {
  memory.set(locationId, state)
  safeSet(key(locationId), JSON.stringify(state))
  bump()
}

/** Grava uma rolagem nova (RE-ROLAR / primeira rolagem). Destrava. */
export function setShopRoll(
  locationId: string,
  rolled: { pronta: ProntaEntry[]; encomenda: EncomendaEntry[] },
  localType: LocalType,
): void {
  persist(locationId, { pronta: rolled.pronta, encomenda: rolled.encomenda, travada: false, localType })
}

/** Trava/destrava a rolagem atual (mantém as entradas). */
export function setShopTravada(locationId: string, travada: boolean): void {
  const cur = getShopState(locationId)
  if (!cur) return
  persist(locationId, { ...cur, travada })
}

/** Decrementa a quantidade de uma entrada da PRONTA (compra). Remove quando
 *  chega a 0. Idempotente contra entradas ausentes. Chave = ProntaEntry.key. */
export function decrementProntaEntry(locationId: string, entryKey: string, tier: Tier, by = 1): void {
  const cur = getShopState(locationId)
  if (!cur) return
  const pronta: ProntaEntry[] = []
  for (const e of cur.pronta) {
    if (e.key === entryKey && e.tier === tier) {
      const q = e.quantidade - by
      if (q > 0) pronta.push({ ...e, quantidade: q })
      // q <= 0 → esgotado, some da loja
    } else {
      pronta.push(e)
    }
  }
  persist(locationId, { ...cur, pronta })
}

// ─────────────────────────────── LOJA DA MESA ───────────────────────────────

/** Loja que o mestre publicou na sala viva pra este lugar (null = não abriu). */
export function lojaPublicadaDe(live: LiveSession | null, locationId: string): LojaPublicada | null {
  const l = live?.state?.lojas?.[locationId]
  return l && Array.isArray(l.pronta) && typeof l.rolagemId === 'string' ? l : null
}

/** ShopState de uma publicação (o rolagemId/carimbo ficam de fora). */
function shopDaPublicacao(pub: LojaPublicada): ShopState {
  return {
    pronta: pub.pronta,
    encomenda: Array.isArray(pub.encomenda) ? pub.encomenda : [],
    travada: pub.travada === true,
    localType: pub.localType ?? null,
  }
}

/** Compras de JOGADORES na loja deste lugar — o state de cada personagem da
 *  sala (CharacterState.comprasLoja; ver o contrato). */
export function comprasDaLoja(live: LiveSession | null, locationId: string): CompraLoja[] {
  const out: CompraLoja[] = []
  for (const c of live?.characters ?? []) {
    const lista = c.state?.comprasLoja
    if (!Array.isArray(lista)) continue
    for (const k of lista) if (k && k.localId === locationId) out.push(k)
  }
  return out
}

/** ESTOQUE EFETIVO da loja da mesa = publicado − Σ compras da MESMA rolagem
 *  (re-rolar troca o rolagemId e as compras antigas param de contar). Entrada
 *  que zera some, como no decremento local. */
export function estoqueEfetivo(pub: LojaPublicada, compras: readonly CompraLoja[]): ShopState {
  const base = shopDaPublicacao(pub)
  const abate = new Map<string, number>()
  for (const c of compras) {
    if (c.rolagemId !== pub.rolagemId || !(c.qtd > 0)) continue
    const k = `${c.key}|${c.tier}`
    abate.set(k, (abate.get(k) ?? 0) + c.qtd)
  }
  if (abate.size === 0) return base
  const pronta: ProntaEntry[] = []
  for (const e of base.pronta) {
    const q = e.quantidade - (abate.get(`${e.key}|${e.tier}`) ?? 0)
    if (q > 0) pronta.push(q === e.quantidade ? e : { ...e, quantidade: q })
  }
  return { ...base, pronta }
}

/** O que ESTE aparelho mostra da loja de um lugar — e de onde vem. */
export interface LojaVista {
  /** Estoque exibido (null = loja fechada / ainda não rolada). */
  shop: ShopState | null
  /** 'local' = fora de sessão (localStorage do aparelho); 'mesa' = sala viva. */
  fonte: 'local' | 'mesa'
  /** Mesa: o mestre publicou esta loja (todos veem o mesmo estoque). */
  publicada: boolean
  /** Mesa + mestre + não publicada: o que o mestre vê é a PRÉVIA deste
   *  aparelho — os jogadores ainda não veem nada. */
  previa: boolean
  /** Este aparelho rola a loja sozinho na 1ª visita (fora de sessão, ou a
   *  prévia do mestre). O jogador da mesa nunca rola. */
  autoRolar: boolean
}

/** Decisão PURA local × mesa (fonte única — os componentes só leem o resultado). */
export function vistaDaLoja(p: {
  emMesa: boolean
  mestre: boolean
  publicada: LojaPublicada | null
  compras?: readonly CompraLoja[]
  local: ShopState | null
}): LojaVista {
  if (!p.emMesa) return { shop: p.local, fonte: 'local', publicada: false, previa: false, autoRolar: true }
  if (p.publicada) {
    const shop = estoqueEfetivo(p.publicada, p.compras ?? [])
    // a ENCOMENDA (referência só do mestre) não viaja na mesa: o aparelho do
    // mestre a guarda junto com a rolagem que publicou
    if (p.mestre && p.local?.rolagemId === p.publicada.rolagemId) shop.encomenda = p.local.encomenda
    return { shop, fonte: 'mesa', publicada: true, previa: false, autoRolar: false }
  }
  if (p.mestre) return { shop: p.local, fonte: 'mesa', publicada: false, previa: true, autoRolar: true }
  return { shop: null, fonte: 'mesa', publicada: false, previa: false, autoRolar: false }
}

function mesmoConteudo<T>(a: T, b: T): boolean {
  return a === b || stableStringify(a) === stableStringify(b)
}

/** Hook reativo da loja de um lugar: decide local × publicada na mesa. */
export function useLoja(locationId: string): LojaVista {
  const v = useSyncExternalStore(subscribeCommerce, commerceVersion, commerceVersion)
  const emMesa = useLiveSelector((l) => !!l?.sessionId)
  const { roleMestre } = useIsSessionMestre()
  const publicada = useLiveSelector(
    useCallback((l: LiveSession | null) => lojaPublicadaDe(l, locationId), [locationId]),
    mesmoConteudo,
  )
  const compras = useLiveSelector(
    useCallback((l: LiveSession | null) => comprasDaLoja(l, locationId), [locationId]),
    mesmoConteudo,
  )
  return useMemo(
    () => vistaDaLoja({ emMesa, mestre: roleMestre, publicada, compras, local: getShopState(locationId) }),
    // `v` participa: bump do store local (rolagem/compra) relê o localStorage
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, emMesa, roleMestre, publicada, compras, locationId],
  )
}

/** Hook reativo do estado da loja de um local (o estoque EXIBIDO — da mesa
 *  quando há sala viva, senão o do aparelho). */
export function useShopState(locationId: string): ShopState | null {
  return useLoja(locationId).shop
}

function novaRolagemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `rol-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Grava a loja de UM lugar na mesa (só o mestre — RLS gm-only). O patch do
 *  state é por chave de topo: `lojas` vai INTEIRO, então relê o mapa no
 *  servidor antes (outro aparelho do mestre pode ter aberto outra loja depois
 *  que esta sala viva foi lida) e troca só esta chave. Sala viva otimista.
 *  PESO (sessions.state é reescrito a cada escrita de qualquer chave e baixado
 *  por todo cliente a cada evento — docs/armazenamento-supabase.md): só a
 *  PRONTA ENTREGA vai pra mesa (o que os jogadores veem e compram); a
 *  ENCOMENDA (~60% da loja de uma Capital, referência só do mestre) fica no
 *  cache local do aparelho do mestre, junto com o rolagemId — `encomenda` é a
 *  da rolagem nova; ausente = mantém a do cache se for a mesma rolagem. */
export async function publicarLoja(
  repo: SessionRepo,
  live: LiveSession,
  locationId: string,
  loja: LojaPublicada,
  encomenda?: EncomendaEntry[],
): Promise<void> {
  let base = live.state?.lojas ?? {}
  try {
    const sess = await repo.findSessionById(live.sessionId)
    if (sess) base = sess.state?.lojas ?? {}
  } catch {
    /* servidor fora — o update abaixo decide (e falha visível) */
  }
  const { encomenda: _naoVaiPraMesa, ...publicada } = loja
  const lojas = { ...base, [locationId]: publicada }
  await repo.updateSessionState(live.sessionId, { lojas })
  const atual = getLiveSession()?.sessionId === live.sessionId ? getLiveSession()! : live
  setLiveSession({ ...atual, state: { ...(atual.state ?? {}), lojas } })
  const cache = getShopState(locationId)
  persist(locationId, {
    pronta: publicada.pronta,
    encomenda: encomenda ?? (cache?.rolagemId === publicada.rolagemId ? cache.encomenda : []),
    travada: publicada.travada === true,
    localType: publicada.localType ?? null,
    rolagemId: publicada.rolagemId,
  })
}

/** Ações da loja de um lugar — cada uma decide AQUI se é do aparelho ou da
 *  mesa (lendo a sala viva no momento do clique). Erro de servidor rejeita a
 *  promessa: quem chama mostra (nada de falha silenciosa). */
export interface AcoesLoja {
  /** ROLAR/RE-ROLAR (gesto EXPLÍCITO do mestre): na mesa publica a rolagem
   *  nova (rolagemId novo) — inclusive em cima da prévia; fora de sessão grava
   *  no aparelho. A prévia é só a rolagem AUTOMÁTICA da 1ª visita. */
  rolar(rolled: RolledShop, localType: LocalType): Promise<void>
  /** Mestre na mesa: abre pros jogadores a PRÉVIA deste aparelho. */
  abrirNaMesa(): Promise<void>
  /** Mestre na mesa: garante a loja publicada (abre a prévia se ainda não
   *  abriu; já aberta = nada — nunca re-rola). Usado pelo 📌 MURAL. */
  garantirNaMesa(): Promise<void>
  /** TRAVAR/DESTRAVAR a rolagem atual (re-rolar bloqueado). */
  travar(travada: boolean): Promise<void>
  /** Compra UMA unidade de `entry` pro herói `heroiId`. `ouroDoHeroi`
   *  confere o saldo ANTES de tocar no estoque compartilhado (a RPC não tem
   *  devolução); `efetuar` debita o ouro e põe o item no herói NO APARELHO
   *  (purchase.ts) — só roda depois que o estoque aceitou a unidade. Jogador na
   *  mesa: RPC atômica `session_loja_comprar` (esgotou/re-rolada → erro, nada
   *  debitado). Fora de sessão / prévia: decrementa o estoque local. */
  comprar(
    entry: ProntaEntry,
    heroiId: string,
    efetuar: () => PurchaseResult,
    ouroDoHeroi: () => number,
  ): Promise<PurchaseResult>
}

/** Personagem da sala onde a compra do jogador fica registrada: o herói que
 *  está comprando, se ele está na mesa; senão o herói do jogador na mesa. */
function personagemDoComprador(live: LiveSession, userId: string, heroiId: string): SessionCharacter | null {
  const meus = live.characters.filter((c) => c.memberId === userId)
  return meus.find((c) => c.characterPath === heroiId) ?? meus.find((c) => c.kind === 'heroi') ?? null
}

/** Grava a lista de compras de UM personagem (chave de topo própria do state;
 *  a RLS do personagem deixa o dono escrever) + sala viva otimista. */
async function gravarCompras(repo: SessionRepo, live: LiveSession, charId: string, lista: CompraLoja[]): Promise<void> {
  await repo.updateCharacterState(charId, { comprasLoja: lista })
  const atual = getLiveSession()?.sessionId === live.sessionId ? getLiveSession()! : live
  setLiveSession({
    ...atual,
    characters: atual.characters.map((c) => (c.id === charId ? { ...c, state: { ...c.state, comprasLoja: lista } } : c)),
  })
}

/** Sala viva otimista após a RPC: a entrada passa a ter `restante` unidades
 *  (valor ABSOLUTO do servidor — idempotente com o realtime; 0 = some). */
function aplicarRestanteNaSala(live: LiveSession, locationId: string, entry: ProntaEntry, restante: number): void {
  const atual = getLiveSession()?.sessionId === live.sessionId ? getLiveSession()! : live
  const pub = lojaPublicadaDe(atual, locationId)
  if (!pub) return
  const pronta: ProntaEntry[] = []
  for (const e of pub.pronta) {
    if (e.key === entry.key && e.tier === entry.tier) {
      if (restante > 0) pronta.push({ ...e, quantidade: restante })
    } else pronta.push(e)
  }
  const lojas = { ...(atual.state?.lojas ?? {}), [locationId]: { ...pub, pronta } }
  setLiveSession({ ...atual, state: { ...(atual.state ?? {}), lojas } })
}

/** Publicação com UMA unidade a menos da entrada (mestre comprando). */
function publicacaoMenosUm(pub: LojaPublicada, entry: ProntaEntry): LojaPublicada {
  const pronta: ProntaEntry[] = []
  for (const e of pub.pronta) {
    if (e.key === entry.key && e.tier === entry.tier) {
      if (e.quantidade - 1 > 0) pronta.push({ ...e, quantidade: e.quantidade - 1 })
    } else pronta.push(e)
  }
  return { ...pub, pronta }
}

/** CAMINHO ANTIGO (servidor sem session_loja_comprar): registra a compra no state
 *  do PRÓPRIO personagem (escrita que a RLS aceita; recusa vira exceção) — todo
 *  cliente abate estoque = publicado − Σ compras da mesma rolagemId. Sem trava
 *  (dois jogadores podem levar a última unidade). */
async function comprarPorRegistro(
  repo: SessionRepo,
  live: LiveSession,
  userId: string | null,
  locationId: string,
  pub: LojaPublicada,
  entry: ProntaEntry,
  heroiId: string,
  efetuar: () => PurchaseResult,
): Promise<PurchaseResult> {
  const char = userId ? personagemDoComprador(live, userId, heroiId) : null
  if (!char) throw new Error('pra comprar na loja da mesa, entre na sessão com um herói (a compra fica registrada nele)')
  // poda: compras de rolagens que não estão mais publicadas não contam mais
  const vigentes = (Array.isArray(char.state?.comprasLoja) ? char.state.comprasLoja : []).filter(
    (c) => lojaPublicadaDe(live, c.localId)?.rolagemId === c.rolagemId,
  )
  const compra: CompraLoja = {
    id: novaRolagemId(),
    localId: locationId,
    rolagemId: pub.rolagemId,
    key: entry.key,
    tier: entry.tier,
    qtd: 1,
    em: new Date().toISOString(),
  }
  await gravarCompras(repo, live, char.id, [...vigentes, compra])
  const r = efetuar()
  if (!r.ok) {
    // saldo não deu: a unidade volta pra loja (melhor esforço — o erro
    // de servidor aqui não esconde o "saldo insuficiente")
    await gravarCompras(repo, getLiveSession() ?? live, char.id, vigentes).catch((err) =>
      console.warn('[loja] compra não desfeita no estoque da mesa:', err),
    )
  }
  return r
}

export function acoesDaLoja(
  ctx: { repo: SessionRepo | null; mestre: boolean; userId?: string | null },
  locationId: string,
): AcoesLoja {
  /** Sala viva em que este aparelho é o mestre (null = fora de sessão). */
  const mesa = (): { repo: SessionRepo; live: LiveSession } | null => {
    const live = getLiveSession()
    if (!live?.sessionId) return null
    if (!ctx.mestre) throw new Error('só o mestre mexe na loja da mesa')
    if (!ctx.repo) throw new Error('sem servidor da sessão')
    return { repo: ctx.repo, live }
  }
  /** Publica a PRÉVIA deste aparelho (rolagem nova na mesa). */
  const abrirNaMesa = async (): Promise<void> => {
    const m = mesa()
    if (!m) throw new Error('a loja só abre pros jogadores com a sessão conectada')
    const previa = getShopState(locationId)
    if (!previa) throw new Error('role a loja antes de abrir')
    await publicarLoja(
      m.repo,
      m.live,
      locationId,
      {
        pronta: previa.pronta,
        travada: previa.travada,
        localType: previa.localType,
        rolagemId: novaRolagemId(),
        em: new Date().toISOString(),
      },
      previa.encomenda,
    )
  }
  return {
    async comprar(entry, heroiId, efetuar, ouroDoHeroi) {
      const live = getLiveSession()
      const pub = live?.sessionId ? lojaPublicadaDe(live, locationId) : null
      // fora de sessão, ou a PRÉVIA do mestre: estoque do aparelho
      if (!live?.sessionId || (!pub && ctx.mestre)) {
        const r = efetuar()
        if (r.ok) decrementProntaEntry(locationId, entry.key, entry.tier)
        return r
      }
      if (!pub) throw new Error('o mestre ainda não abriu a loja deste lugar')
      if (!ctx.repo) throw new Error('sem servidor da sessão')
      const repo = ctx.repo
      const disponivel = estoqueEfetivo(pub, comprasDaLoja(live, locationId)).pronta.some(
        (e) => e.key === entry.key && e.tier === entry.tier,
      )
      if (!disponivel) throw new Error('esgotou — outra compra levou o último')
      if (ctx.mestre) {
        // mestre: abate direto na publicação (mesma rolagem — as compras dos
        // jogadores seguem contando); saldo curto → devolve a unidade
        await publicarLoja(repo, live, locationId, publicacaoMenosUm(pub, entry))
        const r = efetuar()
        if (!r.ok) await publicarLoja(repo, getLiveSession() ?? live, locationId, pub)
        return r
      }
      // jogador: se o saldo não der, nem toca no estoque (a RPC não tem devolução)
      const ouro = ouroDoHeroi()
      if (ouro < entry.preco) return { ok: false, reason: 'ouro-insuficiente', ouroRestante: ouro }
      const res = await repo.lojaComprar(live.sessionId, locationId, pub.rolagemId, entry.key, entry.tier)
      if (res.status === 'esgotou') throw new Error('esgotou — outra compra levou o último, ou o mestre re-rolou a loja')
      if (res.status === 'ok') {
        aplicarRestanteNaSala(live, locationId, entry, res.restante)
        return efetuar()
      }
      // servidor SEM a RPC (PGRST202): caminho antigo, registro em comprasLoja
      return comprarPorRegistro(repo, live, ctx.userId ?? null, locationId, pub, entry, heroiId, efetuar)
    },
    async rolar(rolled, localType) {
      const m = mesa()
      if (m) {
        await publicarLoja(
          m.repo,
          m.live,
          locationId,
          { pronta: rolled.pronta, travada: false, localType, rolagemId: novaRolagemId(), em: new Date().toISOString() },
          rolled.encomenda,
        )
        return
      }
      setShopRoll(locationId, rolled, localType)
    },
    abrirNaMesa,
    async garantirNaMesa() {
      const m = mesa()
      if (!m) throw new Error('a loja só abre pros jogadores com a sessão conectada')
      if (lojaPublicadaDe(m.live, locationId)) return
      await abrirNaMesa()
    },
    async travar(travada) {
      const m = mesa()
      const pub = m && lojaPublicadaDe(m.live, locationId)
      if (m && pub) {
        await publicarLoja(m.repo, m.live, locationId, { ...pub, travada })
        return
      }
      setShopTravada(locationId, travada)
    },
  }
}

/** Ações da loja ligadas ao servidor/papel deste aparelho. */
export function useAcoesLoja(locationId: string): AcoesLoja {
  const repo = useSessionRepo()
  const user = useSessionUser()
  const userId = user?.id ?? null
  const { roleMestre } = useIsSessionMestre()
  return useMemo(
    () => acoesDaLoja({ repo, mestre: roleMestre, userId }, locationId),
    [repo, roleMestre, userId, locationId],
  )
}

/** SÓ testes: zera a memória (não o localStorage) — simula reload. */
export function __resetCommerceStoreForTests(): void {
  memory.clear()
  channel.resetForTests()
}
