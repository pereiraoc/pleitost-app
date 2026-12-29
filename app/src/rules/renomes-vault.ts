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

import { activeContextoDef } from '../data/reskin'
import { migrarEssenciasParaSlots } from './essencia-slots'

/** nomeAntigo → nomeNovo (basename da nota, sem colchetes). */
export const RENOMES_NOTAS: Readonly<Record<string, string>> = {
  // magia Essencial Experiente → Adepta (vault 2026-12)
  'Compreender Idiomas': 'Compreender Idioma',
  // maestria de Diplomacia/Negociação (vault 2026-12)
  'Pedido Puro': 'Renomado Negociador',
  // Essências Mestre compostas e a magia do Furacão (vault 2026-12-22)
  'Essência do Sol': 'Essência da Ignição',
  'Essência do Metal': 'Essência das Dunas',
  'Furacão Repulsivo': 'Turbilhão',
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

/** CONCESSÕES REVOGADAS: a vault tirou de um item/regra a concessão de uma nota
 *  (ex.: o Colar da Eloquência não dá mais a magia Compreender Idioma, e perdeu
 *  `usos`). A ficha salva guarda a entrada concedida (`"[[nota]]": "Tesouro.[[origem]]"`
 *  em qualquer lista fonteada) e o contador `tes:origem|tier:X` — as duas saem
 *  na leitura. O item no inventário e os bônus dele (`Regra.[[origem]]` em
 *  perícias) NÃO são tocados. `nota` é o nome ATUAL; o antigo é coberto pela
 *  tabela de renomes (a revogação roda depois do renome). */
export const CONCESSOES_REVOGADAS: ReadonlyArray<{ origem: string; nota: string }> = [
  { origem: 'Colar da Eloquência', nota: 'Compreender Idioma' },
]

const WIKI_SO = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/

function ehConcessaoRevogada(entrada: unknown): boolean {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) return false
  const pares = Object.entries(entrada as Record<string, unknown>)
  if (pares.length !== 1) return false
  const [k, v] = pares[0]!
  if (typeof v !== 'string') return false
  const nota = WIKI_SO.exec(k.trim())?.[1]?.trim()
  const origem = /^Tesouro\.\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(v.trim())?.[1]?.trim()
  if (!nota || !origem) return false
  const atual = RENOMES_NOTAS[nota] ?? nota
  return CONCESSOES_REVOGADAS.some((c) => c.origem === origem && c.nota === atual)
}

function revogaWalk(v: unknown): unknown {
  if (Array.isArray(v)) {
    let mudou = false
    const out: unknown[] = []
    for (const x of v) {
      if (ehConcessaoRevogada(x)) {
        mudou = true
        continue
      }
      const n = revogaWalk(x)
      if (n !== x) mudou = true
      out.push(n)
    }
    return mudou ? out : v
  }
  if (v && typeof v === 'object') {
    let mudou = false
    const out: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const n = revogaWalk(x)
      if (n !== x) mudou = true
      out[k] = n
    }
    return mudou ? out : v
  }
  return v
}

/** Contador de usos órfão (`Interativa.Usos_Recursos["tes:origem|tier:X"]`). */
function revogaUsos(fm: Record<string, unknown>): Record<string, unknown> {
  const inter = fm['Interativa']
  const usos = inter && typeof inter === 'object' ? (inter as Record<string, unknown>)['Usos_Recursos'] : null
  if (!usos || typeof usos !== 'object') return fm
  const prefixos = CONCESSOES_REVOGADAS.map((c) => `tes:${c.origem}|`)
  const chaves = Object.keys(usos as Record<string, unknown>)
  const sobra = chaves.filter((k) => !prefixos.some((p) => k.startsWith(p)))
  if (sobra.length === chaves.length) return fm
  const novos: Record<string, unknown> = {}
  for (const k of sobra) novos[k] = (usos as Record<string, unknown>)[k]
  return { ...fm, Interativa: { ...(inter as Record<string, unknown>), Usos_Recursos: novos } }
}

export function migrarRenomesDaVault(fm: Record<string, unknown>): Record<string, unknown> {
  return walk(fm) as Record<string, unknown>
}

/** Renomes + concessões revogadas (nessa ordem: a revogação casa pelo nome atual). */
export function migrarVaultMudancas(fm: Record<string, unknown>): Record<string, unknown> {
  return revogaUsos(revogaWalk(migrarRenomesDaVault(fm)) as Record<string, unknown>)
}

/** Linha de Pericias.Lista gravada com o nome do MUNDO ("Malandragem") volta pra
 *  perícia canônica (Ladinagem), com os incrementos que tinha. Duas linhas da
 *  mesma perícia apareciam na ficha, uma delas sem atributo. */
export function juntarPericiasDoMundo(fm: Record<string, unknown>): Record<string, unknown> {
  const nomes = activeContextoDef()?.pericias
  const pericias = fm['Pericias'] as Record<string, unknown> | undefined
  const lista = pericias?.['Lista']
  if (!nomes || !Array.isArray(lista)) return fm
  const canonica = new Map(Object.entries(nomes).filter(([c, m]) => c !== m && !(m in nomes)).map(([c, m]) => [m, c]))
  const rows = lista as Record<string, unknown>[]
  if (!rows.some((r) => canonica.has(String(r?.['Nome'])))) return fm
  const incs = (r: Record<string, unknown>) => (Array.isArray(r['Incrementos']) ? (r['Incrementos'] as unknown[]) : [])
  const out: Record<string, unknown>[] = rows.filter((r) => !canonica.has(String(r?.['Nome'])))
  for (const r of rows) {
    const nome = canonica.get(String(r?.['Nome']))
    if (!nome) continue
    const i = out.findIndex((x) => x['Nome'] === nome)
    if (i < 0) out.push({ ...r, Nome: nome })
    else out[i] = { ...out[i], Incrementos: [...incs(out[i]!), ...incs(r)] }
  }
  return { ...fm, Pericias: { ...pericias, Lista: out } }
}

/** TODAS as migrações de leitura da ficha (essências → slots + renomes), num
 *  ponto só — os leitores do FM do herói chamam esta, nunca as soltas. */
export function migrarFichaLegada(fm: Record<string, unknown>): Record<string, unknown> {
  return juntarPericiasDoMundo(migrarVaultMudancas(migrarEssenciasParaSlots(fm)))
}
