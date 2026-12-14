import type { CSSProperties } from 'react'
import { reskinName, reskinText } from '../../data/reskin'
import type { EffectDescriptor } from '../../interativa/descriptor'
import { str } from './hero-model'

/** Aspecto da Forma Feral: liga/desliga, EM investida e (no Elemental) o
 *  elemento. */
export function AspectoChip({
  desc,
  on,
  investido,
  emLivre,
  seletores,
  onToggle,
  onSel,
}: {
  /** EM que este aspecto está usando (só ligado). */
  investido: number | undefined
  /** EM máxima que sobra depois dos OUTROS aspectos ligados. */
  emLivre: number
  desc: EffectDescriptor
  on: boolean
  seletores: Record<string, unknown>
  onToggle: () => void
  onSel: (chave: string, valor: unknown) => void
}) {
  const em = desc.numericSelector
  const chaveEm = em ? `${desc.label}::${em.label}` : ''
  const atual = em ? (investido ?? em.min) : 0
  const teto = em ? Math.min(em.max, emLivre) : 0
  const semEm = !!em && !on && emLivre < em.min
  const passo: CSSProperties = {
    width: 20,
    height: 20,
    background: 'var(--card)',
    border: '1px solid var(--line2)',
    color: 'var(--text)',
    fontFamily: 'var(--mono)',
    fontWeight: 700,
    cursor: 'pointer',
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        flexWrap: 'wrap',
        padding: '6px 11px',
        background: on ? 'color-mix(in srgb,var(--accent) 18%,var(--panel))' : 'var(--panel)',
        border: `1px solid color-mix(in srgb,var(--accent) ${on ? 70 : 28}%,var(--line2))`,
        fontSize: 13,
      }}
    >
      <button
        onClick={onToggle}
        aria-pressed={on}
        disabled={semEm}
        title={semEm ? `Pede ${em!.min} EM; sobram ${Math.max(0, emLivre)}` : undefined}
        style={{ background: 'transparent', border: 'none', color: 'var(--text)', fontWeight: 600, cursor: semEm ? 'not-allowed' : 'pointer', opacity: semEm ? 0.45 : 1, padding: 0 }}
      >
        {on ? desc.parameters['IconeLigado'] || '✅' : desc.parameters['IconeDesligado'] || '🚫'} {reskinName(desc.label)}
      </button>
      {on && em ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            title={`Diminuir ${em.label} (${desc.label})`}
            disabled={atual <= em.min}
            onClick={() => onSel(chaveEm, Math.max(em.min, atual - em.step))}
            style={{ ...passo, opacity: atual <= em.min ? 0.4 : 1 }}
          >
            −
          </button>
          <span style={{ fontFamily: 'var(--mono)', fontWeight: 700 }}>{atual} EM</span>
          <button
            title={`Aumentar ${em.label} (${desc.label})`}
            disabled={atual >= teto}
            onClick={() => onSel(chaveEm, Math.min(teto, atual + em.step))}
            style={{ ...passo, opacity: atual >= teto ? 0.4 : 1 }}
          >
            +
          </button>
        </span>
      ) : null}
      {on
        ? desc.selectors.map((s) => (
            <select
              key={s.label}
              aria-label={`${s.label} (${desc.label})`}
              value={str(seletores[`${desc.label}::${s.label}`]) || s.options[0]}
              onChange={(e) => onSel(`${desc.label}::${s.label}`, e.target.value)}
              style={{ background: 'var(--card)', border: '1px solid var(--line2)', color: 'var(--text)', fontSize: 11 }}
            >
              {s.options.map((o) => (
                <option key={o} value={o}>
                  {reskinText(o)}
                </option>
              ))}
            </select>
          ))
        : null}
    </span>
  )
}
