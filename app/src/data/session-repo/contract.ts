// CONTRATO SessionRepo — CÓPIA FIEL do pleitost-sync (fonte de verdade:
// .obsidian/plugins/pleitost-sync/src/core/{session,snapshot,diff,encounter}.ts,
// leitura apenas — o plugin nunca é tocado). O app PWA é o SEGUNDO CLIENTE do
// MESMO backend Supabase (docs/arquitetura-servidor-sessao.md): manter estes
// tipos idênticos garante mesa MISTA (Obsidian + app) e schema compartilhado.
// Diferenças conscientes: tipos de snapshot/diff/encounter INLINADOS (o app
// não importa módulos do plugin) e `EncounterDifficultyResult` reduzido ao
// shape persistido (jsonb livre).
import type { GroupState } from '../group-store' // extensão do app (#5, não vem do sync)
import type { WorldId } from '../world'
import type { EncomendaEntry, LocalType, ProntaEntry, Tier } from '../commerce' // extensão do app (lojas da mesa)

/* ── snapshot.ts ─────────────────────────────────────────────────────── */

export type CharacterFamily = 'Heroi' | 'CompanheiroAnimal' | 'Monstro'

export interface CharacterStats {
  defesa: number
  vigor: number
  evasao: number
  impeto: number
  movimento: number
  percepcao: number
  intuicao: number
}

export interface CharacterSummary {
  /** Retrato PEQUENO (data URL ≤384px, images.ts) — publicado pra mesa ver o
   *  personagem dos outros; ausente = fallback vault/iniciais. */
  retrato?: string
  nome: string
  family: CharacterFamily
  classe?: string
  sintonia?: string
  raca?: string
  nivel: number
  /** Tier do MONSTRO (FM `Tier`; 0 vale) — herói/companheiro usam `nivel`. */
  tier?: number
  atributos: { FOR: number; AGI: number; INT: number; PRE: number }
  vitalidadeMax: number
  moralMax?: number
  imagem?: string
  /** Wikilink raw do tutor (ex: "[[Mera]]"). Só CompanheiroAnimal. */
  tutorRef?: string
  stats: CharacterStats
}

export interface CharacterState {
  recursosRestantes: {
    vitalidade: number
    moral: number
    em: number
    moralTemp: number
    /** Dano acumulado do ESCUDO (Interativa.Recursos_Restantes.Escudo_Dano) —
     *  volátil como a vida; o Escudo do Mestre danifica/repara o de NPC por
     *  aqui (2026-10-02). Ausente = 0 / o `Dano` salvo no FM. */
    escudoDano?: number
    /** Nonce do cliente que ESCREVEU (report 5464acaf): o dono do herói só
     *  faz backflow de rev que não é dele — echo/stale nunca revertem. */
    rev?: string
  }
  condicoesAtivas: Record<string, unknown>
  efeitosAtivos: Record<string, unknown>
  invocacoesAtivas: Record<string, unknown>
  slotsUsados?: Record<string, number>
  /** Interativa.Usos_Recursos (cargas de imbuição/propriedade por arma) — o
   *  Escudo do Mestre gasta/repõe as de NPC por aqui (2026-10-02). */
  usosRecursos?: Record<string, number>
  /** Extensão do APP: demais contadores de Interativa.Recursos_Restantes (os que
   *  não têm campo próprio acima) — recursos de combate declarados por
   *  `recurso_combate::` (Dados_Comando…) e EM_Secundaria. Sem isto o mestre
   *  recomputava a ficha com o padrão. O pleitost-sync ignora. */
  recursosCombate?: Record<string, number>
  /** Extensão do APP (loja da mesa, 2026-12): compras que o JOGADOR dono deste
   *  personagem fez nas lojas publicadas pelo mestre (SessionState.lojas). O
   *  jogador não pode escrever o state da sessão (RLS gm-only) — o state do
   *  PRÓPRIO personagem ele pode (session_character_patch_state, chave de topo
   *  própria, não colide com vida/condições). Todo cliente abate: estoque =
   *  publicado − Σ compras da MESMA rolagemId. O pleitost-sync ignora.
   *  LEGADO: hoje a compra decrementa a publicação (SessionRepo.lojaComprar) e
   *  este registro só é ESCRITO em servidor sem a RPC; segue sendo LIDO pra
   *  compras antigas de rolagens ainda vigentes. */
  comprasLoja?: CompraLoja[]
  /** Extensão do APP: CARTAS DE OBJETIVO que o mestre entregou a este
   *  personagem (objetivo-actions). O pleitost-sync ignora. */
  objetivos?: EntregaObjetivo[]
}

