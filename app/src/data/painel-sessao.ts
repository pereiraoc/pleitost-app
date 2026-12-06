// CANAL PEQUENO entre quem quer ABRIR a aba MURAL da sidebar de sessão (o aviso
// global do topo) e quem tem o estado de aba (RightSidebar: SESSÃO|DETALHES;
// SessaoPage: INICIATIVA|MURAL|…). Sem evento em `window`: um store de módulo
// com um PEDIDO pendente que cada dono consome na sua vez, mais a flag de
// "o painel está visível" (mobile: drawer aberto; desktop: não colapsado) —
// o mural só conta como VISTO se alguém pode vê-lo de fato.
import { useSyncExternalStore } from 'react'

interface Estado {
  /** aba da SessaoPage pedida de fora (consumida pela SessaoPage). */
  abaPedida: string | null
  /** o RightSidebar deve focar a face SESSÃO (consumido por ele). */
  focarSessao: boolean
  /** o painel direito está visível pro usuário. */
  visivel: boolean
  /** contador: AppShell abre o drawer/expande o painel a cada pedido novo. */
  pedidos: number
}

let estado: Estado = { abaPedida: null, focarSessao: false, visivel: true, pedidos: 0 }
const ouvintes = new Set<() => void>()
const set = (p: Partial<Estado>) => {
  estado = { ...estado, ...p }
  ouvintes.forEach((f) => f())
}
const assinar = (f: () => void) => {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}
const usar = <T,>(sel: (e: Estado) => T): T => useSyncExternalStore(assinar, () => sel(estado), () => sel(estado))

/** Pede pra abrir SESSÃO › MURAL (abre o painel, foca a face, troca a aba). */
export function pedirAbaMural(): void {
  set({ abaPedida: 'mural', focarSessao: true, pedidos: estado.pedidos + 1 })
}
export const consumirAbaPedida = (): void => set({ abaPedida: null })
export const consumirFocarSessao = (): void => set({ focarSessao: false })
export const setPainelVisivel = (v: boolean): void => {
  if (estado.visivel !== v) set({ visivel: v })
}
export const useAbaPedida = (): string | null => usar((e) => e.abaPedida)
export const useFocarSessao = (): boolean => usar((e) => e.focarSessao)
export const usePainelVisivel = (): boolean => usar((e) => e.visivel)
export const usePedidosPainel = (): number => usar((e) => e.pedidos)
export function __resetPainelSessaoForTests(): void {
  estado = { abaPedida: null, focarSessao: false, visivel: true, pedidos: 0 }
  ouvintes.forEach((f) => f())
}
