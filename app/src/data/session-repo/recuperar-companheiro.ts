// #608 — a limpeza de duplicados apagou companheiros que já estavam na MESA.
// A linha da mesa guarda a ficha e é da própria dona: o app dela a refaz e liga
// a linha na ficha nova. O id apagado não volta (o tombstone vence no merge do
// sync); o novo é derivado do antigo, então dois aparelhos criam o MESMO.
import type { Catalog } from '../catalog'
import { createLocalEntity, deletedAt, getLocalEntity, localEntriesOfKind } from '../local-entities'
import type { SessionCharacter, SessionRepo } from './contract'
import { synthDocFromCharacter } from './live-session'

/** Exclusão depois disto é de propósito. A folga cobre aparelho que ainda não
 *  atualizou o app e rodou a limpeza antiga. */
const LIMITE = '2026-12-15T00:00:00Z'
const PREFIXO = 'local:CompanheiroAnimal:'
const SUFIXO = '-r'

const chave = (nome: string | null | undefined) => (nome ?? '').trim().toLocaleLowerCase('pt')

export async function recuperarCompanheiros(
  repo: SessionRepo,
  chars: readonly SessionCharacter[],
  userId: string,
  catalog: Catalog,
): Promise<void> {
  const base = new Set(
    (catalog.folderByPath.get('Sistema/Criaturas/Companheiros Animais')?.docs ?? []).map((d) => chave(d.basename)),
  )
  for (const c of chars) {
    const antigo = c.characterPath
    if (c.memberId !== userId || c.kind !== 'companheiro') continue
    if (!antigo.startsWith(PREFIXO) || antigo.endsWith(SUFIXO) || getLocalEntity(antigo)) continue
    // só o que a limpeza alcançava: apagado, antes do fix, homônimo da base
    const quando = deletedAt(antigo)
    if (!quando || quando >= LIMITE || !base.has(chave(c.summary.nome))) continue
    // já reimportou? liga na cópia dela
    let novo = localEntriesOfKind('CompanheiroAnimal').find((e) => chave(e.basename) === chave(c.summary.nome))?.id
    if (!novo) {
      novo = antigo + SUFIXO
      if (deletedAt(novo)) continue
      const fm = JSON.parse(JSON.stringify(synthDocFromCharacter(c).frontmatter)) as Record<string, unknown>
      createLocalEntity('CompanheiroAnimal', c.summary.nome, fm, { id: novo })
    }
    await repo.updateCharacterPath(c.id, novo)
  }
}