/** Entrega de uma carta de objetivo. O texto (`publico`/`privado`) só existe
 *  até o dono receber; depois fica o recibo. */
export interface EntregaObjetivo {
  id: string
  nome: string
  icone: string
  /** ISO da entrega. */
  em: string
  publico?: string
  privado?: string
  recebida?: boolean
  /** O mestre recolheu: o aparelho do dono tira da ficha e apaga a entrega. */
  retirar?: boolean
}

/** Uma compra de jogador numa loja da mesa (ver CharacterState.comprasLoja). */
export interface CompraLoja {
  id: string
  /** Lugar (id do doc de Localização) dono da loja. */
  localId: string
  /** Rolagem em que comprou — re-rolar troca o id e a compra deixa de abater. */
  rolagemId: string
  /** Entrada da pronta entrega: ProntaEntry.key + tier. */
  key: string
  tier: Tier
  qtd: number
  /** ISO. */
  em: string
}

/** Resultado de SessionRepo.lojaComprar. */
export type LojaComprarResultado = { status: 'ok'; restante: number } | { status: 'esgotou' } | { status: 'sem-rpc' }

export type CharacterFmBlob = Record<string, unknown>

/* ── diff.ts ─────────────────────────────────────────────────────────── */

export type CharacterStateDelta = Partial<CharacterState>
export type CharacterSummaryDelta = Partial<CharacterSummary>

/* ── encounter.ts ────────────────────────────────────────────────────── */

export type EncounterStatus = 'prepared' | 'active' | 'archived'

export interface EncounterRosterEntry {
  sourcePath: string | null
  label: string
  qty: number
  /** #389: entrada GENÉRICA persiste o que o GM escolheu no Criador — o doc
   *  sintético deriva os stats disso (tier + classe de bestiário +
   *  modificador). Ausentes em entradas de ficha real e em rosters legados
   *  (fallback Tier 0 / Soldado, comportamento antigo). Campos aditivos no
   *  jsonb — o pleitost-sync ignora chaves extras. */
  tier?: number
  modificador?: string | null
  classe?: string | null
  /** #395: raça de bestiário do genérico (Goblin/Orc/…) — concede habilidades
   *  raciais + Sintonia/Tamanho/Movimento. Ausente → Incomum (default). */
  raca?: string | null
  /** FORMATO DE AVENTURA (2026-09-07): velocidade de iniciativa por INSTÂNCIA
   *  escrita na nota (sufixo do roster). 1 valor = todas as instâncias;
   *  N valores = uma por instância (qty). Vira turnState.speeds ao iniciar;
   *  aditivo no jsonb (o pleitost-sync ignora). */
  speeds?: ('super' | 'rapido' | 'lento' | 'superLento')[]
}

export interface EncounterRoster {
  entries: EncounterRosterEntry[]
}

export interface EncounterTurnState {
  order: string[]
  currentIndex: number
  round: number
  started: boolean
  /** #324: combatentes ESCONDIDOS pelo GM — os jogadores não os veem na
   *  iniciativa; o GM vê com marcador 🙈. Persiste no MESMO jsonb turn_state
   *  (sem coluna nova). Ausente/[] = ninguém escondido. */
  hidden?: string[]
  /** Combatentes MARCADOS MORTOS pelo GM — pulam a vez no PRÓXIMO/ANTERIOR e
   *  aparecem acinzentados com 💀. Marca EXPLÍCITA (paridade
   *  CombatantState.morto do tracker do plugin): EV ≤ 0 só sugere, porque herói
   *  e companheiro vão negativo (Morte.md). Só o GM escreve; mesmo jsonb.
   *  Ausente/[] = ninguém morto. Ids fora de `order` são ignorados. */
  mortos?: string[]
  /** #324: VELOCIDADE (super/rapido/lento/superLento) por combatente, atribuída
   *  pelo GM. Junto com o LADO (derivado da família) forma os blocos de iniciativa;
   *  superLento é só de herói. Persiste no mesmo jsonb turn_state. */
  speeds?: Record<string, 'super' | 'rapido' | 'lento' | 'superLento'>
}

