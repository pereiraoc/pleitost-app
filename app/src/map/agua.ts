// ÁGUA NO MAPA DA CIDADE — onde a enchente ficou. A nota da cidade declara no FM
// `Alagamento`: cada área tem o nível e OU o `Bairro` (a mancha de cor inteira
// dele no mapa) OU um `Contorno` ("lat long" de cada ponto, nas coordenadas do
// bloco ```leaflet```; "/" separa um pedaço do outro, como as ilhas do Delta). Nada de lugar fixo no código.
import type { IndiceBairros } from './bairros-cor'

export type NivelDaAgua = 'submerso' | 'pantano' | 'alagavel'

export interface AreaDeAgua {
  nome: string
  nivel: NivelDaAgua
  /** Rótulo do nível como a nota escreveu (legenda). */
  rotulo: string
  bairro: string | null
  /** Um ou mais polígonos. */
  contornos: { lat: number; long: number }[][]
}

/** Cor de cada nível, [r, g, b, a]; a segunda é a da onda/listra. */
export const CORES_DA_AGUA: Record<NivelDaAgua, { fundo: RGBA; traco: RGBA }> = {
  submerso: { fundo: [38, 112, 180, 215], traco: [214, 236, 250, 200] },
  pantano: { fundo: [70, 128, 74, 150], traco: [206, 226, 120, 180] },
  alagavel: { fundo: [36, 104, 168, 20], traco: [36, 104, 168, 95] },
}
type RGBA = readonly [number, number, number, number]

function texto(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function nivelDe(rotulo: string): NivelDaAgua {
  const n = rotulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (n.startsWith('alagavel')) return 'alagavel'
  return n.startsWith('pantano') ? 'pantano' : 'submerso'
}

export function areasDeAgua(fm: Record<string, unknown> | undefined): AreaDeAgua[] {
  const raw = fm?.['Alagamento']
  if (!Array.isArray(raw)) return []
  const out: AreaDeAgua[] = []
  for (const a of raw as Record<string, unknown>[]) {
    const nome = texto(a?.['Área'])
    const rotulo = texto(a?.['Nível'])
    const bairro = texto(a?.['Bairro']).replace(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/, '$1') || null
    const contornos: AreaDeAgua['contornos'] = [[]]
    for (const p of Array.isArray(a?.['Contorno']) ? (a['Contorno'] as unknown[]) : []) {
      const [lat, long] = String(p).trim().split(/\s+/).map(Number)
      if (p === '/') contornos.push([])
      else if (Number.isFinite(lat) && Number.isFinite(long)) contornos.at(-1)!.push({ lat: lat!, long: long! })
    }
    const pedacos = contornos.filter((c) => c.length > 2)
    if (nome && rotulo && (bairro || pedacos.length)) out.push({ nome, nivel: nivelDe(rotulo), rotulo, bairro, contornos: pedacos })
  }
  return out
}

/** Onda (submerso/pântano) ou listra (alagável) no px. */
function ehTraco(nivel: NivelDaAgua, x: number, y: number): boolean {
  if (nivel === 'alagavel') return (x + y) % 9 < 2
  return (y + Math.round(1.6 * Math.sin(x / 2.6))) % 9 === 0 && Math.floor(x / 13 + Math.floor(y / 9) * 0.5) % 2 === 0
}

/** Um teste "o px está na área?" por área, em px da imagem. */
function dentro(area: AreaDeAgua, idx: IndiceBairros, latMax: number, longMax: number): (x: number, y: number) => boolean {
  if (area.bairro) {
    const i = idx.areas.findIndex((a) => a.nome === area.bairro)
    const eh = (x: number, y: number) => x >= 0 && y >= 0 && x < idx.largura && y < idx.altura && idx.indice[y * idx.largura + x] === i
    // o traço da margem não tem a cor do bairro: entra o px sem dono colado na mancha
    return (x, y) =>
      i >= 0 && (eh(x, y) || (idx.indice[y * idx.largura + x] === -1 && [1, 2].some((r) => eh(x - r, y) || eh(x + r, y) || eh(x, y - r) || eh(x, y + r))))
  }
  const pedacos = area.contornos.map((c) => {
    const pts = c.map((p) => [(p.long / longMax) * idx.largura, (1 - p.lat / latMax) * idx.altura] as const)
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    return { pts, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
  })
  return (x, y) =>
    pedacos.some(({ pts, x0, x1, y0, y1 }) => {
      if (x < x0 || x > x1 || y < y0 || y > y1) return false
      let d = false
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]!
        const [xj, yj] = pts[j]!
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d
      }
      return d
    })
}

/** RGBA da camada inteira, do tamanho da imagem do mapa. */
export function pintarAgua(areas: readonly AreaDeAgua[], idx: IndiceBairros, latMax: number, longMax: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(idx.largura * idx.altura * 4)
  for (const area of areas) {
    const em = dentro(area, idx, latMax, longMax)
    const { fundo, traco } = CORES_DA_AGUA[area.nivel]
    for (let y = 0, i = 0; y < idx.altura; y++) {
      for (let x = 0; x < idx.largura; x++, i += 4) {
        if (em(x, y)) out.set(ehTraco(area.nivel, x, y) ? traco : fundo, i)
      }
    }
  }
  return out
}
