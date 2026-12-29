// Camada da água sobre o mapa da cidade (map/agua.ts) e a legenda dela, que
// também liga e desliga a camada.
import { useEffect, useRef, type CSSProperties } from 'react'
import { CORES_DA_AGUA, emOrdem, suavizar, type AreaDeAgua, type NivelDaAgua, type Ponto } from './agua'

/** px do canvas por px da imagem do mapa: a margem fica lisa ao aproximar. */
const NITIDEZ = 2

type Cor = readonly [number, number, number, number]
const rgba = (c: Cor): string => `rgba(${c.join(',')})`

/** Textura do nível: onda na água parada, listra no que alaga. */
function textura(ctx: CanvasRenderingContext2D, nivel: Exclude<NivelDaAgua, 'seco'>): CanvasPattern | string {
  const { fundo, traco } = CORES_DA_AGUA[nivel]
  if (!traco) return rgba(fundo)
  const t = document.createElement('canvas')
  const listra = nivel === 'alagavel'
  t.width = listra ? 14 : 40
  t.height = listra ? 14 : 22
  const c = t.getContext('2d')
  if (!c) return rgba(fundo)
  c.fillStyle = rgba(fundo)
  c.fillRect(0, 0, t.width, t.height)
  c.strokeStyle = rgba(traco)
  c.lineWidth = listra ? 1.6 : 1.4
  c.beginPath()
  if (listra) {
    for (const d of [-14, 0, 14]) {
      c.moveTo(d - 2, 16)
      c.lineTo(d + 16, -2)
    }
  } else {
    for (const [x, y] of [[2, 6], [22, 17]] as const) {
      c.moveTo(x, y)
      c.quadraticCurveTo(x + 4, y - 4, x + 8, y)
      c.quadraticCurveTo(x + 12, y + 4, x + 16, y)
    }
  }
  c.stroke()
  return ctx.createPattern(t, 'repeat') ?? rgba(fundo)
}

/** Canvas opaco onde a imagem tem a cor sob o ponto. O contorno desenhado
 *  mistura essa cor com a do traço: o cinza vizinho entra junto, senão fica uma
 *  moldura sem pintar em volta. */
function mascaraDaCor(img: HTMLImageElement, fx: number, fy: number): HTMLCanvasElement | null {
  const m = document.createElement('canvas')
  const L = (m.width = img.naturalWidth)
  const A = (m.height = img.naturalHeight)
  const c = m.getContext('2d', { willReadFrequently: true })
  if (!c) return null
  c.drawImage(img, 0, 0)
  const d = c.getImageData(0, 0, L, A)
  const px = new Uint32Array(d.data.buffer)
  const alvo = px[Math.floor(fy * A) * L + Math.floor(fx * L)]
  let dentro = new Uint8Array(px.length)
  // um px solto da mesma cor é traço fino do desenho, não água
  const vizinhos = [-L - 1, -L, -L + 1, -1, 1, L - 1, L, L + 1]
  for (let i = L; i < px.length - L; i++) {
    if (px[i] === alvo) dentro[i] = vizinhos.filter((v) => px[i + v] === alvo).length > 4 ? 1 : 0
  }
  const cinza = (i: number) => {
    const [r, g, b] = [d.data[i * 4]!, d.data[i * 4 + 1]!, d.data[i * 4 + 2]!]
    return Math.max(r, g, b) - Math.min(r, g, b) < 10 && r > 120 && r < 250
  }
  for (let vez = 0; vez < 2; vez++) {
    const maior = dentro.slice()
    for (let i = L; i < px.length - L; i++) {
      if (!dentro[i] && (dentro[i - 1] || dentro[i + 1] || dentro[i - L] || dentro[i + L]) && cinza(i)) maior[i] = 1
    }
    dentro = maior
  }
  for (let i = 0; i < px.length; i++) px[i] = dentro[i] ? 0xffffffff : 0
  c.putImageData(d, 0, 0)
  return m
}

