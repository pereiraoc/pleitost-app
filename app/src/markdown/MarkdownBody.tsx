import { useMemo } from 'react'
import { reskinDescricao } from '../data/reskin'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from 'react-router-dom'
import { interpolarFormulas, type FormulaCtx } from '../interativa/formulas'
import { useCatalog } from '../data/CatalogContext'
import type { VaultDoc } from '../data/types'
import { VaultImage } from '../components/compendium/VaultImage'
import { DetailLink } from '../components/DetailLink'
import { FENCES, FenceFallback } from './fence-registry'
import { trocarSvgDoCiclo } from './circulo/ciclo-svg'
import { remarkCallouts } from './remark-callouts'
import { remarkSoftBreaks } from './remark-soft-breaks'
import { remarkInlineDataview } from './remark-inline-dataview'
import { remarkReskinText } from './remark-reskin-text'
import { remarkWikilinks } from './remark-wikilinks'
import { linkAcaoForEntry, linkIconForEntry } from './link-icon'
import { acaoTipo } from '../components/acao-custo'
import { ACAO_NO_LINK, AcaoIcone } from '../components/AcaoIcone'
import { useSettings } from '../settings'
import { remarkLiftNoteEmbeds } from './remark-note-embeds'
import { useRefInterna } from './ref-interna'
import { stripComments } from './strip-comments'
import { stripPrintArtifacts, stripTagLines } from './strip-print-artifacts'
import { stripContextoOculto } from './strip-oculto'
import { truncarCorpoEmDesenvolvimento } from './em-desenvolvimento'
import { stripLeadingTitle } from './strip-leading-title'
import {
  FOLDER_NOTE_SUPPRESSED_FENCES,
  normalizeNoteEmbeds,
  remarkStripFences,
} from './folder-note-body'
import { NoteTransclusion, TransclusionScope } from './NoteTransclusion'

/** Contexto de render do corpo. 'folder-note' (#275): o corpo da nota-da-pasta
 *  genérica — suprime os fences da listagem (a grade já é a lista).
 *  'sem-embeds' (2026-10-02): corpo de regra embutido em outra tela (passo de
 *  magias do wizard) — as transclusões de nota somem; o resto renderiza. */
export type MarkdownContext = 'folder-note' | 'sem-embeds'

