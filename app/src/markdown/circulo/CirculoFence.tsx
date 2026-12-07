// Fence do Círculo das Essências em CONSULTA (compêndio): cada essência abre a
// própria nota nos DETALHES (sem sidebar, navega).
import { useNavigate } from 'react-router-dom'
import { useCatalog } from '../../data/CatalogContext'
import { useDetail } from '../../data/detail-context'
import { docPath } from '../../paths'
import { CirculoConsulta } from '../../components/ficha/RodaEssencias'

export function CirculoFence() {
  const catalog = useCatalog()
  const detail = useDetail()
  const navigate = useNavigate()
  const abrir = (nome: string) => {
    const r = catalog.resolve(nome)
    if (r.kind !== 'doc') return
    if (detail) detail.open({ kind: 'doc', id: r.id })
    else void navigate(docPath(r.id))
  }
  return <CirculoConsulta onOpen={abrir} />
}