export function CamadaDaAgua({
  areas,
  url,
  fracao,
  marcador,
}: {
  areas: AreaDeAgua[]
  url: string
  /** (lat, long) → fração da imagem. */
  fracao: (p: Ponto) => { fx: number; fy: number }
  /** Posição do marcador citado em `Cor_de`. */
  marcador: (nome: string) => Ponto | null
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let vivo = true
    const img = new Image()
    img.onload = () => {
      const canvas = ref.current
      const ctx = canvas?.getContext('2d')
      if (!vivo || !canvas || !ctx) return
      const L = (canvas.width = img.naturalWidth * NITIDEZ)
      const A = (canvas.height = img.naturalHeight * NITIDEZ)
      const tracar = (pts: readonly Ponto[]) => {
        for (const [i, p] of pts.entries()) {
          const { fx, fy } = fracao(p)
          if (i) ctx.lineTo(fx * L, fy * A)
          else ctx.moveTo(fx * L, fy * A)
        }
      }
      const unidade = Math.abs(fracao({ lat: 0, long: 1 }).fx - fracao({ lat: 0, long: 0 }).fx) * L
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.imageSmoothingEnabled = false
      for (const a of emOrdem(areas)) {
        // cada área substitui o que está embaixo: níveis não se misturam
        const pintar = (modo: GlobalCompositeOperation, cor: CanvasPattern | string) => {
          ctx.globalCompositeOperation = modo
          ctx.fillStyle = ctx.strokeStyle = cor
          ctx.beginPath()
          for (const c of a.contornos) {
            tracar(suavizar(c, true))
            ctx.closePath()
          }
          if (a.contornos.length) ctx.fill()
          if (a.curso.length > 1) {
            ctx.beginPath()
            ctx.lineWidth = a.largura * unidade
            tracar(suavizar(a.curso, false))
            ctx.stroke()
          }
        }
        const semente = a.corDe ? marcador(a.corDe) : null
        const f = semente ? fracao(semente) : null
        const mascara = f ? mascaraDaCor(img, f.fx, f.fy) : null
        pintar('destination-out', '#000')
        if (mascara) {
          ctx.globalCompositeOperation = 'destination-out'
          ctx.drawImage(mascara, 0, 0, L, A)
        }
        if (a.nivel === 'seco') continue
        const cor = textura(ctx, a.nivel)
        pintar('source-over', cor)
        if (mascara) {
          const m = mascara.getContext('2d')!
          m.globalCompositeOperation = 'source-in'
          m.fillStyle = rgba(CORES_DA_AGUA[a.nivel].fundo)
          m.fillRect(0, 0, mascara.width, mascara.height)
          ctx.drawImage(mascara, 0, 0, L, A)
        }
      }
    }
    img.src = url
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areas, url])
  return (
    <canvas
      ref={ref}
      data-camada-agua=""
      aria-hidden
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  )
}

function amostra(nivel: Exclude<NivelDaAgua, 'seco'>): CSSProperties {
  const { fundo, traco } = CORES_DA_AGUA[nivel]
  return {
    width: 16,
    height: 12,
    flex: 'none',
    border: '1px solid rgba(0,0,0,.35)',
    background:
      nivel === 'alagavel' && traco
        ? `repeating-linear-gradient(135deg,${rgba(traco)} 0 1.5px,#efefef 1.5px 5px)`
        : `linear-gradient(${rgba(fundo)},${rgba(fundo)}),#efefef`,
  }
}

export function LegendaDaAgua({ areas, ligada, onAlternar }: { areas: AreaDeAgua[]; ligada: boolean; onAlternar: () => void }) {
  const niveis = areas.filter((a, i) => a.nivel !== 'seco' && areas.findIndex((b) => b.nivel === a.nivel) === i)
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
            <span key={a.nivel} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={amostra(a.nivel as Exclude<NivelDaAgua, 'seco'>)} />
              {a.rotulo}
            </span>
          ))
        : null}
    </button>
  )
}
