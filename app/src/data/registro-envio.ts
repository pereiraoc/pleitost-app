// ENVIO DO REGISTRO DA SESSÃO AO NAS (E17 · mesa-registro, p6-171).
// Cada aparelho manda o que guardou (registro-sessao.ts) em lotes: a cada
// minuto, ao esconder/fechar a página e quando a rede volta. O servidor só
// aceita de membro da mesa, o mestre é quem lê (supabase/registro-sessao.sql).
// Falhou (sem rede, servidor fora)? Não perde nada: as linhas ficam no
// aparelho e vão no próximo envio; o marcador de "já enviado" é por mesa e só
// avança depois do servidor confirmar.
import { configurarRegistro, descartarEnviadas, lerRegistro, registroLigado, type Linha } from './registro-sessao'

export const INTERVALO_ENVIO_MS = 60_000
export const LOTE_MAX = 500
const CHAVE_MARCADOR = 'pleitost.registro.enviado'

/** Só o que o envio precisa do cliente do Supabase (trocável nos testes). */
export interface ClienteRegistro {
  rpc(nome: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>
}

type Marca = { t: number; i: number }
function lerMarcadores(): Record<string, Marca> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(CHAVE_MARCADOR) ?? '{}') as Record<string, Marca>
  } catch {
    return {}
  }
}
function gravarMarcadores(m: Record<string, Marca>): void {
  try {
    globalThis.localStorage?.setItem(CHAVE_MARCADOR, JSON.stringify(m))
  } catch {
    /* modo privado: sem marcador, o servidor recebe de novo só em caso raro de recarga */
  }
}

/** Lê do servidor se o registro está ligado (e o teto). Sem resposta, segue ligado. */
export async function aplicarConfigDoServidor(sb: ClienteRegistro): Promise<void> {
  try {
    const { data, error } = await sb.rpc('registro_config_ler', {})
    if (error || !data || typeof data !== 'object') return
    configurarRegistro({ ligado: (data as { ligado?: boolean }).ligado !== false })
  } catch {
    /* servidor fora: não muda nada */
  }
}

export interface ResultadoEnvio {
  enviadas: number
  mesas: number
  falhou: boolean
}

/** Manda o que falta, mesa por mesa, em lotes de 500. */
export async function enviarRegistro(sb: ClienteRegistro): Promise<ResultadoEnvio> {
  if (!registroLigado()) return { enviadas: 0, mesas: 0, falhou: false }
  const todas = await lerRegistro()
  const marcadores = lerMarcadores()
  const porMesa = new Map<string, Linha[]>()
  for (const l of todas) {
    if (!l.s) continue // sem mesa não tem para onde ir
    const m = marcadores[l.s]
    if (m && (l.t < m.t || (l.t === m.t && (l.i ?? 0) <= m.i))) continue
    const g = porMesa.get(l.s) ?? []
    g.push(l)
    porMesa.set(l.s, g)
  }
  let enviadas = 0
  let falhou = false
  for (const [mesa, linhas] of porMesa) {
    for (let i = 0; i < linhas.length; i += LOTE_MAX) {
      const lote = linhas.slice(i, i + LOTE_MAX)
      try {
        const { error } = await sb.rpc('session_registro_enviar', {
          p_session_id: mesa,
          p_linhas: lote.map((l) => ({ t: l.t, a: l.a, v: l.v, e: l.e ?? null, d: l.d ?? null })),
        })
        if (error) throw new Error(error.message)
      } catch {
        falhou = true
        break // esta mesa fica para o próximo envio; as outras seguem
      }
      const ult = lote[lote.length - 1]!
      marcadores[mesa] = { t: ult.t, i: ult.i ?? 0 }
      enviadas += lote.length
      gravarMarcadores(marcadores)
    }
  }
  // O que já subiu sai do aparelho (só o que todas as mesas já confirmaram).
  if (enviadas > 0 && !falhou) {
    // linhas de TODAS as mesas até o marcador de cada uma já subiram
    await descartarEnviadas(Math.min(...[...porMesa.keys()].map((m) => marcadores[m]!.t)) - 1)
  }
  return { enviadas, mesas: porMesa.size, falhou }
}

let ativo = false
/** Liga o envio periódico (uma vez): config do servidor, a cada minuto, ao
 *  esconder a página e quando a rede volta. */
export function iniciarEnvioRegistro(obterCliente: () => ClienteRegistro | null): void {
  if (ativo || typeof window === 'undefined') return
  ativo = true
  const tentar = () => {
    const sb = obterCliente()
    if (sb) void enviarRegistro(sb).catch(() => undefined)
  }
  const sb0 = obterCliente()
  if (sb0) void aplicarConfigDoServidor(sb0)
  setInterval(tentar, INTERVALO_ENVIO_MS)
  window.addEventListener('online', tentar)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') tentar()
  })
}