/** Difficulty persistida (jsonb) — no plugin estende EncounterDifficultyResult
 *  do autosheet; aqui o shape é aberto + o snapshot de heróis. */
export interface SyncEncounterDifficulty extends Record<string, unknown> {
  heroSnapshot?: ReadonlyArray<{ nome: string; nivel: number }>
}

export interface Encounter {
  id: string
  sessionId: string
  sourceNotePath: string
  name: string
  status: EncounterStatus
  roster: EncounterRoster
  difficulty: SyncEncounterDifficulty | null
  revealedCharacterIds: string[]
  turnState: EncounterTurnState | null
  createdAt: string
  startedAt: string | null
  archivedAt: string | null
}

/* ── session.ts ──────────────────────────────────────────────────────── */

export type SessionRole = 'gm' | 'player'

/** #333/#336: item do INVENTÁRIO COMPARTILHADO da mesa. Guardado num MAPA
 *  (id-único → item) dentro do state da sessão, não num array: cada adição usa
 *  uma chave nova, então futuras adições concorrentes ficam fáceis de mesclar (o
 *  merge do state hoje é por chave de topo → o mapa inteiro é last-write-wins;
 *  adições ~simultâneas são raras num loot de grupo).
 *
 *  #336: união DISCRIMINADA por `kind` — o item é CONFIGURADO no grupo (arma +
 *  propriedade + qualidade / equipamento / implemento / ouro) e carrega o
 *  necessário pra (a) exibir, (b) mostrar o valor, (c) reconstruir a entrada de
 *  FM ao puxar pra ficha. Itens LEGADOS (sem `kind`) são tratados como `tesouro`
 *  (normalizeGroupItem). */
interface GroupInvCommon {
  /** userId de quem colocou no inventário do grupo. */
  addedBy: string
  /** ISO timestamp da adição (ordenação estável). */
  addedAt: string
  /** valor total em PO computado na adição (exibição/soma sem re-resolver docs). */
  valorPO?: number
  /** #340: o GM ENDEREÇOU o item a um personagem (id do SessionCharacter). O
   *  cliente dono desse personagem recebe na ficha (pull automático) e o item sai
   *  do pool. Ausente = livre (qualquer um puxa). */
  paraChar?: string
}

/** ARMA: arma-base + propriedade (imbuição ou obra-prima) + qualidade. */
export interface GroupInvArma extends GroupInvCommon {
  kind: 'arma'
  /** basename da arma (Nome + exibição). */
  nome: string
  /** grupo da arma (deriva o Atributo no pull). */
  grupo?: string
  /** `propriedades` do doc da arma (deriva o Atributo). */
  propriedades?: unknown
  /** basename da imbuição escolhida OU 'Arma Obra-prima' (auto com tier). '' = nenhuma. */
  propriedadeBase?: string
  /** '' | A | E | M. */
  tier?: string
}

/** ARMADURA/ESCUDO: peça de slot único, com qualidade (obra-prima). */
export interface GroupInvGear extends GroupInvCommon {
  kind: 'armadura' | 'escudo'
  /** base (Armadura Leve / Broquel / …). */
  nome: string
  tier?: string
  /** dureza base (materializada no equip do escudo). */
  dureza?: number
}

/** TESOURO/EQUIPAMENTO/IMPLEMENTO: item de bag, alias com tier. */
export interface GroupInvTesouro extends GroupInvCommon {
  kind?: 'tesouro'
  /** id do doc no catálogo (resolve carta/imagem/preço). */
  docId: string
  /** nome exibível. */
  nome: string
  /** tier do tesouro (A/E/M). */
  tier?: string
  /** IMPLEMENTO fundamental com FOCO trabalhado nele (basename do foco):
   *  vale o preço do foco (que inclui o implemento) e vira linha de
   *  Inventario.Implementos ao puxar. */
  focoBase?: string
}

/** OURO: só a quantidade. */
export interface GroupInvOuro extends GroupInvCommon {
  kind: 'ouro'
  qtd: number
}

