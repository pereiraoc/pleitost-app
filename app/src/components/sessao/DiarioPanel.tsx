// ABA DIÁRIO da sessão (2026-12): o registro, sessão a sessão, do que aconteceu
// na mesa. Qualquer membro E o mestre criam e editam (data, título curto,
// descrição longa); só o mestre remove. O "#N" não é gravado: deriva da data
// (session-repo/diario.ts). Lista da MAIS RECENTE pra mais antiga (a sessão de
// hoje fica no topo, junto do botão); clicar na linha expande/recolhe.
// Edição: rascunho local + gravação com debounce (900ms), no blur e ao
// recolher/desmontar — nunca a cada tecla; o estado (salvando/salvo/erro) fica
// visível. Entradas diferentes são escritas por RPC atômica por entrada.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DIARIO_DESCRICAO_MAX, DIARIO_TITULO_MAX, type DiarioEntrada } from '../../data/session-repo/contract'
import { numerarDiario, type DiarioNumerada } from '../../data/session-repo/diario'
import { criarDiario, removerDiario, salvarDiario } from '../../data/session-repo/diario-actions'
import { getLiveSession, useLiveSelector } from '../../data/session-repo/live-session'
import { useSessionRepo } from '../../data/session-repo/provider'
import { useIsSessionMestre } from '../../data/session-mestre'
import { clip } from '../ficha/bits'

const mono = (extra: CSSProperties = {}): CSSProperties => ({ fontFamily: 'var(--mono)', ...extra })
const msg = (err: unknown) => (err instanceof Error ? err.message : String(err))
const DEBOUNCE_MS = 900

/** YYYY-MM-DD → DD/MM/AAAA (só reordena os campos; sem Date → sem fuso). */
const dataBr = (d: string) => d.split('-').reverse().join('/')

export function DiarioPanel() {
  const temSala = useLiveSelector((l) => !!l?.sessionId)
  const diario = useLiveSelector((l) => l?.state?.diario)
  const { roleMestre } = useIsSessionMestre()
  const repo = useSessionRepo()
  const [erro, setErro] = useState<string | null>(null)
  const [aberta, setAberta] = useState<string | null>(null)
  const lista = useMemo(() => numerarDiario(diario).reverse(), [diario])

  const nova = async () => {
    const live = getLiveSession()
    if (!repo || !live) return
    setErro(null)
    try {
      const e = await criarDiario(repo, live)
      setAberta(e.id)
    } catch (err) {
      setErro(`não deu pra criar a sessão no diário: ${msg(err)}`)
    }
  }
  const tirar = async (e: DiarioNumerada) => {
    const live = getLiveSession()
    if (!repo || !live) return
    if (!window.confirm(`Remover "#${e.numero} ${e.titulo || 'sem título'}" do diário? Isso vale pra toda a mesa.`)) return
    setErro(null)
    try {
      await removerDiario(repo, live, e.id)
      setAberta((a) => (a === e.id ? null : a))
    } catch (err) {
      setErro(`não deu pra remover do diário: ${msg(err)}`)
    }
  }

  return (
    <div data-diario-panel="" style={{ maxWidth: 1180, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={mono({ fontSize: 11, letterSpacing: '.12em', color: 'var(--muted)' })}>{'// DIÁRIO DA MESA'}</div>
      {!temSala || !repo ? (
        <Vazio>O diário é da mesa: ele só existe com a sessão conectada ao servidor.</Vazio>
      ) : (
        <>
          <div>
            <button type="button" className="diario-nova" onClick={() => void nova()}>
              + NOVA SESSÃO
            </button>
          </div>
          {lista.length === 0 ? (
            <Vazio>Nenhuma sessão registrada ainda. Use + NOVA SESSÃO pra abrir a primeira; qualquer um da mesa pode contar o que aconteceu.</Vazio>
          ) : (
            <div className="diario-lista">
              {lista.map((e) => (
                <EntradaDiario
                  key={e.id}
                  entrada={e}
                  aberta={aberta === e.id}
                  onToggle={() => setAberta((a) => (a === e.id ? null : e.id))}
                  onTirar={roleMestre ? () => void tirar(e) : undefined}
                  onErro={setErro}
                />
              ))}
            </div>
          )}
        </>
      )}
      {erro ? (
        <div role="alert" style={mono({ fontSize: 11, color: 'var(--red)', letterSpacing: '.04em' })}>
          {erro}
        </div>
      ) : null}
    </div>
  )
}

function Vazio({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: '14px 18px',
        background: 'var(--panel)',
        border: '1px dashed var(--line2)',
        clipPath: clip(10),
        color: 'var(--muted)',
        fontSize: 13,
        lineHeight: 1.45,
      }}
    >
      {children}
    </div>
  )
}

type Rascunho = Pick<DiarioEntrada, 'data' | 'titulo' | 'descricao'>
type Estado = 'ocioso' | 'pendente' | 'salvando' | 'salvo'

