// GATE DO COMÉRCIO (F7 #347 + loja da mesa, 2026-12) — quem pode abrir a loja
// de um lugar. Fonte ÚNICA pra ficha de Localização (abas Comércio/Serviços),
// a sidebar DETALHES (LocalDetail "Ver comércio" e CommerceDetail) e o mural:
//  - Modo Mestre sempre pode;
//  - grupo PARADO no lugar — trilhas do aparelho E a da sala viva
//    (state.exploracao), com o lugar resolvido como a exploração resolve
//    (célula do mapa OU hex carimbado: group-store.localIdDaParada);
//  - ponto de interesse sem loja própria mostra a loja de quem o contém: vale
//    estar em qualquer lugar que mostra essa loja (o bairro ou um ponto dele);
//  - loja que o MESTRE mostrou no mural (decisão explícita dele) abre pros
//    jogadores mesmo fora do lugar.
import { useCallback, useMemo } from 'react'
import { useCatalog } from './CatalogContext'
import { useDocs } from './useDoc'
import { useSettings } from '../settings'
import { localTypeOfDoc } from './commerce'
import { LOCALIZACAO_TYPE, buildAtlasIndex } from './atlas-nav'
import { podeComerciar, useGroupStoreVersion } from './group-store'
import { useHexMap } from './useHexMap'
import { MAPA_MUNDO_ID } from './seed-hexmaps'
import { useLiveSelector } from './session-repo/live-session'
import type { MuralItem } from './session-repo/contract'

/** Motivo da aba/ação de comércio desabilitada (title do botão). */
export const COMERCIO_DISABLED_NOTE =
  'O comércio abre quando o grupo está PARADO neste local (parada atual da exploração) ou quando o mestre mostra a loja no mural. O Modo Mestre sempre pode.'

/** Lugar DONO da loja que `id` mostra: o próprio, se tem comércio; senão o
 *  ancestral mais próximo (Geolocalização) que tem. null = nenhum. Corta ciclo. */
export function lojaDoLugar(
  id: string,
  parentOf: ReadonlyMap<string, string>,
  temLoja: (id: string) => boolean,
): string | null {
  const visto = new Set<string>()
  let cur: string | undefined = id
  while (cur && !visto.has(cur)) {
    if (temLoja(cur)) return cur
    visto.add(cur)
    cur = parentOf.get(cur)
  }
  return null
}

/** A loja de `docId` está no mural da sessão (item tipo 'loja'). */
export function lojaNoMural(mural: readonly MuralItem[] | null | undefined, docId: string): boolean {
  return (mural ?? []).some((m) => m.tipo === 'loja' && m.docId === docId)
}

/** `lojaDe(id)` sobre o Atlas carregado (todas as Localizações, cacheadas
 *  pelo useDocs como no breadcrumb). Enquanto carrega: só o lugar exato. */
export function useLojaDoLugar(): (id: string) => string | null {
  const catalog = useCatalog()
  const ids = useMemo(() => (catalog.docsByType.get(LOCALIZACAO_TYPE) ?? []).map((e) => e.id), [catalog])
  const docs = useDocs(ids)
  return useMemo(() => {
    if (!docs) return () => null
    const { parentOf } = buildAtlasIndex(docs.values(), catalog)
    const temLoja = (id: string) => {
      const d = docs.get(id)
      return !!d && localTypeOfDoc(d) != null
    }
    return (id: string) => lojaDoLugar(id, parentOf, temLoja)
  }, [docs, catalog])
}

/** Pode abrir o comércio (loja/serviços) do lugar `docId` agora? */
export function useComercioLiberado(docId: string): boolean {
  const { mestre } = useSettings()
  const groupVersion = useGroupStoreVersion()
  const cells = useHexMap(MAPA_MUNDO_ID).cells
  const exploracao = useLiveSelector(useCallback((l) => l?.state?.exploracao ?? null, []))
  const mural = useLiveSelector(useCallback((l) => l?.state?.mural, []))
  const lojaDe = useLojaDoLugar()
  return useMemo(() => {
    if (mestre) return true
    const dono = lojaDe(docId)
    if (lojaNoMural(mural, docId) || (!!dono && lojaNoMural(mural, dono))) return true
    return podeComerciar(docId, { extras: exploracao ? [exploracao] : [], cells, lojaDe })
    // groupVersion: o scan do storage roda SÓ quando algum grupo muda (review C3)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mestre, docId, groupVersion, cells, exploracao, mural, lojaDe])
}
