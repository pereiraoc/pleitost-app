// "NOVO" do MURAL: ids do mural que ESTE aparelho já viu, por sessão
// (`pleitost.mural.vistos.<sessionId>`). Conveniência local — storage
// indisponível só some com o selo, nada quebra.
//
// FONTE ÚNICA (2026-12): o conjunto de vistos vive num store de módulo, não em
// useState por chamador — a aba MURAL, o selo do botão SESSÃO e o aviso global
// do topo leem o MESMO conjunto; ver o item em qualquer lugar apaga o "novo" de
// todos.
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { MuralItem } from './session-repo/contract'

const chave = (sessionId: string) => `pleitost.mural.vistos.${sessionId}`

function lerVistos(sessionId: string): Set<string> {
  try {
    const raw = localStorage.getItem(chave(sessionId))
    const arr = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function gravarVistos(sessionId: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(chave(sessionId), JSON.stringify(ids))
  } catch {
    /* sem storage */
  }
}

const cache = new Map<string, Set<string>>()
const ouvintes = new Set<() => void>()

function vistosDe(sessionId: string): Set<string> {
  let s = cache.get(sessionId)
  if (!s) {
    s = lerVistos(sessionId)
    cache.set(sessionId, s)
  }
  return s
}

function marcarVistos(sessionId: string, ids: readonly string[]): void {
  cache.set(sessionId, new Set(ids)) // identidade nova → useSyncExternalStore re-renderiza
  gravarVistos(sessionId, ids)
  ouvintes.forEach((f) => f())
}

function assinar(f: () => void): () => void {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

const VAZIO = new Set<string>()

/** Zera o cache em memória (testes — o localStorage é limpo por quem testa). */
export function __resetMuralVistosForTests(): void {
  cache.clear()
  ouvintes.forEach((f) => f())
}

/** Itens do mural que este aparelho ainda não viu. `vendo` = o mural está
 *  VISÍVEL agora (aba MURAL aberta num painel visível) → tudo vira visto. */
export function useMuralItensNovos(sessionId: string | null, mural: readonly MuralItem[] | undefined, vendo: boolean): MuralItem[] {
  const vistos = useSyncExternalStore(
    assinar,
    () => (sessionId ? vistosDe(sessionId) : VAZIO),
    () => VAZIO,
  )
  useEffect(() => {
    if (!vendo || !sessionId || !mural?.length) return
    if (mural.every((m) => vistos.has(m.id))) return
    // guarda só os ids que ainda existem (o mural não cresce sem fim no storage)
    marcarVistos(sessionId, mural.map((m) => m.id))
  }, [vendo, sessionId, mural, vistos])
  return useMemo(() => (mural ?? []).filter((m) => !vistos.has(m.id)), [mural, vistos])
}

/** Quantos itens do mural este aparelho ainda não viu. */
export function useMuralNovos(sessionId: string | null, mural: readonly MuralItem[] | undefined, vendo: boolean): number {
  return useMuralItensNovos(sessionId, mural, vendo).length
}
