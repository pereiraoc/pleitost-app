// Estilos comuns dos modais de importar/exportar personagem.
import type { CSSProperties } from 'react'
import { clip } from '../ficha/bits'

export const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 60,
  background: 'rgba(0,0,0,.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
}

export const panelStyle: CSSProperties = {
  width: 'min(560px, 100%)',
  maxHeight: '82vh',
  overflow: 'auto',
  background: 'var(--panel)',
  border: '1px solid var(--line)',
  clipPath: clip(12),
  padding: '18px 20px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

export const kickerStyle: CSSProperties = {
  fontFamily: 'var(--mono)',
  fontSize: 10,
  letterSpacing: '.16em',
  color: 'var(--muted)',
}

export const fecharStyle: CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--line2)',
  color: 'var(--muted)',
  cursor: 'pointer',
  padding: '4px 10px',
  fontSize: 13,
}
