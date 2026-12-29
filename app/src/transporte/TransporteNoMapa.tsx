// ABA TRANSPORTE DO ATLAS (2026-09-09) — a MESMA malha da ficha, mas desenhada
// sobre o mapa REAL de Porto Alegre: as linhas ligam as paradas nas posições
// que os marcadores do bloco ```leaflet``` declaram, por cima das áreas de
// bairro (map/MapaLocal). Pedido do mestre: "considerando realmente os lugares
// reais dentro de POA", com os bairros mantidos como no outro mapa.
//
// Nada de painel próprio: filtro, planejador, legenda e parada a parada vêm do
// MalhaPainel — este arquivo só troca o mapa esquemático pelo real.
import { useMemo, type CSSProperties } from 'react'
import { MalhaPainel, type ContextoMapaMalha } from './MalhaPainel'
import { MapaLocal, type CamadaMapa, type Leaflet } from '../map/MapaLocal'
import type { AreaDeAgua } from '../map/agua'
import { DASH, type LinhaMalha } from './malha'
import type { PosicaoReal } from './rotas'
import { encaixarNaGrade, esquemaNoMapa, trechoNoMapa } from './esquema-no-mapa'

/** Da escala em que os rótulos e pontos param de contra-escalar (o mapa real
 *  ganha detalhe ao aproximar; a linha, não deve engrossar). */
const ESCALA_ROTULO = 3
/** Escala de tela a partir da qual o ícone de cada parada entra (o mesmo
 *  limiar do nome do pino no MapaLocal). */
const ESCALA_PARADA = 0.85
/** Lado do quadrinho da grade do esquema, em unidades do mapa (~365 m). */
const CELULA = 8

export function TransporteNoMapa({ leaflet, agua }: { leaflet: Leaflet; agua?: AreaDeAgua[] }) {
  return <MalhaPainel mapa={(ctx) => <MapaDaMalha leaflet={leaflet} agua={agua} ctx={ctx} />} />
}

function MapaDaMalha({ leaflet, agua, ctx }: { leaflet: Leaflet; agua?: AreaDeAgua[]; ctx: ContextoMapaMalha }) {
  // Os dois conjuntos saem UMA vez por render: os predicados abaixo rodam por
  // marcador, e recalcular a malha inteira 100 vezes por render era caro.
  const paradas = useMemo(() => paradasDesenhadas(ctx), [ctx])
  const foco = useMemo(() => emFoco(ctx), [ctx])
  return (
    <MapaLocal
      leaflet={leaflet}
      agua={agua}
      altura="min(82vh, 900px)"
      // No mapa da malha os pinos são as PARADAS das linhas desenhadas (o gate
      // da nota esconderia todas no afastado). Afastado, 68 ícones viram um
      // borrão: só entram as paradas em foco, e o resto aparece ao aproximar —
      // quem marca a posição de todas é o ponto do SVG.
      marcadores={(m, { escalaTela }) =>
        paradas.has(m.nome) && (foco.has(m.nome) || escalaTela >= ESCALA_PARADA)
      }
      // o nome da parada só é obrigatório em quem está na rota/linha escolhida;
      // o resto ganha nome ao aproximar
      nomearMarcador={(m) => foco.has(m.nome)}
      // Com um campo do trajeto ARMADO (botão 🗺️ do planejador), o clique na
      // parada preenche aquele campo; sem armar, o mapa faz o de sempre —
      // abre o lugar nos DETALHES (pedido 2026-09-10).
      onMarker={(nome) => {
        if (!ctx.alvoMapa || !paradas.has(nome)) return false
        ctx.onParada(nome)
        return true
      }}
      overlay={(camada) => <LinhasNoMapa ctx={ctx} camada={camada} />}
    />
  )
}

/** Paradas que precisam de nome em qualquer zoom: as do trajeto escolhido e as
 *  da linha selecionada na legenda. */
function emFoco(ctx: ContextoMapaMalha): Set<string> {
  const out = new Set(ctx.destaque?.paradas ?? [])
  if (ctx.selecionada) {
    for (const p of ctx.malha.linhas.find((l) => l.id === ctx.selecionada)?.paradas ?? []) out.add(p)
  }
  return out
}

/** Paradas das linhas que estão no mapa (com posição real conhecida). */
function paradasDesenhadas(ctx: ContextoMapaMalha): Set<string> {
  const out = new Set<string>()
  for (const l of linhasNoMapa(ctx)) {
    for (const p of l.paradas) if (ctx.posicoes.has(p)) out.add(p)
  }
  return out
}

