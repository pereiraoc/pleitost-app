// Figura de ITEM (arma, tesouro, implemento, imbuição, armadura…) que AMPLIA ao
// clicar — mesmo idioma do RecursoThumb/RetratoAmpliavel: o clique na figura
// morre ali (`stopPropagation`: ela mora dentro de linhas clicáveis que equipam
// ou abrem o detalhe) e abre o Lightbox na versão CHEIA, com o 📌 MURAL do
// mestre (BotaoMural decide se aparece) e a legenda = nome real do item.
// Os call sites passam a URL que já usam (thumb em produção); a cheia sai dela.
import { useState, type HTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { Lightbox } from './Lightbox'

/** URL do thumb (`…/assets-thumb/<caminho>.<ext>.webp`) → URL da imagem cheia
 *  (`…/assets/<caminho>.<ext>`). Inverso de `thumbCopiedTo`; URL que não é de
 *  thumb (svg/gif, dev) volta intacta. */
export function urlCheiaDeThumb(url: string): string {
  if (!url.includes('/assets-thumb/') || !url.endsWith('.webp')) return url
  return url.replace('/assets-thumb/', '/assets/').slice(0, -'.webp'.length)
}

/** CLIQUE NA FIGURA AMPLIA — e morre ali. O `stopPropagation` não é enfeite:
 *  sem ele, o clique na miniatura TROCA O PLANO / abre o detalhe / equipa,
 *  porque ela mora dentro da linha clicável. */
export function useZoomDaFigura(big: string | null, alt: string) {
  const [aberta, setAberta] = useState(false)
  const abre = (e: ReactMouseEvent | ReactKeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (big) setAberta(true)
  }
  const props = big
    ? {
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': `Ampliar imagem de ${alt}`,
        onClick: abre,
        onKeyDown: (e: ReactKeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') abre(e)
        },
      }
    : { 'aria-hidden': true, onClick: (e: ReactMouseEvent) => { e.preventDefault(); e.stopPropagation() } }
  const portal: ReactNode = aberta && big ? <Lightbox src={big} alt={alt} onClose={() => setAberta(false)} mural={{ legenda: alt }} /> : null
  return { props, portal }
}

/** `<span>` ampliável. `src` = a imagem que o call site já mostra (thumb);
 *  sem ela vira um span comum (sem botão, sem engolir o clique da linha). */
export function FiguraZoom({
  src,
  nome,
  children,
  ...rest
}: { src: string | null | undefined; nome: string; children?: ReactNode } & Omit<HTMLAttributes<HTMLSpanElement>, 'onClick' | 'onKeyDown' | 'role' | 'tabIndex'>) {
  const zoom = useZoomDaFigura(src ? urlCheiaDeThumb(src) : null, nome)
  const { style, ...outros } = rest
  if (!src) {
    return (
      <span {...outros} style={style}>
        {children}
      </span>
    )
  }
  return (
    <span {...outros} {...zoom.props} style={{ ...style, cursor: 'zoom-in' }}>
      {children}
      {zoom.portal}
    </span>
  )
}
