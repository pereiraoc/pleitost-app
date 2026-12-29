// Aba OBJETIVOS das Anotações: as cartas do personagem. Entram à mão ou pela
// entrega do mestre (LiveSessionBridge → objetivo-actions).
import { useState } from 'react'
import type { VaultDoc } from '../../data/types'
import { useHeroModel } from '../../data/useHeroModel'
import { comObjetivo, iconeSugerido, ICONES_OBJETIVO, objetivosDe, semObjetivo, type Objetivo } from '../../data/objetivos'
import { CartaObjetivo } from './CartaObjetivo'
import { clip } from './bits'

export function ObjetivosPanel({ doc }: { doc: VaultDoc }) {
  const model = useHeroModel(doc, 'anotacoes')
  const lista = objetivosDe(model.fm)
  const [editando, setEditando] = useState<Objetivo | 'nova' | null>(null)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <button type="button" className="carta-obj-btn is-forte" onClick={() => setEditando('nova')}>
          + Novo objetivo
        </button>
      </div>
      {lista.length ? (
        <div className="cartas-obj">
          {lista.map((o) => (
            <CartaObjetivo
              key={o.id}
              {...o}
              acoes={
                <>
                  <button type="button" aria-label={`Editar ${o.nome}`} onClick={() => setEditando(o)}>
                    ✎
                  </button>
                  <button type="button" aria-label={`Remover ${o.nome}`} onClick={() => model.setMany(semObjetivo(model.fm, o.id))}>
                    🗑
                  </button>
                </>
              }
            />
          ))}
        </div>
      ) : (
        <p className="cartas-obj-vazio">Nenhum objetivo ainda. O Mestre pode te entregar um, ou crie o seu.</p>
      )}
      {editando ? (
        <ObjetivoForm
          inicial={editando === 'nova' ? null : editando}
          onClose={() => setEditando(null)}
          onSubmit={(o) => {
            model.setMany(comObjetivo(model.fm, o))
            setEditando(null)
          }}
        />
      ) : null}
    </div>
  )
}

function ObjetivoForm({
  inicial,
  onSubmit,
  onClose,
}: {
  inicial: Objetivo | null
  onSubmit: (o: Omit<Objetivo, 'addedAt'>) => void
  onClose: () => void
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [publico, setPublico] = useState(inicial?.publico ?? '')
  const [privado, setPrivado] = useState(inicial?.privado ?? '')
  const [escolhido, setEscolhido] = useState(inicial?.icone ?? '')
  const icone = escolhido || iconeSugerido(nome)
  const icones = ICONES_OBJETIVO.includes(icone) ? ICONES_OBJETIVO : [icone, ...ICONES_OBJETIVO]
  const pronto = !!nome.trim() && !!(publico.trim() || privado.trim())
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.5)' }} />
      <form
        role="dialog"
        aria-label={inicial ? 'Editar objetivo' : 'Novo objetivo'}
        className="carta-obj-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (pronto) onSubmit({ id: inicial?.id ?? crypto.randomUUID(), nome: nome.trim(), icone, publico: publico.trim(), privado: privado.trim() })
        }}
        style={{
          position: 'fixed',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%,-50%)',
          zIndex: 60,
          width: 'min(460px,92vw)',
          maxHeight: '86vh',
          overflowY: 'auto',
          padding: 20,
          background: 'var(--panel2)',
          border: '1px solid var(--line2)',
          clipPath: clip(14),
        }}
      >
        <label>
          NOME
          <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </label>
        <div className="carta-obj-icones" role="group" aria-label="Ícone">
          {icones.map((i) => (
            <button key={i} type="button" aria-label={`Ícone ${i}`} aria-pressed={i === icone} onClick={() => setEscolhido(i)}>
              {i}
            </button>
          ))}
        </div>
        <label>
          PÚBLICO
          <textarea rows={3} value={publico} onChange={(e) => setPublico(e.target.value)} />
        </label>
        <label>
          PRIVADO
          <textarea rows={3} value={privado} onChange={(e) => setPrivado(e.target.value)} />
        </label>
        <div className="carta-obj-botoes">
          <button type="button" className="carta-obj-btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="carta-obj-btn is-forte" disabled={!pronto}>
            Salvar
          </button>
        </div>
      </form>
    </>
  )
}