export type GroupInventoryItem = GroupInvArma | GroupInvGear | GroupInvTesouro | GroupInvOuro

/** MURAL da sessão (2026-10-04): uma imagem que o MESTRE mandou pros
 *  jogadores verem. Imagem PÚBLICA da vault guarda só o `target` (cada aparelho
 *  resolve no próprio manifesto); imagem CIFRADA de aventura (jogador não tem a
 *  chave) sobe pro bucket `mural` do Storage e guarda a `url` pública (o
 *  `target` fica junto só pra deduplicar). */
export interface MuralItem {
  id: string
  /** Discriminante (2026-12): ausente = IMAGEM (todos os itens antigos);
   *  'loja' = a LOJA de um lugar que o mestre mostrou aos jogadores (`docId`)
   *  — o estoque é o publicado em SessionState.lojas. */
  tipo?: 'loja'
  /** tipo 'loja': id do doc de Localização dono da loja. */
  docId?: string
  target?: string
  url?: string
  legenda?: string
  /** ISO de quando entrou no mural. */
  em: string
}

/** Dedupe do mural. IMAGEM — MESMA regra da RPC session_mural_add
 *  (supabase/session-state-atomic.sql): mesmo `target`, ou mesma `url` quando
 *  o item não tem alvo. LOJA — mesmo `docId`; a RPC NÃO deduplica esse tipo
 *  (sem target/url ela sempre acrescenta), então quem põe (mural-actions)
 *  checa antes no cliente. Um tipo nunca casa com o outro. */
export function muralJaTem(
  mural: readonly MuralItem[] | null | undefined,
  item: { tipo?: MuralItem['tipo']; docId?: string; target?: string; url?: string },
): boolean {
  return (mural ?? []).some((m) =>
    item.tipo === 'loja'
      ? m.tipo === 'loja' && !!item.docId && m.docId === item.docId
      : m.tipo !== 'loja' && (item.target ? m.target === item.target : !!item.url && m.url === item.url),
  )
}

/** DIÁRIO da mesa (2026-12): uma entrada por SESSÃO DE JOGO. O número (#N) NÃO
 *  é gravado — deriva de `data`/`criadoEm` (session-repo/diario.ts). Qualquer
 *  membro e o mestre escrevem (RPC session_diario_upsert, por entrada). */
export interface DiarioEntrada {
  id: string
  /** YYYY-MM-DD — dia de jogo (data LOCAL de quem criou, editável). */
  data: string
  /** texto curto (≤ DIARIO_TITULO_MAX); pode ficar vazio (a UI mostra placeholder). */
  titulo: string
  /** texto longo (≤ DIARIO_DESCRICAO_MAX). */
  descricao: string
  /** ISO de quando a entrada nasceu (desempate da numeração). */
  criadoEm: string
  /** ISO da última gravação (carimbada pelo servidor). */
  atualizadoEm?: string
}
export const DIARIO_TITULO_MAX = 80
export const DIARIO_DESCRICAO_MAX = 8000

/** A RPC session_diario_upsert/remove ainda não existe no projeto e quem tenta
 *  não é o mestre (a RLS do state é gm-only) — não há como gravar. */
export class DiarioIndisponivelError extends Error {
  constructor() {
    super('o diário ainda não está habilitado no servidor (aplique supabase/session-diario.sql)')
    this.name = 'DiarioIndisponivelError'
  }
}

/** O bucket `mural` ainda não existe no projeto Supabase
 *  (supabase/storage-mural.sql não aplicado) — só imagem cifrada precisa dele. */
export class MuralBucketAusenteError extends Error {
  constructor() {
    super('bucket do mural não configurado — aplique supabase/storage-mural.sql')
    this.name = 'MuralBucketAusenteError'
  }
}

