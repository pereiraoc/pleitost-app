// DUPLICADO LOCAL × BASE (report do mestre, 2026-09-12: "ainda tem duplicado
// aqueles casos de personagens locais e na base tipo representante da camisa
// 12"). A lista mostra UM: a entidade LOCAL substitui a homônima da base.
//
// NADA É APAGADO (#608). A primeira versão apagava o local, com tombstone, só
// por ter o mesmo nome — e levou a Metis da Mera junto. Quem quiser a da base
// de volta deleta a própria pelo menu ⋮. As portas de import de criatura
// seguem nomeando a cópia com sufixo, pra base continuar à vista.
//
// Puro (só dados) — quem chama é a lista e o modal (nome livre).
import type { IndexDocEntry } from './types'

/** Nome comparável: sem espaço nas pontas e sem diferença de caixa. */
function chave(nome: string | null | undefined): string {
  return (nome ?? '').trim().toLocaleLowerCase('pt')
}

/** Entradas da base que nenhum local homônimo substitui. */
export function baseSemSubstituidas(
  vaultEntries: readonly IndexDocEntry[],
  localEntries: readonly IndexDocEntry[],
): IndexDocEntry[] {
  const meus = new Set(localEntries.map((e) => chave(e.basename)))
  return vaultEntries.filter((e) => !meus.has(chave(e.basename)))
}

const SUFIXO = 'cópia'

/** Nome livre: devolve `nome` quando ninguém o ocupa; senão "Nome (cópia)" e,
 *  se essa também estiver ocupada, "(cópia 2)", "(cópia 3)"… */
export function nomeSemColisao(nome: string, ocupados: Iterable<string>): string {
  const usados = new Set([...ocupados].map(chave))
  if (!usados.has(chave(nome))) return nome
  for (let n = 1; ; n++) {
    const tentativa = n === 1 ? `${nome} (${SUFIXO})` : `${nome} (${SUFIXO} ${n})`
    if (!usados.has(chave(tentativa))) return tentativa
  }
}
