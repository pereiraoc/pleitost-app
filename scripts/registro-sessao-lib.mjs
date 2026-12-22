// Parte pura do comando `scripts/registro-sessao.mjs` (p6-171): lê a janela de
// hora, monta a consulta e escreve a linha do tempo dos aparelhos juntos.
// Sem rede e sem I/O, para testar com linhas inventadas.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODIGO = /^[A-Z0-9]{4,12}$/i
const FUSO = 'America/Sao_Paulo'

/** "21:15" (+ data AAAA-MM-DD, padrão hoje no fuso da mesa) ou ISO completo →
 *  instante em ms. */
export function lerHora(hora, data, agora = new Date()) {
  if (/^\d{4}-\d{2}-\d{2}T/.test(hora)) {
    const t = Date.parse(hora)
    if (Number.isNaN(t)) throw new Error(`hora inválida: ${hora}`)
    return t
  }
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(hora)
  if (!m) throw new Error(`hora inválida (use HH:MM ou ISO): ${hora}`)
  const dia = data ?? new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(agora)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error(`data inválida (use AAAA-MM-DD): ${dia}`)
  const hh = m[1].padStart(2, '0')
  // São Paulo não tem horário de verão desde 2019: UTC-3 fixo.
  const t = Date.parse(`${dia}T${hh}:${m[2]}:${m[3] ?? '00'}-03:00`)
  if (Number.isNaN(t)) throw new Error(`hora inválida: ${hora}`)
  return t
}

/** Janela de `minutos` centrada na hora: [hora - m/2, hora + m/2]. */
export function janela(horaMs, minutos) {
  const m = Number(minutos)
  if (!Number.isFinite(m) || m <= 0 || m > 24 * 60) throw new Error(`janela inválida: ${minutos}`)
  const meia = (m * 60_000) / 2
  return { de: horaMs - meia, ate: horaMs + meia }
}

/** SQL só de leitura. `sessao` = uuid ou código da mesa; `pessoa` = uuid ou parte
 *  do nome. Tudo validado — o que entra no SQL é uuid, código ou texto escapado. */
export function montarConsulta({ sessao, de, ate, pessoa }) {
  let filtroSessao
  if (UUID.test(sessao)) filtroSessao = `r.session_id = '${sessao.toLowerCase()}'`
  else if (CODIGO.test(sessao)) filtroSessao = `r.session_id = (select id from public.sessions where upper(code) = '${sessao.toUpperCase()}')`
  else throw new Error(`mesa inválida (uuid ou código): ${sessao}`)
  let filtroPessoa = ''
  if (pessoa) {
    if (UUID.test(pessoa)) filtroPessoa = `and r.user_id = '${pessoa.toLowerCase()}'`
    else filtroPessoa = `and m.display_name ilike '%${String(pessoa).replace(/[%_\\']/g, (c) => (c === "'" ? "''" : '\\' + c))}%'`
  }
  return `select coalesce(json_agg(x order by x.t, x.id), '[]'::json) from (
  select r.id, (extract(epoch from r.t) * 1000)::bigint as t, r.user_id, coalesce(m.display_name, left(r.user_id::text, 8)) as nome,
         r.acao, r.versao, r.erro, r.atraso_ms
  from public.session_registro r
  left join public.session_members m on m.session_id = r.session_id and m.user_id = r.user_id
  where ${filtroSessao}
    and r.t >= to_timestamp(${Math.floor(de) / 1000}) and r.t <= to_timestamp(${Math.floor(ate) / 1000})
    ${filtroPessoa}
) x`
}

const hhmmss = (ms) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(ms)) +
  '.' + String(ms % 1000).padStart(3, '0')

/** Linha do tempo dos aparelhos juntos, em ordem de hora. */
export function linhaDoTempo(linhas) {
  const ordenadas = [...linhas].sort((a, b) => a.t - b.t || (a.id ?? 0) - (b.id ?? 0))
  const larg = Math.max(4, ...ordenadas.map((l) => String(l.nome).length))
  const out = ordenadas.map((l) => {
    const partes = [hhmmss(Number(l.t)), String(l.nome).padEnd(larg), l.acao]
    if (l.atraso_ms != null) partes.push(`${l.atraso_ms} ms`)
    if (l.erro) partes.push(`ERRO: ${l.erro}`)
    return partes.join('  ')
  })
  const pessoas = new Set(ordenadas.map((l) => l.nome))
  out.push('', `${ordenadas.length} linhas, ${pessoas.size} pessoa(s): ${[...pessoas].join(', ')}`)
  return out.join('\n')
}

/** Trecho de uma lista de linhas (a que o relato de problema leva) */
export function trechoDaHora(linhas, horaMs, minutos) {
  const { de, ate } = janela(horaMs, minutos)
  return linhas.filter((l) => l.t >= de && l.t <= ate)
}