export interface SessionState {
  turn?: { order: string[]; current: string }
  /** #573: MUNDO da mesa (fantasia | cyberpunk). O servidor não tinha isso e
   *  o espelho de outro aparelho caía como fantasia — uma mesa da POA 1987
   *  aparecia na lista da fantasia. Criar carimba; o GM etiqueta mesa legada
   *  com o mundo do registro local dele (updateSessionState, RLS gm-only). */
  mundo?: WorldId
  /** Extensão do APP (#235): imagem da ficha do grupo da mesa (data-url
   *  comprimida) — qualquer integrante pode trocar; merge por chave. */
  grupoImagem?: string
  /** #333: inventário COMPARTILHADO da mesa (mapa id-único → item). GM e
   *  jogadores colocam itens; o jogador PUXA um item pra ficha dele (sai do
   *  grupo = transferência). */
  inventarioGrupo?: Record<string, GroupInventoryItem>
  /** #5: exploração COMPARTILHADA da mesa (trilha/caminho percorrido) — antes
   *  vivia só no localStorage por-dispositivo, então não sincronizava entre
   *  membros/aparelhos. Replace por chave (last-write-wins), como o inventário. */
  exploracao?: GroupState
  /** #419: mapa do mundo — regiões/pins/habilitação por grupo marcados pelo
   *  GM (mapa-atlas-store). O MESTRE empurra o blob; jogadores só leem
   *  (sanitize no consumo). Replace por chave, como a exploração. */
  mapaAtlas?: unknown
  /** AVENTURA EM CURSO na mesa (formato de aventura, 2026-09-05): qual nota
   *  está rodando e a cena atual. Só o MESTRE escreve (updateSessionState,
   *  RLS gm-only); jogadores leem título + cena atual. Replace por chave, como
   *  a exploração. Ausente = nenhuma aventura iniciada. */
  aventura?: {
    /** id do doc (vault ou local). */
    docId: string
    titulo: string
    /** slug da cena atual (parse-aventura/slug) — null = ainda na Abertura. */
    cenaAtual: string | null
    concluidas: string[]
    iniciadaEm: string
  }
  /** #430: LUGARES/ÁREAS do hexmap mapa:mundo autorados pelo GM (hexmap-store).
   *  Antes viviam só no user_state por-conta → jogadores não viam. O MESTRE
   *  empurra as células editadas; jogadores adotam no store local. Replace por
   *  chave. Forma: { cells: HexMapCell[] }. */
  hexMapMundo?: unknown
  /** CARTAS DE OBJETIVO habilitadas pros jogadores (aba OBJETIVOS das
   *  Anotações). Só o mestre escreve. */
  cartasObjetivo?: boolean
  /** MURAL da sessão: imagens que o MESTRE mostra pros jogadores (um mural por
   *  sessão). Só o mestre escreve (updateSessionState, RLS gm-only); a ação
   *  relê o state antes de gravar (mural-actions). */
  mural?: MuralItem[]
  /** DIÁRIO da mesa: entradas por sessão de jogo; membros E mestre escrevem
   *  (RPC por entrada — nunca regravar a lista inteira). */
  diario?: DiarioEntrada[]
  /** LOJAS DA MESA (2026-12): o estoque que o MESTRE abriu pra cada lugar
   *  (id do doc de Localização → loja). Antes cada aparelho rolava a sua (só
   *  no localStorage) e o jogador via um sorteio diferente do do mestre. Só o
   *  mestre escreve (updateSessionState, RLS gm-only) e o patch é por chave de
   *  topo → a ação relê o mapa no servidor e grava o mapa INTEIRO
   *  (commerce-store.publicarLoja). Compra de jogador decrementa `pronta` pela RPC
   *  SessionRepo.lojaComprar (legado: CharacterState.comprasLoja). */
  lojas?: Record<string, LojaPublicada>
}

/** Loja que o mestre publicou na mesa — o ShopState (commerce-store) mais a
 *  identidade da ROLAGEM: re-rolar troca o `rolagemId` e as compras dos
 *  jogadores feitas na rolagem anterior deixam de abater o estoque. */
export interface LojaPublicada {
  pronta: ProntaEntry[]
  /** NÃO vai pra mesa (só o mestre vê; fica no aparelho dele — peso do
   *  sessions.state). Opcional pra ler qualquer forma. */
  encomenda?: EncomendaEntry[]
  travada: boolean
  localType: LocalType | null
  rolagemId: string
  /** ISO de quando esta rolagem foi publicada. */
  em: string
}

export interface Session {
  id: string
  code: string
  gmUserId: string
  name: string
  state: SessionState
  createdAt: string
  endedAt: string | null
}

