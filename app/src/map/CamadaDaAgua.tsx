// Camada da água sobre o mapa da cidade (map/agua.ts) e a legenda dela, que
// também liga e desliga a camada.
import { useEffect, useRef, type CSSProperties } from 'react'
import { CORES_DA_AGUA, pintarAgua, type AreaDeAgua } from './agua'
import type { IndiceBairros } from './bairros-cor'

export function CamadaDaAgua({ areas, idx, latMax, longMax }: { areas: AreaDeAgua[]; idx: IndiceBairros; latMax: number; longMax: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(idx.largura, idx.altura)
    img.data.set(pintarAgua(areas, idx, latMax, longMax))
    ctx.putImageData(img, 0, 0)
  }, [areas, idx, latMax, longMax])
  return (
    <canvas
      ref={ref}
      data-camada-agua=""
      width={idx.largura}
      height={idx.altura}
      aria-hidden
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  )
}

function amostra(nivel: AreaDeAgua['nivel']): CSSProperties {
  const rgba = (c: readonly number[]) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})`
  const { fundo, traco } = CORES_DA_AGUA[nivel]
  return {
    width: 16,
    height: 12,
    flex: 'none',
    border: '1px solid rgba(0,0,0,.35)',
    background:
      nivel === 'alagavel'
        ? `repeating-linear-gradient(135deg,${rgba(traco)} 0 2px,#efefef 2px 5px)`
        : `linear-gradient(${rgba(fundo)},${rgba(fundo)}),#efefef`,
  }
}

export function LegendaDaAgua({ areas, ligada, onAlternar }: { areas: AreaDeAgua[]; ligada: boolean; onAlternar: () => void }) {
  const niveis = areas.filter((a, i) => areas.findIndex((b) => b.rotulo === a.rotulo) === i)
  return (
    <button
      type="button"
      aria-pressed={ligada}
      aria-label={ligada ? 'Esconder a água no mapa' : 'Mostrar a água no mapa'}
      onClick={onAlternar}
      style={{
        position: 'absolute',
        left: 10,
        bottom: 10,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'center',
        gap: 5,
        minHeight: 36,
        padding: '7px 10px',
        background: 'color-mix(in srgb,var(--panel) 92%,transparent)',
        border: '1px solid var(--line2)',
        color: 'var(--text)',
        fontFamily: 'var(--mono)',
        fontSize: 10.5,
        cursor: 'pointer',
      }}
    >
      <b style={{ letterSpacing: '.1em' }}>💧 ÁGUA {ligada ? '' : '(escondida)'}</b>
      {ligada
        ? niveis.map((a) => (
            <span key={a.rotulo} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={amostra(a.nivel)} />
              {a.rotulo}
            </span>
          ))
        : null}
    </button>
  )
}
