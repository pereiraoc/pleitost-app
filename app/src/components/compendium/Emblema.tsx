import type { CSSProperties } from 'react'
import { useAssetIndex } from '../../data/assets'
import { cssUrl, emblemaDe, emblemaUrl } from '../../data/emblemas'
import type { AssetEntry } from '../../data/types'

// Desenho do lugar (branco sobre transparente) pintado com a COR DO TEMA:
// é máscara CSS + `background`, então o mesmo arquivo serve em qualquer tema.
export function EmblemaImg({
  entry,
  nome,
  tamanho,
  cor = 'var(--accent)',
  style,
}: {
  entry: AssetEntry
  nome: string
  tamanho: number
  cor?: string
  style?: CSSProperties
}) {
  const url = cssUrl(emblemaUrl(entry, tamanho <= 64))
  return (
    <span
      role="img"
      aria-label={`Emblema: ${nome}`}
      data-emblema={nome}
      style={{
        display: 'inline-block',
        flex: 'none',
        width: tamanho,
        height: tamanho,
        background: cor,
        WebkitMaskImage: url,
        maskImage: url,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        ...style,
      }}
    />
  )
}

/** Desenho de um lugar pelo nome; nada se o lugar não tem. */
export function Emblema({ nome, tamanho, cor, style }: { nome: string; tamanho: number; cor?: string; style?: CSSProperties }) {
  const index = useAssetIndex()
  const entry = emblemaDe(index, nome)
  if (!entry) return null
  return <EmblemaImg entry={entry} nome={nome} tamanho={tamanho} cor={cor} style={style} />
}