function EntradaDiario({
  entrada,
  aberta,
  onToggle,
  onTirar,
  onErro,
}: {
  entrada: DiarioNumerada
  aberta: boolean
  onToggle: () => void
  onTirar?: () => void
  onErro: (m: string | null) => void
}) {
  const repo = useSessionRepo()
  const [rasc, setRasc] = useState<Rascunho>({ data: entrada.data, titulo: entrada.titulo, descricao: entrada.descricao })
  const [estado, setEstado] = useState<Estado>('ocioso')
  const sujo = useRef(false)
  const rascRef = useRef(rasc)
  rascRef.current = rasc
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const entradaRef = useRef(entrada)
  entradaRef.current = entrada
  const vivo = useRef(true)
  const tituloRef = useRef<HTMLInputElement>(null)

  // mudança remota só entra no rascunho se não há edição minha pendente
  useEffect(() => {
    if (!sujo.current) setRasc({ data: entrada.data, titulo: entrada.titulo, descricao: entrada.descricao })
  }, [entrada.data, entrada.titulo, entrada.descricao])

  const gravar = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!sujo.current) return
    const live = getLiveSession()
    if (!repo || !live) return
    const r = rascRef.current
    sujo.current = false
    if (vivo.current) setEstado('salvando')
    try {
      await salvarDiario(repo, live, { ...entradaRef.current, ...r })
      onErro(null)
      if (vivo.current) setEstado(sujo.current ? 'pendente' : 'salvo')
    } catch (err) {
      sujo.current = true // o rascunho continua sendo a verdade: dá pra tentar de novo
      if (vivo.current) setEstado('pendente')
      onErro(`não gravou "#${entradaRef.current.numero}": ${msg(err)}`)
    }
  }, [repo, onErro])

  const mudar = (p: Partial<Rascunho>) => {
    sujo.current = true
    setRasc((r) => ({ ...r, ...p }))
    setEstado('pendente')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void gravar(), DEBOUNCE_MS)
  }

  // desmontar/recolher não perde texto: grava o que está pendente
  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
      if (sujo.current) void gravar()
    }
  }, [gravar])
  useEffect(() => {
    if (!aberta && sujo.current) void gravar()
  }, [aberta, gravar])
  // entrada recém-criada: já abre no título
  useEffect(() => {
    if (aberta && !entrada.titulo && !entrada.descricao) tituloRef.current?.focus()
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta])

  const titulo = entrada.titulo
  return (
    <section className="diario-entrada" data-diario-entrada={entrada.id} data-aberta={aberta ? '' : undefined}>
      <button type="button" className="diario-cab" aria-expanded={aberta} onClick={onToggle}>
        <span className="diario-data">{dataBr(entrada.data)}</span>
        <span className="diario-titulo">
          <span className="diario-num">{`#${entrada.numero}`}</span>
          {titulo ? ` ${titulo}` : <span className="diario-sem-titulo">{' sem título'}</span>}
        </span>
      </button>
      {aberta ? (
        <div className="diario-corpo">
          <label className="diario-campo">
            <span className="diario-rotulo">DATA</span>
            <input
              type="date"
              className="diario-input"
              value={rasc.data}
              onChange={(ev) => ev.target.value && mudar({ data: ev.target.value })}
              onBlur={() => void gravar()}
            />
          </label>
          <label className="diario-campo">
            <span className="diario-rotulo">TÍTULO</span>
            <input
              ref={tituloRef}
              type="text"
              className="diario-input"
              value={rasc.titulo}
              maxLength={DIARIO_TITULO_MAX}
              placeholder="Dê um nome a esta sessão"
              onChange={(ev) => mudar({ titulo: ev.target.value })}
              onBlur={() => void gravar()}
            />
          </label>
          <label className="diario-campo">
            <span className="diario-rotulo">O QUE ACONTECEU</span>
            <AreaCresce
              value={rasc.descricao}
              max={DIARIO_DESCRICAO_MAX}
              onChange={(v) => mudar({ descricao: v })}
              onBlur={() => void gravar()}
            />
          </label>
          <div className="diario-rodape">
            <span className="diario-estado" data-estado={estado}>
              {estado === 'pendente' ? 'alterações pendentes…' : estado === 'salvando' ? 'salvando…' : estado === 'salvo' ? 'salvo' : ''}
            </span>
            <span className="diario-contador">{`${rasc.descricao.length}/${DIARIO_DESCRICAO_MAX}`}</span>
            {onTirar ? (
              <button type="button" className="diario-remover" aria-label={`Remover do diário: #${entrada.numero}`} onClick={onTirar}>
                REMOVER
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** Textarea que cresce com o texto; rola o campo pra dentro da vista ao focar
 *  (o teclado virtual do celular não cobre o que se digita). */
function AreaCresce({ value, max, onChange, onBlur }: { value: string; max: number; onChange: (v: string) => void; onBlur: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      className="diario-input diario-area"
      value={value}
      maxLength={max}
      rows={5}
      placeholder="Conte o que aconteceu nesta sessão…"
      onChange={(ev) => onChange(ev.target.value)}
      onBlur={onBlur}
      onFocus={(ev) => {
        const el = ev.currentTarget
        setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300)
      }}
    />
  )
}