/** A conta dona da sessão (`gmUserId`) é sempre GM; qualquer outra é player.
 *  Nunca derivar de role persistido (pode estar stale). */
export function deriveSessionRole(session: Session, userId: string): SessionRole {
  return session.gmUserId === userId ? 'gm' : 'player'
}

export interface SessionMember {
  sessionId: string
  userId: string
  role: SessionRole
  displayName: string
  joinedAt: string
}

export class SessionCodeCollisionError extends Error {
  constructor(public code: string) {
    super(`Session code collision: ${code}`)
    this.name = 'SessionCodeCollisionError'
  }
}
export class SessionNotFoundError extends Error {
  constructor(public code: string) {
    super(`Session not found: ${code}`)
    this.name = 'SessionNotFoundError'
  }
}
export class SessionEndedError extends Error {
  constructor(public code: string) {
    super(`Session already ended: ${code}`)
    this.name = 'SessionEndedError'
  }
}
export class InvalidDisplayNameError extends Error {
  constructor() {
    super('displayName is required (não pode ficar vazio)')
    this.name = 'InvalidDisplayNameError'
  }
}
export class InvalidSessionCodeError extends Error {
  constructor(public input: string) {
    super(`Invalid session code: "${input}"`)
    this.name = 'InvalidSessionCodeError'
  }
}
export class SessionEncounterAlreadyActiveError extends Error {
  constructor(public sessionId: string) {
    super(`Session already has an active encounter: ${sessionId}`)
    this.name = 'SessionEncounterAlreadyActiveError'
  }
}
export class SessionEncounterNotFoundError extends Error {
  constructor(public encounterId: string) {
    super(`Encounter not found: ${encounterId}`)
    this.name = 'SessionEncounterNotFoundError'
  }
}

export type CharacterKind = 'heroi' | 'companheiro' | 'npc'
export type CharacterVisibility = 'visible' | 'hidden'

export interface SessionCharacter {
  id: string
  sessionId: string
  memberId: string
  kind: CharacterKind
  tutorCharacterId: string | null
  characterPath: string
  visibility: CharacterVisibility
  summary: CharacterSummary
  state: CharacterState
  /** FM completo (menos sync-managed/local-only) — `{}` quando nunca publicou. */
  fmBlob: Record<string, unknown>
  updatedAt: string
  /** Combate ativo em que está; null = na Mesa. */
  encounterId?: string | null
  /** Combate que CRIOU este personagem (NPC de combate); arquiva junto. */
  createdByEncounterId?: string | null
}

export interface SessionEvent {
  id: string
  sessionId: string
  type: string
  sourceMemberId: string
  targetCharacterId: string | null
  payload: Record<string, unknown>
  createdAt: string
}

/** Interface implementada pelo transporte. Quem consome NUNCA conhece
 *  Supabase — testes usam o InMemorySessionRepo. */
