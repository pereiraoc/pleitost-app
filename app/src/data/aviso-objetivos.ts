// Aviso "o mestre te entregou um objetivo": quem recebe (LiveSessionBridge)
// anuncia aqui e a faixa da topbar (AvisoObjetivos) mostra até ver ou dispensar.
import { useSyncExternalStore } from 'react'

export interface AvisoDeObjetivos {
  heroId: string
  nomes: string[]
}
let aviso: AvisoDeObjetivos | null = null
const ouvintes = new Set<() => void>()

function trocar(novo: AvisoDeObjetivos | null): void {
  aviso = novo
  for (const o of ouvintes) o()
}
export function avisarObjetivos(heroId: string, nomes: string[]): void {
  trocar({ heroId, nomes: aviso?.heroId === heroId ? [...aviso.nomes, ...nomes] : nomes })
}
export function dispensarObjetivos(): void {
  trocar(null)
}
export function useAvisoObjetivos(): AvisoDeObjetivos | null {
  return useSyncExternalStore(
    (cb) => {
      ouvintes.add(cb)
      return () => void ouvintes.delete(cb)
    },
    () => aviso,
  )
}