/** Linhas a desenhar: as do filtro, mais as bloqueadas quando pedido. */
function linhasNoMapa(ctx: ContextoMapaMalha): LinhaMalha[] {
  if (!ctx.bloqueadas?.size) return ctx.visiveis
  const dentro = new Set(ctx.visiveis.map((l) => l.id))
  return [...ctx.visiveis, ...ctx.malha.linhas.filter((l) => ctx.bloqueadas!.has(l.id) && !dentro.has(l.id))]
}

/** As linhas da malha por cima do mapa real. O viewBox é o próprio bounds do
 *  bloco (long × lat), então cada parada vai na coordenada que a nota declara —
 *  `preserveAspectRatio="none"` não distorce porque a imagem tem a mesma
 *  proporção do bounds. */
function LinhasNoMapa({ ctx, camada }: { ctx: ContextoMapaMalha; camada: CamadaMapa }) {
  const { latMax, longMax, escala } = camada
  const real = (nome: string): { x: number; y: number } | null => {
    const p: PosicaoReal | undefined = ctx.posicoes.get(nome)
    return p ? { x: p.long, y: latMax - p.lat } : null
  }
  const linhas = linhasNoMapa(ctx)
  const zoom = Math.min(escala, ESCALA_ROTULO)
  // A malha do jeito dos mapas de metrô sobre o mapa real (report 2026-09-10,
  // Paris de referência): cada estação no nó mais perto de uma grade fina
  // (esquema-no-mapa.ts) e cada trecho pelas arestas dela — quem passa pelos
  // mesmos quadrinhos corre em FEIXE, como no esquemático da aba Transporte.
  // O encaixe olha TODAS as linhas: a estação não troca de lugar quando o
  // filtro muda. Folga e largura encolhem com o zoom; a grade, não.
  const nos = useMemo(() => {
    const reais = new Map<string, { x: number; y: number }>()
    for (const l of ctx.malha.linhas) {
      if (l.fechada) continue
      for (const n of l.paradas) {
        const p = ctx.posicoes.get(n)
        if (p) reais.set(n, { x: p.long, y: latMax - p.lat })
      }
    }
    const nLinhas = (n: string) => ctx.malha.linhas.filter((l) => !l.fechada && l.paradas.includes(n)).length
    return encaixarNaGrade(reais, nLinhas, CELULA)
  }, [ctx.malha, ctx.posicoes, latMax])
  const esquema = useMemo(
    () => esquemaNoMapa(ctx.malha, linhas, nos, { celula: CELULA, folga: 7 / zoom, raio: CELULA * 0.9 }),
    [ctx.malha, linhas, nos, zoom],
  )
  const ponto = (nome: string): { x: number; y: number } | null => esquema.estacoes.get(nome) ?? real(nome)
  const traço = (l: LinhaMalha): { d: string } => ({ d: esquema.tracos.get(l.id)?.d ?? '' })
  // Paradas em destaque ganham anel; A/B marcam as pontas do trajeto.
  const emDestaque = new Set(ctx.destaque?.paradas ?? [])
  const daSelecionada = new Set(
    ctx.selecionada ? (linhas.find((l) => l.id === ctx.selecionada)?.paradas ?? []) : [],
  )
  const ponta = (nome: string) =>
    ctx.destaque?.origem === nome ? 'A' : ctx.destaque?.destino === nome ? 'B' : null
  const r = Math.max(2.5, 7 / Math.min(escala, ESCALA_ROTULO))
  const halo: CSSProperties = {
    paintOrder: 'stroke',
    stroke: 'rgba(255,255,255,.9)',
    strokeWidth: 4 / Math.min(escala, ESCALA_ROTULO),
    strokeLinejoin: 'round',
  }
  return (
    <svg
      data-malha-no-mapa=""
      viewBox={`0 0 ${longMax} ${latMax}`}
      preserveAspectRatio="none"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      {linhas.map((l) => {
        const { d } = traço(l)
        if (!d) return null
        const naRota = ctx.destaque ? ctx.destaque.linhas.includes(l.id) : null
        const semAcesso = ctx.bloqueadas?.has(l.id) ?? false
        const apagada = naRota === null ? ctx.selecionada !== null && ctx.selecionada !== l.id : !naRota
        // com trajeto, a linha vira fundo: quem acende é o TRECHO percorrido
        const temTrecho = !!ctx.destaque?.pernas?.some((pe) => pe.linha === l.id)
        const grossa = naRota === null ? ctx.selecionada === l.id : naRota && !temTrecho
        const largura = (grossa ? l.largura + 2 : l.largura) / Math.min(escala, ESCALA_ROTULO)
        return (
          <path
            key={l.id}
            data-linha={l.id}
            data-na-rota={naRota ? '' : undefined}
            data-sem-acesso={semAcesso ? '' : undefined}
            d={d}
            fill="none"
            // cor CRUA da nota: a imagem do mapa é papel claro nos dois temas
            stroke={l.cor}
            strokeWidth={largura}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={
              DASH[l.traco]
                ? DASH[l.traco]!
                    .split(' ')
                    .map((n) => Number(n) / Math.min(escala, ESCALA_ROTULO))
                    .join(' ')
                : undefined
            }
            opacity={apagada ? 0.15 : temTrecho ? 0.3 : semAcesso ? 0.45 : 0.95}
          >
            <title>{l.nome}</title>
          </path>
        )
      })}
      {/* o pedaço percorrido de cada perna, por cima da linha apagada */}
      {(ctx.destaque?.pernas ?? []).map((pe, k) => {
        const t = esquema.tracos.get(pe.linha)
        const linha = linhas.find((l) => l.id === pe.linha)
        const d = t ? trechoNoMapa(t, pe.de, pe.ate, CELULA * 0.9) : ''
        if (!d || !linha) return null
        return (
          <path
            key={`trecho:${k}:${pe.linha}`}
            data-trecho-rota={pe.linha}
            d={d}
            fill="none"
            stroke={linha.cor}
            strokeWidth={(linha.largura + 2) / zoom}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={
              DASH[linha.traco]
                ? DASH[linha.traco]!.split(' ').map((n) => Number(n) / zoom).join(' ')
                : undefined
            }
          />
        )
      })}
      {/* aproximado, o pino do mapa (posição real) aparece: um fio liga a
          estação do desenho a ele — a grade move a estação poucos metros */}
      {escala >= ESCALA_PARADA * 2
        ? [...paradasDesenhadas(ctx)].map((nome) => {
            const p = ponto(nome)
            const q = real(nome)
            if (!p || !q || Math.hypot(p.x - q.x, p.y - q.y) < 1) return null
            return (
              <line
                key={`f:${nome}`}
                data-fio={nome}
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke="#3a3a3a"
                strokeWidth={0.8 / zoom}
                strokeDasharray={`${2 / zoom} ${2 / zoom}`}
                opacity={0.7}
              />
            )
          })
        : null}
      {[...paradasDesenhadas(ctx)]
        .filter((nome) => !emDestaque.has(nome) && !daSelecionada.has(nome))
        .map((nome) => {
          const p = ponto(nome)
          if (!p) return null
          // em unidades da FONTE: o ponto encolhe junto com o mapa, então
          // afastado ele só marca o lugar e não vira mancha
          return (
            <circle
              key={`p:${nome}`}
              data-parada-ponto={nome}
              cx={p.x}
              cy={p.y}
              r={3.2}
              fill="#fff"
              stroke="#3a3a3a"
              strokeWidth={1.4}
              opacity={0.9}
            />
          )
        })}
      {[...emDestaque, ...daSelecionada].map((nome) => {
        const p = ponto(nome)
        if (!p) return null
        const letra = ponta(nome)
        return (
          <g key={nome} data-parada={nome} data-ponta={letra ?? undefined}>
            {letra ? (
              <>
                <circle cx={p.x} cy={p.y} r={r * 1.7} fill="#191919" opacity={0.92} />
                <text
                  x={p.x}
                  y={p.y + r * 0.65}
                  fontSize={r * 1.9}
                  fontWeight={800}
                  fill="#fff"
                  textAnchor="middle"
                  fontFamily="var(--mono)"
                >
                  {letra}
                </text>
              </>
            ) : (
              <circle cx={p.x} cy={p.y} r={r} fill="#fff" stroke="#191919" strokeWidth={r / 2.5} />
            )}
          </g>
        )
      })}
      {/* nome da parada da rota/linha escolhida — no mapa real o pino já traz o
          nome, então isto só reforça quem está em destaque */}
      {escala >= ESCALA_ROTULO
        ? null
        : [...emDestaque].map((nome) => {
            const p = ponto(nome)
            if (!p || ponta(nome)) return null
            return (
              <text
                key={`r:${nome}`}
                x={p.x + r * 1.4}
                y={p.y - r}
                fontSize={r * 1.6}
                fontWeight={700}
                fill="#191919"
                fontFamily="var(--mono)"
                style={halo}
              >
                {nome}
              </text>
            )
          })}
    </svg>
  )
}