export interface SessionRepo {
  createSession(input: { name: string; gmUserId: string; code: string; state?: Partial<SessionState> }): Promise<Session>
  /** Busca por código. No Supabase só acha mesa de que o usuário JÁ é mestre
   *  ou membro (TSK-106: a lista de sessões não é mais pública) — para ENTRAR
   *  numa mesa nova use joinSessionByCode. */
  findSessionByCode(code: string): Promise<Session | null>
  /** ENTRAR POR CÓDIGO (TSK-106): acha a mesa ATIVA do código e grava o
   *  membro (papel 'gm' se for o mestre, senão 'player'); idempotente. null =
   *  código inexistente ou mesa encerrada. No Supabase é a RPC
   *  `session_join_by_code` (SECURITY DEFINER): o servidor usa o usuário do
   *  token, `who.userId` só vale para o fake e para o caminho antigo. */
  joinSessionByCode(code: string, who: { userId: string; displayName: string }): Promise<Session | null>
  /** Extensão do APP (#226, além do contrato do pleitost-sync): sessões
   *  ATIVAS em que o usuário é membro — alimenta a lista multi-dispositivo. */
  findSessionsByUser(userId: string): Promise<Session[]>
  /** Extensão do APP (#235): patch do state da sessão (merge por chave de
   *  topo, last-write-wins — mesmo modelo do state de personagem). Só o MESTRE
   *  (RLS gm-only) — combate/iniciativa/imagem. ATÔMICO (2026-10-04): só as
   *  chaves do patch mudam no servidor, escritas concorrentes em outras chaves
   *  sobrevivem. Chave com `undefined` = limpar (no servidor vira null — leitor
   *  trata null como ausente). Sem permissão → rejeita. */
  updateSessionState(sessionId: string, patch: Partial<SessionState>): Promise<void>
  /** Edita SÓ a trilha (`exploracao`) via RPC `session_set_exploracao` — QUALQUER
   *  membro da sessão pode (a trilha é do grupo, todos editam/veem); o resto do
   *  state continua do mestre. Report: jogador não conseguia marcar caminho
   *  (updateSessionState caía na RLS gm-only e falhava em silêncio). */
  setExploracao(sessionId: string, exploracao: GroupState): Promise<void>
  /** INVENTÁRIO DO GRUPO: põe/substitui (`item` não-nulo) ou tira (`item`
   *  null) UM item de `state.inventarioGrupo`, ATOMICAMENTE e por chave (RPC
   *  `session_inventario_set`, SECURITY DEFINER, membro ou mestre). Antes o app
   *  gravava o mapa INTEIRO via updateSessionState (RLS gm-only) → a escrita do
   *  JOGADOR se perdia e o item puxado podia ser puxado de novo. Sem permissão
   *  → rejeita. */
  inventarioSet(sessionId: string, chave: string, item: GroupInventoryItem | null): Promise<void>
  /** INVENTÁRIO DO GRUPO: tira as `chaves` do pool ATOMICAMENTE (RPC
   *  `session_inventario_tirar`, linha travada) e devolve as que DE FATO
   *  estavam lá. Quem puxa pra ficha só grava o que voltou — dois aparelhos
   *  puxando a mesma chave: só um recebe. Sem permissão → rejeita. */
  inventarioTirar(sessionId: string, chaves: string[]): Promise<string[]>
  /** LOJA DA MESA: compra ATÔMICA de UMA unidade (RPC `session_loja_comprar`,
   *  supabase/session-loja-comprar.sql; linha da sessão travada, membro ou
   *  mestre). Confere a `rolagemId` e decrementa `state.lojas[localId].pronta`
   *  (a entrada some ao zerar). 'ok' devolve o que restou (>= 0); 'esgotou' =
   *  não havia (acabou / loja re-rolada); 'sem-rpc' = servidor sem a função
   *  (PGRST202) — quem chama cai no registro antigo (CharacterState.comprasLoja).
   *  Sem permissão → rejeita. */
  lojaComprar(sessionId: string, localId: string, rolagemId: string, key: string, tier: Tier): Promise<LojaComprarResultado>
  findSessionById(id: string): Promise<Session | null>
  /** MURAL: sobe a imagem (JPEG já comprimido) pro bucket `mural` em
   *  `<sessionId>/<uuid>.jpg` e devolve a URL pública. Bucket ausente →
   *  MuralBucketAusenteError. */
  uploadMuralImagem(sessionId: string, imagem: Blob): Promise<string>
  /** MURAL: apaga o objeto de uma URL devolvida pelo uploadMuralImagem. */
  removerMuralImagem(url: string): Promise<void>
  /** MURAL: põe `item` no mural da sessão ATOMICAMENTE (RPC session_mural_add;
   *  sem reler/regravar a lista inteira no cliente). Imagem que já está lá
   *  (muralJaTem) = no-op. Devolve o mural resultante — sem o `item.id` nele =
   *  era duplicado; null = sessão inexistente / sem permissão (RLS gm-only). */
  muralAdd(sessionId: string, item: MuralItem): Promise<MuralItem[] | null>
  /** MURAL: tira o item `id` ATOMICAMENTE (RPC session_mural_remove). Devolve
   *  o item removido (pra apagar o objeto do Storage) ou null se não estava lá
   *  / sem permissão. */
  muralRemove(sessionId: string, id: string): Promise<MuralItem | null>
  /** DIÁRIO: grava UMA entrada (upsert por id) ATOMICAMENTE — membro ou mestre
   *  (RPC session_diario_upsert). `false` = recusada (forma inválida/limites/
   *  sessão inexistente); não-membro rejeita. Sem a RPC: o mestre cai no
   *  read-merge-write; o membro recebe DiarioIndisponivelError. */
  diarioUpsert(sessionId: string, entrada: DiarioEntrada): Promise<boolean>
  /** DIÁRIO: remove a entrada `id` (só o mestre). `false` = sem permissão. */
  diarioRemove(sessionId: string, id: string): Promise<boolean>