export function MarkdownBody({
  doc,
  hideLeadingTitle,
  context,
  heroTarget,
  formulaCtx,
}: {
  doc: VaultDoc
  hideLeadingTitle?: boolean
  /** #466: fórmulas da prosa ("1d6×potência") com os valores do herói —
   *  só quando o corpo é aberto a partir da ficha. */
  formulaCtx?: FormulaCtx
  /** Contexto de render — liga supressões específicas (ex.: dataview na folder-note). */
  context?: MarkdownContext
  /** Alvo da imagem-herói (FM Imagem) já exibida FORA do corpo — o embed dela no
   *  corpo é suprimido pra não duplicar (ex.: nota de Classe). */
  heroTarget?: string
}) {
  const catalog = useCatalog()
  const { linkIcons, mestre } = useSettings()
  // `[[#Âncora]]`: quem sabe abrir é a tela (a aventura). Sem handler, texto.
  const refInterna = useRefInterna()
  const body = useMemo(() => {
    // Traços Elementais em desenvolvimento: corta o corpo na barra horizontal
    // (ver em-desenvolvimento.ts — temporário).
    // #538: mundo com corpo próprio pra esta nota (reskin.descricoes) —
    // substitui o display; Sistema/ segue byte-idêntico na vault.
    const corpoFonte = reskinDescricao(doc.basename) ?? doc.body
    const stripped = truncarCorpoEmDesenvolvimento(
      doc,
      stripTagLines(stripPrintArtifacts(stripComments(corpoFonte))),
    )
    // Seção "Contexto Oculto" (segredo de campanha, convenção da vault) só
    // aparece em Modo Mestre — report 2026-08-29.
    const publico = mestre ? stripped : stripContextoOculto(stripped)
    const titled = hideLeadingTitle ? stripLeadingTitle(publico, doc.basename ?? '') : publico
    // #275: colapsa a `#subpath` das transclusões de nota ANTES do parse (senão
    // o inline code da seção fragmenta o embed e nada casa).
    // #466: valores do herói nas fórmulas (depois do reskin, antes do parse).
    const comFormulas = formulaCtx ? interpolarFormulas(titled, formulaCtx).texto : titled
    return normalizeNoteEmbeds(trocarSvgDoCiclo(doc, comFormulas))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.body, doc.basename, hideLeadingTitle, mestre, formulaCtx?.potencia, formulaCtx?.mod])

  const plugins = useMemo(
    () => [
      remarkGfm,
      // ordem importa: `= this.x` substitui antes dos wikilinks linkificarem
      () => remarkInlineDataview(doc),
      () =>
        remarkWikilinks({
          resolve: catalog.resolve,
          // #303: ícones supercharged nos links (toggle do CONFIG, default on).
          iconFor: linkIcons ? (id) => linkIconForEntry(catalog.entryById.get(id)) : undefined,
          // custo de ação no lugar do emoji: glifo <AcaoIcone> (acao-custo.ts)
          acaoFor: linkIcons ? (id) => linkAcaoForEntry(catalog.entryById.get(id)) : undefined,
        }),
      // #519: cascata de termos do mundo na prosa (depois dos wikilinks —
      // labels já saem reskinados de lá; aqui é o texto solto).
      remarkReskinText,
      // eleva as transclusões de nota a blocos (evita <div> aninhado em <p>)
      remarkLiftNoteEmbeds,
      // #275: no contexto folder-note, a grade da pasta já é a listagem —
      // suprime os fences da query pra não duplicar como tabela/pre.
      ...(context === 'folder-note'
        ? [() => remarkStripFences(FOLDER_NOTE_SUPPRESSED_FENCES)]
        : []),
      remarkCallouts,
      // quebra simples = <br>, como o Obsidian sem "Strict line breaks" (2026-09-07)
      remarkSoftBreaks,
    ],
    [doc, catalog, context, linkIcons],
  )

  const components = useMemo<Components>(
    () =>
      ({
        // #275: nó custom emitido pelo remark-wikilinks pra transclusão de nota.
        // Não é uma tag HTML — o cast (fora do tipo Components) o inclui no mapa.
        // #282: na folder-note, NÃO embute o preview (a nota-alvo já aparece como
        // card na listagem abaixo — ex.: Armaduras/Sem·Leve·Pesada); some.
        'note-embed': context === 'folder-note' || context === 'sem-embeds' ? () => null : NoteTransclusion,
        'ref-interna': (props: Record<string, unknown>) => {
          const alvo = String(props['data-alvo'] ?? '')
          const label = String(props['data-label'] ?? alvo)
          return <>{refInterna?.(alvo, label) ?? label}</>
        },
        a(props) {
        const { href, children } = props
        // #303: o remark-wikilinks põe o emoji supercharged em data-link-icon;
        // este override PRECISA repassá-lo (antes só passava href/children, então
        // o ícone se perdia e o ::before nunca disparava).
        const rawIcon = (props as Record<string, unknown>)['data-link-icon']
        const icon = typeof rawIcon === 'string' ? rawIcon : undefined
        // custo de ação (data-link-acao do remark-wikilinks) → glifo no lugar do emoji
        const acao = acaoTipo((props as Record<string, unknown>)['data-link-acao'])
        // #88: links de doc abrem nos DETALHES da sidebar (se houver); demais
        // internos roteiam pela SPA; externos abrem em nova aba.
        if (href?.startsWith('/doc/'))
          return (
            <DetailLink to={href} dataLinkIcon={icon} acao={acao}>
              {children}
            </DetailLink>
          )
        if (href?.startsWith('/'))
          return (
            <Link to={href} data-link-icon={icon || undefined}>
              {acao ? <AcaoIcone tipo={acao} style={ACAO_NO_LINK} /> : null}
              {children}
            </Link>
          )
        return (
          <a href={href} target="_blank" rel="noreferrer" data-link-icon={icon || undefined}>
            {children}
          </a>
        )
      },
      img({ src, alt, width, ...rest }) {
        // embeds ![[...]] chegam com URL vault: do remark-wikilinks
        if (typeof src === 'string' && src.startsWith('vault:')) {
          const target = decodeURIComponent(src.slice('vault:'.length))
          // dedup: a imagem-herói (FM) já é exibida fora do corpo (ex.: Classe).
          if (heroTarget && target === heroTarget) return null
          const w =
            typeof width === 'number'
              ? width
              : typeof width === 'string' && /^\d+$/.test(width)
                ? Number(width)
                : undefined
          return <VaultImage target={target} width={w} zoom />
        }
        return <img src={src} alt={alt} {...rest} />
      },
      // #284: tabela do markdown (ex.: "Características de Classe") rola de lado
      // no mobile — embrulha num wrapper com overflow-x.
      table({ children }) {
        return (
          <div className="table-scroll">
            <table className="doc-table">{children}</table>
          </div>
        )
      },
      // fences renderizam via registro; o <pre> padrão sai do caminho
      pre({ children }) {
        return <>{children}</>
      },
      code({ className, children }) {
        const lang = /language-([\w-]+)/.exec(className ?? '')?.[1]
        // #277: fence VAZIO (ex.: ```autosheet-rules``` no fim de várias notas)
        // chega com children `undefined` → `String(undefined)` era "undefined" e
        // vazava como texto. Trata nulo como string vazia.
        const code = (children == null ? '' : String(children)).replace(/\n$/, '')
        if (lang) {
          const Fence = FENCES[lang] ?? FenceFallback
          return <Fence lang={lang} code={code} doc={doc} />
        }
        // bloco sem lang (perdeu o <pre> acima) vs code inline
        if (code.includes('\n')) {
          return (
            <pre>
              <code>{code}</code>
            </pre>
          )
        }
        return <code>{children}</code>
        },
      }) as Components,
    [doc, context, heroTarget, refInterna],
  )

  return (
    // #275: empilha o id deste doc na cadeia de transclusão — as NoteTransclusion
    // filhas usam pra detectar ciclo (nota que embute a si mesma).
    <TransclusionScope id={doc.id}>
      <ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={vaultUrlTransform}>
        {body}
      </ReactMarkdown>
    </TransclusionScope>
  )
}

/** O sanitizador default do react-markdown v10 esvazia URLs de protocolo fora
 *  da lista segura (http/mailto/…) ANTES dos overrides de componente — e os
 *  embeds de imagem do remark-wikilinks usam o esquema interno `vault:` (o
 *  <img> override resolve contra assets.json). Preserva `vault:`; o resto
 *  segue no default. */
function vaultUrlTransform(url: string): string {
  return url.startsWith('vault:') ? url : defaultUrlTransform(url)
}
