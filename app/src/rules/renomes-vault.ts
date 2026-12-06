// RENOMES DE NOTAS DA VAULT — fonte única. Quando a vault de regras renomeia
// uma nota (magia, maestria, tesouro…), as fichas JÁ SALVAS (localStorage /
// Supabase; as dos heróis do extract são congeladas) continuam apontando pro
// nome antigo e viram referência órfã. Em vez de `if (nome === …)` espalhado,
// toda ficha passa por `migrarRenomesDaVault` na leitura/normalização do FM:
// wikilinks `[[Antigo]]` / `[[Antigo|rótulo]]` — em CHAVES de mapa
// (`"[[Antigo]]": "Slot.E"`) e em VALORES string/listas (`alvo`, `Maestria`,
// `Tesouro.[[…]]`) — viram o nome novo. Os mundos (fantasia e POA 1987) usam
// os mesmos nomes de nota, então a tabela é única.
//
// Pra registrar um renome novo: uma linha em RENOMES_NOTAS. Idempotente
// (o nome novo nunca é chave da tabela) e devolve o MESMO objeto quando não
// há o que migrar (preserva igualdade referencial dos memos).

import { migrarEssenciasParaSlots } from './essencia-slots'

/** nomeAntigo → nomeNovo (basename da nota, sem colchetes). */
export const RENOMES_NOTAS: Readonly<Record<string, string>> = {
  // magia Essencial Experiente → Adepta (vault 2026-12)
  'Compreender Idiomas': 'Compreender Idioma',
  // maestria de Diplomacia/Negociação (vault 2026-12)
  'Pedido Puro': 'Renomado Negociador',
}

const WIKILINK = /\[\[([^\]|]+)((?:\|[^\]]*)?)\]\]/g

function renomeiaTexto(s: string): string {
  if (!s.includes('[[')) return s
  return s.replace(WIKILINK, (m, nome: string, alias: string) => {
    const novo = RENOMES_NOTAS[nome.trim()]
    return novo ? `[[${novo}${alias}]]` : m
  })
}

function walk(v: unknown): unknown {
  if (typeof v === 'string') return renomeiaTexto(v)
  if (Array.isArray(v)) {
    let mudou = false
    const out = v.map((x) => {
      const n = walk(x)
      if (n !== x) mudou = true
      return n
    })
    return mudou ? out : v
  }
  if (v && typeof v === 'object') {
    let mudou = false
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const nk = renomeiaTexto(k)
      const nx = walk(x)
      if (nk !== k || nx !== x) mudou = true
      out[nk] = nx
    }
    return mudou ? out : v
  }
  return v
}

export function migrarRenomesDaVault(fm: Record<string, unknown>): Record<string, unknown> {
  return walk(fm) as Record<string, unknown>
}

/** TODAS as migrações de leitura da ficha (essências → slots + renomes), num
 *  ponto só — os leitores do FM do herói chamam esta, nunca as soltas. */
export function migrarFichaLegada(fm: Record<string, unknown>): Record<string, unknown> {
  return migrarRenomesDaVault(migrarEssenciasParaSlots(fm))
}
