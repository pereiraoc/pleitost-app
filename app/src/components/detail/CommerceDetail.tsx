// COMÉRCIO do local na sidebar DETALHES (#89) — reusa a ComercioTab da ficha de
// Localização (rolagem/travar/compra), com o comprador default = herói
// SELECIONADO (#86). Comprar debita o ouro do herói e some do estoque.
// Passa pelo MESMO gate da ficha (comercio-gate): antes este caminho furava —
// qualquer um abria a loja de qualquer lugar pela sidebar.
import { useDoc } from '../../data/useDoc'
import { useSelectedCreature } from '../../data/selected-creature-store'
import { useComercioLiberado } from '../../data/comercio-gate'
import { ComercioFechado, ComercioTab } from '../compendium/LocationSheet'

export function CommerceDetail({ id }: { id: string }) {
  const { doc } = useDoc(id)
  const selected = useSelectedCreature()
  const liberado = useComercioLiberado(id)
  if (!doc) return <div className="loading">Carregando…</div>
  if (!liberado) return <ComercioFechado />
  return <ComercioTab doc={doc} defaultHeroId={selected ?? undefined} />
}
