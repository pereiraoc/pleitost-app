// REGISTRO LEVE DA SESSÃO (E17 · mesa-registro, p6-170).
//
// O modo debug (debug-log.ts) só guarda com a chave ligada e só em memória
// (400 linhas) — quando algo quebra numa mesa de verdade ninguém ligou nada.
// Este registro fica SEMPRE ligado, guarda o último trecho de cada aparelho e
// sobrevive a fechar o app. Duas regras de ouro:
//   1. NUNCA texto digitado por ninguém: cada linha só tem campos fixos (ação
//      como código curto, quem = id da conta, sessão = id, versão, erro curto
//      do sistema, atraso em ms). Quem chama não passa texto livre.
//   2. NUNCA custa quadro: `registrar` só empurra num array; a gravação é em
//      lote a cada 10 s, num momento ocioso do navegador (fora da animação).
//
// Persistência: IndexedDB, teto de 2 MB por aparelho (some o mais antigo).
// Modo privado/sem IndexedDB: segue só em memória (anel de 500 linhas).
// Desligável: `VITE_REGISTRO_SESSAO=0` no build, `localStorage
// pleitost.registro=0` no aparelho ou `configurarRegistro({ ligado:false })`
// (o servidor manda isso — p6-171).
import { APP_VERSION } from '../pwa-update'

export interface Linha {
  /** epoch ms. */
  t: number
  /** ação: código curto ("sync.refetch", "erro.janela"). */
  a: string
  /** id da conta (uuid) — nunca nome. */
  q?: string
  /** id da sessão (mesa). */
  s?: string
  /** versão do app. */
  v: string
  /** erro curto do sistema (sem credencial). */
  e?: string
  /** atraso em ms (servidor, gravação). */
  d?: number
  /** desempate de linhas no mesmo milissegundo (só local; não sobe). */
  i?: number
}

export interface CamposRegistro {
  erro?: unknown
  atrasoMs?: number
}

/** Onde as linhas moram entre aberturas do app. Trocável nos testes. */
export interface Armazem {
  /** Acrescenta um lote e apara o mais antigo até caber no teto. */
  anexar(lote: Linha[], tetoBytes: number): Promise<void>
  /** Tudo que está guardado, do mais antigo ao mais novo. */
  lerTudo(): Promise<Linha[]>
  /** Apaga o que já foi enviado (linhas com t <= ate). */
  descartarAte(ate: number): Promise<void>
}

/** Frase que quem joga vê na lista de sessões (p6-170/171): o que é guardado,
 *  por quanto tempo e quem lê. Se o prazo ou quem lê mudar, muda aqui. */
export const AVISO_REGISTRO =
  'Registro da mesa: o app guarda a ação feita, a hora, a versão do app e erros do sistema, nunca o que você digita. Fica 90 dias e só o mestre da mesa lê.'

export const INTERVALO_GRAVACAO_MS = 10_000
export const TETO_BYTES = 2 * 1024 * 1024
export const ANEL_MEMORIA = 500
const CHAVE_OFF = 'pleitost.registro'
const TAM_ACAO = 48
const TAM_ERRO = 160

// ── ligado/desligado ───────────────────────────────────────────────────────
let ligadoServidor = true

export function registroLigado(): boolean {
  if (!ligadoServidor) return false
  if (import.meta.env?.VITE_REGISTRO_SESSAO === '0') return false
  try {
    return globalThis.localStorage?.getItem(CHAVE_OFF) !== '0'
  } catch {
    return true
  }
}

/** Config que vem do servidor (p6-171): `ligado:false` para de registrar na hora. */
export function configurarRegistro(cfg: { ligado?: boolean }): void {
  if (typeof cfg.ligado === 'boolean') ligadoServidor = cfg.ligado
  if (!ligadoServidor) pendentes.length = 0
}

// ── estado ─────────────────────────────────────────────────────────────────
let pendentes: Linha[] = []
let memoria: Linha[] = [] // só quando não há IndexedDB (modo privado)
let quem: string | undefined
let sessao: string | undefined
let armazem: Armazem | null = null
let armazemTentado = false
let persistente = false
let timer: ReturnType<typeof setTimeout> | null = null
let gravando: Promise<void> = Promise.resolve()
let ganchos = false
let sequencia = 0

