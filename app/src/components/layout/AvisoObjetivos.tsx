// Faixa abaixo da topbar quando chega uma carta de objetivo (mesmo visual do
// AvisoMural). Diz só o nome: o texto fica na ficha, atrás do olho.
import { useNavigate } from 'react-router-dom'
import { dispensarObjetivos, useAvisoObjetivos } from '../../data/aviso-objetivos'
import { heroPath } from '../../paths'

export function AvisoObjetivos() {
  const aviso = useAvisoObjetivos()
  const navigate = useNavigate()
  if (!aviso) return null
  return (
    <div className="aviso-mural" role="status" data-aviso-objetivos="">
      <span className="aviso-mural-ic" aria-hidden>
        🎯
      </span>
      <span className="aviso-mural-txt">
        O mestre te entregou um objetivo<b>{`: ${aviso.nomes.join(', ')}`}</b>
      </span>
      <button
        type="button"
        className="aviso-mural-ver"
        onClick={() => {
          navigate(`${heroPath(aviso.heroId, 'anotacoes')}&aba=objetivos`)
          dispensarObjetivos()
        }}
      >
        VER
      </button>
      <button type="button" className="aviso-mural-x" aria-label="Dispensar aviso de objetivo" onClick={dispensarObjetivos}>
        ×
      </button>
    </div>
  )
}
