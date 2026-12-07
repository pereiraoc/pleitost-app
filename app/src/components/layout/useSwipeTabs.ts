// ABAS QUE TROCAM ARRASTANDO (#607) — o desenho troca de aba com o dedo; o
// PanelTrack só trazia a animação. O hook vai no CONTÊINER das abas: arrasto
// horizontal avança/volta uma aba, e o contêiner anuncia pra que lado ainda há
// aba, pro swipe dos drawers não fechar o painel junto.
import { useEffect, useRef, useState } from 'react'
import { HORIZONTAL_DOMINANCE, SWIPE_THRESHOLD_PX } from './edge-swipe'
import { SWIPE_TABS_ATTR, startsInGestureSurface } from './gesture-surface'
import { startsInHorizontalScroller } from './useEdgeSwipe'

/** Campos de texto são donos do arrasto (cursor/seleção). */
const CAMPOS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

export function useSwipeTabs(index: number, count: number, onChange: (index: number) => void) {
  const [el, ref] = useState<HTMLElement | null>(null)
  const atual = useRef({ index, count, onChange })
  atual.current = { index, count, onChange }

  useEffect(() => {
    if (!el) return
    let start: { x: number; y: number; id: number } | null = null
    const ativos = new Set<number>()

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      ativos.add(e.pointerId)
      start = null
      if (ativos.size > 1) return // pinça
      const alvo = e.target instanceof Element ? e.target : null
      if (!alvo || alvo.closest(CAMPOS) || startsInHorizontalScroller(alvo) || startsInGestureSurface(alvo)) return
      start = { x: e.clientX, y: e.clientY, id: e.pointerId }
    }
    const onUp = (e: PointerEvent) => {
      ativos.delete(e.pointerId)
      if (!start || e.pointerId !== start.id) return
      const dx = e.clientX - start.x
      const dy = e.clientY - start.y
      start = null
      if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy) * HORIZONTAL_DOMINANCE) return
      const { index: i, count: n, onChange: mudar } = atual.current
      const prox = i + (dx < 0 ? 1 : -1)
      if (prox >= 0 && prox < n) mudar(prox)
    }
    const onCancel = (e: PointerEvent) => {
      ativos.delete(e.pointerId)
      start = null
    }

    el.addEventListener('pointerdown', onDown, { passive: true })
    el.addEventListener('pointerup', onUp, { passive: true })
    el.addEventListener('pointercancel', onCancel, { passive: true })
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onCancel)
    }
  }, [el])

  return {
    ref,
    [SWIPE_TABS_ATTR]: '',
    'data-swipe-prev': index > 0 ? '' : undefined,
    'data-swipe-next': index < count - 1 ? '' : undefined,
  }
}