  insertMember(input: {
    sessionId: string
    userId: string
    role: SessionRole
    displayName: string
  }): Promise<SessionMember>
  /** Idempotent join: retorna o member se já existir, null caso contrário. */
  findMember(sessionId: string, userId: string): Promise<SessionMember | null>
  updateMemberDisplayName(sessionId: string, userId: string, displayName: string): Promise<void>
  removeMember(sessionId: string, userId: string): Promise<void>
  listMembers(sessionId: string): Promise<SessionMember[]>

  endSession(sessionId: string): Promise<void>
  updateSessionName(sessionId: string, name: string): Promise<void>

  insertCharacter(input: {
    sessionId: string
    memberId: string
    kind: CharacterKind
    tutorCharacterId: string | null
    characterPath: string
    visibility: CharacterVisibility
    summary: CharacterSummary
    state: CharacterState
    fmBlob?: Record<string, unknown>
    encounterId?: string | null
    createdByEncounterId?: string | null
  }): Promise<SessionCharacter>
  updateCharacterState(characterId: string, delta: CharacterStateDelta): Promise<void>
  updateCharacterSummary(characterId: string, delta: CharacterSummaryDelta): Promise<void>
  /** REPLACE total do fm_blob (sem merge no servidor). */
  updateCharacterFmBlob(characterId: string, newBlob: Record<string, unknown>): Promise<void>
  /** Liga a linha a outra ficha do dono (#608). */
  updateCharacterPath(characterId: string, characterPath: string): Promise<void>
  removeCharacter(characterId: string): Promise<void>
  setCharacterVisibility(characterId: string, visibility: CharacterVisibility): Promise<void>
  findCharactersBySession(sessionId: string): Promise<SessionCharacter[]>
  findHeroiByMember(sessionId: string, memberId: string): Promise<SessionCharacter | null>

  insertEvent(input: {
    sessionId: string
    type: string
    sourceMemberId: string
    targetCharacterId: string | null
    payload: Record<string, unknown>
  }): Promise<SessionEvent>

  insertEncounter(input: {
    sessionId: string
    sourceNotePath: string
    name: string
    roster: EncounterRoster
    difficulty: SyncEncounterDifficulty | null
  }): Promise<Encounter>
  listEncountersBySession(sessionId: string): Promise<Encounter[]>
  startEncounter(
    encounterId: string,
    createNpcInputs?: ReadonlyArray<{
      memberId: string
      kind: CharacterKind
      characterPath: string
      summary: CharacterSummary
      state: CharacterState
    }>,
  ): Promise<void>
  endEncounter(encounterId: string): Promise<void>
  toggleRevealCharacter(encounterId: string, characterId: string): Promise<string[]>
  updateEncounterTurnState(
    encounterId: string,
    turnState: EncounterTurnState | null,
    requestId?: string,
  ): Promise<void>
}

/** Callbacks de realtime da sala — o transporte notifica mudanças; o
 *  consumidor re-busca ou aplica. */
export interface SessionRealtime {
  /** Assina mudanças da sessão (members/characters/encounters). Retorna
   *  unsubscribe. */
  subscribe(sessionId: string, onChange: () => void): () => void
  /** Presença ao vivo (#294): marca a própria presença (`self`) num canal da
   *  sala e assina quem está conectado AGORA. `onPresence` recebe os userIds
   *  conectados a cada sync/join/leave. Retorna unsubscribe. Opcional — o
   *  transporte local (InMemory) não tem presença (sessão offline num só
   *  dispositivo). */
  subscribePresence?(
    sessionId: string,
    self: { userId: string; name: string },
    onPresence: (connectedUserIds: string[]) => void,
  ): () => void
}

/** Código de sessão — 6 chars A-Z0-9 (mesmo formato do plugin). */
export function generateSessionCode(rng: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(rng() * chars.length)]
  return out
}
