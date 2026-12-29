// CARTA DE OBJETIVO: ícone, nome, o objetivo público e o privado coberto até
// tocar no olho. O privado abre SEMPRE coberto: quem está do lado não lê ao
// trocar de aba.
import { useState, type ReactNode } from 'react'

export function CartaObjetivo({
  nome,
  icone,
  publico,
  privado,
  acoes,
  children,
}: {
  nome: string
  icone: string
  publico: string
  privado: string
  /** Botões no canto (editar, remover). */
  acoes?: ReactNode
  /** Rodapé (entrega pelo mestre). */
  children?: ReactNode
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <article className="carta-obj" data-carta-objetivo={nome}>
      <header className="carta-obj-topo">
        <span className="carta-obj-icone" aria-hidden>
          {icone}
        </span>
        <h3 className="carta-obj-nome">{nome}</h3>
        {acoes ? <span className="carta-obj-acoes">{acoes}</span> : null}
      </header>
      {publico ? (
        <div className="carta-obj-campo">
          <span className="carta-obj-rotulo">PÚBLICO</span>
          <p>{publico}</p>
        </div>
      ) : null}
      {privado ? (
        <div className="carta-obj-campo is-privado">
          <span className="carta-obj-rotulo">PRIVADO</span>
          <button
            type="button"
            className="carta-obj-olho"
            aria-pressed={aberto}
            aria-label={aberto ? `Esconder o objetivo privado de ${nome}` : `Ver o objetivo privado de ${nome}`}
            onClick={() => setAberto((a) => !a)}
          >
            <Olho riscado={aberto} />
          </button>
          {aberto ? <p>{privado}</p> : <p className="carta-obj-coberto">Escondido. Toque no olho.</p>}
        </div>
      ) : null}
      {children}
    </article>
  )
}

function Olho({ riscado }: { riscado: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {riscado ? <path d="M4 4l16 16" /> : null}
    </svg>
  )
}