export function definirContexto(ctx: { quem?: string | null; sessao?: string | null }): void {
  if (ctx.quem !== undefined) quem = ctx.quem ?? undefined
  if (ctx.sessao !== undefined) sessao = ctx.sessao ?? undefined
}

/** SÓ testes. */
export function __reiniciarRegistroParaTestes(a: Armazem | null): void {
  if (timer) clearTimeout(timer)
  timer = null
  pendentes = []
  memoria = []
  quem = undefined
  sessao = undefined
  armazem = a
  armazemTentado = a !== null
  persistente = a !== null
  gravando = Promise.resolve()
  ligadoServidor = true
}

// ── redação de credencial (o registro sobe para o servidor) ─────────────────
const SEGREDO_RX =
  /(Bearer\s+[A-Za-z0-9._~+/=-]{8,})|(gh[pousr]_[A-Za-z0-9]{16,})|(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,})|((?:api[_-]?key|access_token|provider_token|refresh_token)["':=\s]+[A-Za-z0-9._~+/=-]{8,})/gi

function erroCurto(e: unknown): string {
  const bruto = e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'string' ? e : (() => {
    try {
      return JSON.stringify(e) ?? String(e)
    } catch {
      return String(e)
    }
  })()
  return bruto.replace(SEGREDO_RX, '[REDACTED]').replace(/\s+/g, ' ').slice(0, TAM_ERRO)
}

function codigoAcao(a: string): string {
  return a.replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, TAM_ACAO)
}

// ── registrar (caminho quente: só empurra num array) ───────────────────────
export function registrar(acao: string, campos?: CamposRegistro): void {
  if (!registroLigado()) return
  const l: Linha = { t: Date.now(), a: codigoAcao(acao), v: APP_VERSION, i: ++sequencia }
  if (quem) l.q = quem
  if (sessao) l.s = sessao
  if (campos?.erro !== undefined) l.e = erroCurto(campos.erro)
  if (typeof campos?.atrasoMs === 'number' && Number.isFinite(campos.atrasoMs)) l.d = Math.round(campos.atrasoMs)
  pendentes.push(l)
  // não deixa a fila crescer sem fim se a gravação travar
  if (pendentes.length > ANEL_MEMORIA * 4) pendentes.splice(0, pendentes.length - ANEL_MEMORIA * 4)
  agendar()
}

function agendar(): void {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    const ocioso = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    if (ocioso) ocioso(() => void gravarAgora(), { timeout: 2000 })
    else void gravarAgora()
  }, INTERVALO_GRAVACAO_MS)
}

/** Grava a fila já (também ao fechar/esconder a página). */
export function gravarAgora(): Promise<void> {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  const lote = pendentes
  pendentes = []
  if (lote.length === 0) return gravando
  gravando = gravando.then(async () => {
    const a = await obterArmazem()
    if (a) {
      try {
        await a.anexar(lote, TETO_BYTES)
        return
      } catch {
        persistente = false // cota cheia / banco quebrado: cai para a memória
      }
    }
    memoria.push(...lote)
    if (memoria.length > ANEL_MEMORIA) memoria.splice(0, memoria.length - ANEL_MEMORIA)
  })
  return gravando
}

/** Tudo que há para mostrar/enviar: o guardado + o que ainda está na fila. */
export async function lerRegistro(): Promise<Linha[]> {
  await gravando
  const a = await obterArmazem()
  let guardado: Linha[] = []
  if (a) {
    try {
      guardado = await a.lerTudo()
    } catch {
      guardado = []
    }
  }
  return [...guardado, ...memoria, ...pendentes].sort((x, y) => x.t - y.t || (x.i ?? 0) - (y.i ?? 0))
}

/** Depois de enviar ao servidor: tira do aparelho o que já foi. */
export async function descartarEnviadas(ate: number): Promise<void> {
  await gravarAgora()
  const a = await obterArmazem()
  if (a) await a.descartarAte(ate).catch(() => undefined)
  memoria = memoria.filter((l) => l.t > ate)
}

export function registroPersistente(): boolean {
  return persistente
}

// ── ganchos globais (erro da janela; fechar a página) ──────────────────────
export function iniciarRegistro(): void {
  if (ganchos || typeof window === 'undefined') return
  ganchos = true
  window.addEventListener('error', (e) => registrar('erro.janela', { erro: e.message }))
  window.addEventListener('unhandledrejection', (e) => registrar('erro.promessa', { erro: (e as PromiseRejectionEvent).reason }))
  window.addEventListener('pagehide', () => void gravarAgora())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void gravarAgora()
  })
}

