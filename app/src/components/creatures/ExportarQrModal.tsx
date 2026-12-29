// EXPORTAR HERÓI EM QR CODE — mostra as partes de hero-qr.ts em rodízio. Quem
// importa aponta a câmera e espera: a ordem não importa.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import qrcode from 'qrcode-generator'
import { partesDoHeroi } from '../../data/hero-qr'
import { activeWorld } from '../../data/world'
import { fecharStyle, overlayStyle, panelStyle } from './modal-estilo'

/** Tempo de cada parte na tela: dá para a câmera focar sem alongar a volta. */
const TROCA_MS = 350

function desenho(texto: string): { d: string; lado: number } {
  const qr = qrcode(0, 'L')
  qr.addData(texto, 'Alphanumeric')
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`
  return { d, lado: n + 8 }
}

export function ExportarQrModal({
  nome,
  frontmatter,
  onClose,
}: {
  nome: string
  frontmatter: Record<string, unknown>
  onClose: () => void
}) {
  const [partes, setPartes] = useState<string[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [i, setI] = useState(0)

  useEffect(() => {
    let vivo = true
    partesDoHeroi({ nome, mundo: activeWorld(), frontmatter }).then(
      (p) => vivo && setPartes(p),
      (e: unknown) => vivo && setErro(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      vivo = false
    }
  }, [nome, frontmatter])

  const total = partes.length
  useEffect(() => {
    if (total < 2) return
    const t = setInterval(() => setI((n) => (n + 1) % total), TROCA_MS)
    return () => clearInterval(t)
  }, [total])

  const desenhos = useMemo(() => partes.map(desenho), [partes])
  const atual = desenhos[i % Math.max(1, total)]

  // portal: o modal nasce do card, que abre a ficha ao clique e recorta o que passa dele
  return createPortal(
    <div style={overlayStyle} onClick={(e) => { e.stopPropagation(); onClose() }} onKeyDown={(e) => e.stopPropagation()}>
      <div role="dialog" aria-label={`QR code de ${nome}`} style={{ ...panelStyle, maxHeight: '94vh' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontWeight: 700, fontSize: 15, flex: 1 }}>{nome}</span>
          <button type="button" aria-label="Fechar" onClick={onClose} style={fecharStyle}>
            ✕
          </button>
        </div>
        {erro ? (
          <div role="alert" style={{ color: 'var(--red)', fontSize: 12.5 }}>
            {erro}
          </div>
        ) : atual ? (
          <svg
            role="img"
            aria-label={total > 1 ? `QR code, ${total} partes em rodízio` : 'QR code'}
            viewBox={`0 0 ${atual.lado} ${atual.lado}`}
            shapeRendering="crispEdges"
            style={{ width: 'min(100%, 62vh)', alignSelf: 'center', background: '#fff' }}
          >
            <path d={atual.d} fill="#000" />
          </svg>
        ) : (
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>Montando o QR code…</div>
        )}
        <div style={{ color: 'var(--muted)', fontSize: 12.5, lineHeight: 1.5 }}>
          No outro aparelho: <b>Importar Herói › Ler QR code</b>.
          {total > 1 ? ' O código muda sozinho; é só manter a câmera apontada.' : ''} Leva as escolhas da ficha e os
          itens. Marcas, anotações, grupo e estado de combate não vão.
        </div>
      </div>
    </div>,
    document.body,
  )
}
