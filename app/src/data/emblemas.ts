// EMBLEMAS DOS LUGARES (E17, p6-177): a vault guarda um desenho por lugar em
// `Recursos e Mídia/Imagens/Emblemas/transparent/<Nome do lugar>-bw.png`
// (branco sobre transparente). Nenhuma nota aponta para ele — o app lê pelo
// NOME do lugar, sem mexer nas notas. Lugar sem desenho fica como era.
import { assetUrlFor, type AssetIndex } from './assets'
import type { AssetEntry } from './types'

export const PASTA_EMBLEMAS = 'Recursos e Mídia/Imagens/Emblemas/transparent'

/** Caminho do desenho de um lugar na vault (NFC; resolveAsset normaliza). */
export function caminhoEmblema(nome: string): string {
  return `${PASTA_EMBLEMAS}/${nome.trim()}-bw.png`
}

/** Entrada do manifesto de assets do desenho deste lugar, ou null. */
export function emblemaDe(index: AssetIndex | undefined, nome: string | null | undefined): AssetEntry | null {
  if (!index || !nome) return null
  // só o caminho completo: basename solto ("Pedra Fina-bw.png") poderia casar
  // com o desenho colorido da pasta de cima.
  return index.byPath.get(caminhoEmblema(nome).normalize('NFC')) ?? null
}

/** URL servível do desenho (miniatura quando o build gerou) para a máscara CSS. */
export function emblemaUrl(entry: AssetEntry, pequeno: boolean): string {
  return assetUrlFor(entry, pequeno) // thumb só no build (em dev não existe; máscara CSS não tem onError)
}

/** Escapa a URL para dentro de `url("…")` do CSS (aspas e barra invertida). */
export function cssUrl(url: string): string {
  return `url("${url.replace(/\\/g, '\\\\').replace(/"/g, '%22')}")`
}

/**
 * Quais desenhos o cabeçalho de um lugar mostra: o do próprio lugar e, quando
 * ele pertence a uma nação (ancestral de subtipo "Nação"), a bandeira dela.
 * `cadeia` vai da raiz até o pai (breadcrumb). A nação é a mais próxima.
 */
export function emblemasDoLugar(
  index: AssetIndex | undefined,
  nome: string,
  subtipo: string | undefined,
  cadeia: ReadonlyArray<{ basename: string; subtipo: string }>,
): { proprio: AssetEntry | null; nacao: { nome: string; entry: AssetEntry } | null } {
  const proprio = emblemaDe(index, nome)
  if (subtipo === 'Nação') return { proprio, nacao: null }
  for (let i = cadeia.length - 1; i >= 0; i--) {
    const a = cadeia[i]!
    if (a.subtipo !== 'Nação') continue
    const entry = emblemaDe(index, a.basename)
    return { proprio, nacao: entry ? { nome: a.basename, entry } : null }
  }
  return { proprio, nacao: null }
}