// ── IndexedDB ──────────────────────────────────────────────────────────────
/** Quais lotes (do mais novo ao mais antigo, com tamanho) cabem no teto; o
 *  resto sai. Puro — a regra do teto é testada sem banco. */
export function lotesParaApagar<K>(lotes: ReadonlyArray<{ chave: K; bytes: number }>, tetoBytes: number): K[] {
  const apagar: K[] = []
  let soma = 0
  for (let i = lotes.length - 1; i >= 0; i--) {
    soma += lotes[i]!.bytes
    // o lote mais novo fica sempre, mesmo se sozinho passar do teto
    if (soma > tetoBytes && i < lotes.length - 1) apagar.push(lotes[i]!.chave)
  }
  return apagar
}

function tamanho(lote: Linha[]): number {
  return JSON.stringify(lote).length * 2 // UTF-16, folga
}

export function armazemIndexedDB(nomeBanco = 'pleitost-registro'): Armazem {
  const abrir = (): Promise<IDBDatabase> =>
    new Promise((ok, falha) => {
      const req = indexedDB.open(nomeBanco, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('lotes', { autoIncrement: true })
      req.onsuccess = () => ok(req.result)
      req.onerror = () => falha(req.error)
      req.onblocked = () => falha(new Error('banco bloqueado'))
    })
  const concluir = (tx: IDBTransaction): Promise<void> =>
    new Promise((ok, falha) => {
      tx.oncomplete = () => ok()
      tx.onerror = () => falha(tx.error)
      tx.onabort = () => falha(tx.error)
    })
  const todos = (db: IDBDatabase): Promise<Array<{ chave: IDBValidKey; lote: { linhas: Linha[]; bytes: number } }>> =>
    new Promise((ok, falha) => {
      const out: Array<{ chave: IDBValidKey; lote: { linhas: Linha[]; bytes: number } }> = []
      const req = db.transaction('lotes', 'readonly').objectStore('lotes').openCursor()
      req.onsuccess = () => {
        const c = req.result
        if (!c) return ok(out)
        out.push({ chave: c.key, lote: c.value as { linhas: Linha[]; bytes: number } })
        c.continue()
      }
      req.onerror = () => falha(req.error)
    })
  return {
    async anexar(lote, teto) {
      const db = await abrir()
      try {
        const tx = db.transaction('lotes', 'readwrite')
        tx.objectStore('lotes').add({ linhas: lote, bytes: tamanho(lote) })
        await concluir(tx)
        const existentes = await todos(db)
        const apagar = lotesParaApagar(existentes.map((x) => ({ chave: x.chave, bytes: x.lote.bytes })), teto)
        if (apagar.length) {
          const tx2 = db.transaction('lotes', 'readwrite')
          for (const k of apagar) tx2.objectStore('lotes').delete(k)
          await concluir(tx2)
        }
      } finally {
        db.close()
      }
    },
    async lerTudo() {
      const db = await abrir()
      try {
        return (await todos(db)).flatMap((x) => x.lote.linhas)
      } finally {
        db.close()
      }
    },
    async descartarAte(ate) {
      const db = await abrir()
      try {
        const existentes = await todos(db)
        const tx = db.transaction('lotes', 'readwrite')
        const st = tx.objectStore('lotes')
        for (const x of existentes) {
          const resto = x.lote.linhas.filter((l) => l.t > ate)
          if (resto.length === 0) st.delete(x.chave)
          else if (resto.length < x.lote.linhas.length) st.put({ linhas: resto, bytes: tamanho(resto) }, x.chave)
        }
        await concluir(tx)
      } finally {
        db.close()
      }
    },
  }
}

async function obterArmazem(): Promise<Armazem | null> {
  if (armazemTentado) return armazem
  armazemTentado = true
  try {
    if (typeof indexedDB === 'undefined') return null
    const a = armazemIndexedDB()
    await a.lerTudo() // abre de verdade: modo privado antigo falha aqui
    armazem = a
    persistente = true
  } catch {
    armazem = null
    persistente = false
  }
  return armazem
}
