// AÇÕES DE PERÍCIA por perícia — catálogo real da vault: cada doc de Ação de
// Perícia aponta a(s) perícia(s) no inline `perícia::`. Chave = slug da perícia
// (slugify: "Sobrevivência" → "Sobrevivencia"). Usado na sub-aba PERÍCIAS do
// Combate (p.acts do design) e na atividade da Ferramenta Obra-prima (#604).
import { useMemo } from 'react'
import { useCatalog } from '../../data/CatalogContext'
import { useDocs } from '../../data/useDoc'
import type { VaultDoc } from '../../data/types'
import { docField, wikiLabels } from './hero-model'
import type { RankLetter } from './registry'
import { slugify } from './registry'

const ACOES_PERICIA_FOLDER = 'Sistema/Regras/Ações/Ações de Perícia/'

/** `ativo` = false não carrega nada (mapa vazio) — o inventário só precisa
 *  quando há tesouro com escolha de perícia. */
export function useAcoesPorPericia(ativo = true): Map<string, VaultDoc[]> {
  const catalog = useCatalog()
  const ids = useMemo(
    () =>
      ativo
        ? catalog.content
            .filter((e) => e.id.startsWith(ACOES_PERICIA_FOLDER) && e.basename !== 'Ações de Perícia')
            .map((e) => e.id)
        : [],
    [catalog, ativo],
  )
  const docs = useDocs(ids)
  return useMemo(() => {
    const map = new Map<string, VaultDoc[]>()
    if (docs) {
      for (const acaoDoc of docs.values()) {
        const alvo = (acaoDoc.inlineFields as Record<string, unknown>)['perícia']
        for (const label of wikiLabels(alvo)) {
          const key = slugify(label)
          const list = map.get(key) ?? []
          list.push(acaoDoc)
          map.set(key, list)
        }
      }
      for (const list of map.values())
        list.sort((a, b) => (a.basename ?? '').localeCompare(b.basename ?? '', 'pt'))
    }
    return map
  }, [docs])
}

/** Níveis de proficiência (A=1, E=2, M=3) — nº de dados da recuperação. NÃO é o
 *  PROF_DICE de dano de arma (lá A=0,E=1,M=2). N = sem proficiência. */
const NIVEIS_PROF: Record<RankLetter, number> = { N: 0, A: 1, E: 2, M: 3 }

// `recupera:: EH 3 + 1d6/proficiência` — recurso, base fixa, dado por nível.
const RECUPERA_RE = /^(\S+)\s+(\d+)\s*\+\s*(\d+)d(\d+)\s*\/\s*proficiência$/

/** Quanto a ação de perícia recupera (#605), a partir do campo `recupera` da
 *  nota. Campo ausente/malformado ou perícia sem proficiência → null. */
export function recuperacaoDaAcao(
  acao: VaultDoc,
  prof: RankLetter,
): { expr: string; recurso: string } | null {
  const raw = docField(acao, 'recupera')
  if (typeof raw !== 'string') return null
  const m = RECUPERA_RE.exec(raw.trim())
  const niveis = NIVEIS_PROF[prof]
  if (!m || niveis === 0) return null
  const dados = Number(m[3]) * niveis
  return { expr: `${dados}d${m[4]}+${m[2]}`, recurso: m[1] ?? '' }
}
