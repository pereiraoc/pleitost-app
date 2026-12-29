// MERGE POR ENTRADA das chaves de COLEÇÃO do espelho por conta (user_state).
// Report do usuário: heróis importados no tablet não apareciam no celular — o
// sync por chave (fill-only-missing nos dois sentidos, remote-persist) trava
// quando a coleção inteira vive num BLOB ÚNICO (pleitost.localEntities etc.):
// a chave presente num lado bloqueia a hidratação/subida do outro, e um flush
// de device desatualizado APAGAVA da conta os itens do outro (clobber).
//
// Política: UNIÃO por id; conflito do MESMO id → o LOCAL vence (nunca perde o
// que está na mão do usuário; edições de ficha vivem à parte em
// pleitost.heroEdits.<id>). Trade-off documentado da v1: DELEÇÃO de um item
// propaga só pelo flush normal — a união do PRÓXIMO login de um device que
// ainda o tenha pode ressuscitá-lo (sem tombstones por ora; nada se perde).
//
// Puro e estrutural (sem imports de stores — evita ciclos): os shapes são
// Record<id, item> (localEntities/groupMembership/compendio.drafts) e
// Array<item> com campo-id (pleitost.sessoes por `codigo`).

export interface CollectionMergeResult {
  /** Blob a gravar LOCAL (o que o device exibe). No empate mantém o LOCAL. */
  value: string
  /** Blob a SUBIR pra conta. Difere do `value` só no EMPATE: aqui preserva o
   *  REMOTO, pra o push NUNCA regredir a conta (um device com versão vazia/velha
   *  não clobbera a cheia do outro — #448). Ausente = usar `value` (mergers sem
   *  distinção pull/push). */
  pushValue?: string
  /** O merge trouxe entradas que o LOCAL não tinha → gravar local + reload. */
  addedFromRemote: boolean
  /** O `pushValue` difere do REMOTO (updates genuínos: novo/mais novo local ou
   *  deleção) → subir pra conta. NÃO liga no empate (não clobbera). */
  differsFromRemote: boolean
}

export type CollectionMerger = (localRaw: string | null, remoteRaw: string) => CollectionMergeResult

function parseRecord(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Chave especial de TOMBSTONES de deleção dentro dos blobs Record (report:
 *  "não consigo deletar porque eles voltam" — a união ressuscitava deleções).
 *  União dos dois lados; id com tombstone SAI da união (deleção propaga). */
const TOMBSTONES_KEY = '__tombstones__'

function tombstonesOf(rec: Record<string, unknown>): Record<string, string> {
  const t = rec[TOMBSTONES_KEY]
  if (!t || typeof t !== 'object' || Array.isArray(t)) return {}
  const out: Record<string, string> = {}
  for (const [id, iso] of Object.entries(t as Record<string, unknown>)) {
    if (typeof iso === 'string') out[id] = iso
  }
  return out
}

/** Serialização canônica rasa (chaves ordenadas) — comparação estável. */
function canon(rec: Record<string, unknown>): string {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(rec).sort()) out[k] = rec[k]
  return JSON.stringify(out)
}

/** União de blobs `Record<id, item>` — local vence no mesmo id; tombstones
 *  (deleções) unem e REMOVEM o id da união nos dois lados. */
export const mergeRecordBlobs: CollectionMerger = (localRaw, remoteRaw) => {
  const local = parseRecord(localRaw)
  const remote = parseRecord(remoteRaw)
  // Lados ilegíveis degradam pro outro (corrompido nunca apaga o são).
  if (!remote) {
    return { value: localRaw ?? remoteRaw, addedFromRemote: false, differsFromRemote: local !== null }
  }
  if (!local) {
    return { value: remoteRaw, addedFromRemote: localRaw !== remoteRaw, differsFromRemote: false }
  }
  const tombs = { ...tombstonesOf(remote), ...tombstonesOf(local) }
  const merged: Record<string, unknown> = {}
  for (const [k, v] of Object.entries({ ...remote, ...local })) {
    if (k === TOMBSTONES_KEY) continue
    if (k in tombs) continue // deletado em algum device — não ressuscita
    merged[k] = v
  }
  if (Object.keys(tombs).length) merged[TOMBSTONES_KEY] = tombs
  const cMerged = canon(merged)
  return {
    value: cMerged,
    addedFromRemote: cMerged !== canon(local),
    differsFromRemote: cMerged !== canon(remote),
  }
}

/** `a` CONTÉM `b`? (superset PROFUNDO) — todo dado de `b` também está em `a`.
 *  Usado no EMPATE por-entidade de dado LEGADO (sem carimbo): o lado que contém
 *  o outro vence, porque só ACRESCENTA (nunca perde) — ex.: {Pessoas:[13]} ⊇
 *  {Pessoas:[]}. Divergência real (nenhum contém o outro) NÃO resolve por aqui. */
function deepContains(a: unknown, b: unknown): boolean {
  if (b === null || b === undefined) return true
  if (typeof b !== 'object') return a === b
  if (Array.isArray(b)) {
    if (!Array.isArray(a)) return false
    // todo elemento de `b` existe em `a` (igualdade estrutural rasa por JSON)
    const as = a.map((x) => JSON.stringify(x))
    return b.every((eb) => as.includes(JSON.stringify(eb)))
  }
  if (typeof a !== 'object' || a === null || Array.isArray(a)) return false
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  return Object.keys(bo).every((k) => k in ao && deepContains(ao[k], bo[k]))
}

// ── Pessoas das anotações (report 2026-08-18: "não estão aparecendo todas as
// pessoas") — o newer-wins POR ENTIDADE descartava a lista mais completa quando
// outro device fazia uma edição qualquer (vida). Pessoas vira CONJUNTO com
// merge por pessoa (OR-set): união por chave (Alvo ?? nome:Nome), a versão com
// `addedAt` mais novo vence, e deleção = tombstone em `PessoasRemovidas`
// (só mata a pessoa se for mais nova que o addedAt dela — re-add sobrevive).
interface ListaUnida {
  /** Seção do FM em que a lista mora (null = na raiz). */
  secao: string | null
  lista: string
  removidos: string
  chave: (item: Record<string, unknown>) => string
}
const LISTAS_UNIDAS: ListaUnida[] = [
  {
    secao: null,
    lista: 'Pessoas',
    removidos: 'PessoasRemovidas',
    /** MESMA chave do painel (PessoasPanel `manuais`): Alvo quando aponta um
     *  doc, senão o nome. */
    chave: (p) => (typeof p['Alvo'] === 'string' && p['Alvo'] ? p['Alvo'] : 'nome:' + String(p['Nome'] ?? '')),
  },
  { secao: 'Biografia', lista: 'Objetivos', removidos: 'ObjetivosRemovidos', chave: (o) => String(o['id'] ?? '') },
]

function objeto(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}
function secaoDe(ent: unknown, l: ListaUnida): Record<string, unknown> | null {
  const fm = objeto(objeto(ent)?.['frontmatter'])
  return l.secao ? objeto(fm?.[l.secao]) : fm
}
function itensDe(ent: unknown, l: ListaUnida): Record<string, unknown>[] {
  const raw = secaoDe(ent, l)?.[l.lista]
  return Array.isArray(raw) ? raw.filter((p): p is Record<string, unknown> => !!p && typeof p === 'object') : []
}
function itemAddedAt(p: Record<string, unknown>): number {
  const t = typeof p['addedAt'] === 'string' ? Date.parse(p['addedAt']) : NaN
  return Number.isFinite(t) ? t : 0
}
function remocoesDe(ent: unknown, l: ListaUnida): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(objeto(secaoDe(ent, l)?.[l.removidos]) ?? {})) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

/** Clone do `winner` com a lista = união das dos DOIS lados (e tombstones
 *  unidas). Sem a lista nos dois lados volta intocado (sem churn). */
function comListaUnida(winner: unknown, other: unknown, l: ListaUnida): unknown {
  const wp = itensDe(winner, l)
  const op = itensDe(other, l)
  const wrem = remocoesDe(winner, l)
  const orem = remocoesDe(other, l)
  if (!wp.length && !op.length && !Object.keys(wrem).length && !Object.keys(orem).length) {
    return winner
  }
  // tombstones: união, ISO mais NOVO por chave
  const tombs: Record<string, string> = { ...orem }
  for (const [k, iso] of Object.entries(wrem)) {
    if (!tombs[k] || Date.parse(iso) > Date.parse(tombs[k]!)) tombs[k] = iso
  }
  // união por item: ordem do winner primeiro, exclusivos do other depois;
  // mesma chave → addedAt mais novo vence (empate → versão do winner)
  const porChave = new Map<string, Record<string, unknown>>()
  for (const p of wp) porChave.set(l.chave(p), p)
  for (const p of op) {
    const k = l.chave(p)
    const atual = porChave.get(k)
    if (!atual || itemAddedAt(p) > itemAddedAt(atual)) porChave.set(k, p)
  }
  const vivos = [...porChave.entries()]
    .filter(([k, p]) => {
      const t = tombs[k]
      return !t || Date.parse(t) <= itemAddedAt(p)
    })
    .map(([, p]) => p)
  const secao = { ...(secaoDe(winner, l) ?? {}) }
  secao[l.lista] = vivos
  if (Object.keys(tombs).length) secao[l.removidos] = tombs
  const fm = l.secao ? { ...(objeto(objeto(winner)?.['frontmatter']) ?? {}), [l.secao]: secao } : secao
  return { ...(winner as Record<string, unknown>), frontmatter: fm }
}

/** Timestamp `updatedAt` de UMA entidade dentro do blob (0 se ausente). */
function entUpdatedAt(v: unknown): number {
  if (!v || typeof v !== 'object') return 0
  const t = (v as Record<string, unknown>)['updatedAt']
  const ms = typeof t === 'string' ? Date.parse(t) : NaN
  return Number.isFinite(ms) ? ms : 0
}

/** Como mergeRecordBlobs (união por id + tombstones), mas o conflito do MESMO
 *  id resolve por `updatedAt` da entidade (NEWER-WINS) em vez de local-sempre-
 *  vence. Report #448: adicionar uma Pessoa nas anotações edita o CONTEÚDO de um
 *  herói já existente; com local-wins a edição nunca propagava (o device
 *  desatualizado vencia o conflito) e o flush ainda regredia a conta. Com o
 *  carimbo por entidade a versão mais nova ganha nos DOIS sentidos (pull e
 *  push). Empate de carimbo (inclui legado SEM updatedAt, ambos 0) → mantém o
 *  LOCAL (não churn, compatível com o comportamento antigo). */
export const mergeRecordBlobsByUpdatedAt: CollectionMerger = (localRaw, remoteRaw) => {
  const local = parseRecord(localRaw)
  const remote = parseRecord(remoteRaw)
  if (!remote) {
    return {
      value: localRaw ?? remoteRaw,
      pushValue: localRaw ?? remoteRaw,
      addedFromRemote: false,
      differsFromRemote: local !== null,
    }
  }
  if (!local) {
    return {
      value: remoteRaw,
      pushValue: remoteRaw,
      addedFromRemote: localRaw !== remoteRaw,
      differsFromRemote: false,
    }
  }
  const tombs = { ...tombstonesOf(remote), ...tombstonesOf(local) }
  // Dois blobs: `mergedLocal` (empate → local, pra exibir) e `mergedPush`
  // (empate → remoto, pra NÃO clobberar a conta). `adopted`/`toPush` são
  // rastreados por-entidade (o empate não conta pra nenhum → não regride nem
  // força reload).
  const mergedLocal: Record<string, unknown> = {}
  const mergedPush: Record<string, unknown> = {}
  let adopted = false
  let toPush = false
  const ids = new Set([...Object.keys(remote), ...Object.keys(local)])
  for (const k of ids) {
    if (k === TOMBSTONES_KEY) continue
    if (k in tombs) {
      // deletado em algum device — sai da união (não ressuscita)
      if (k in local) adopted = true // local ainda tinha vivo → some localmente
      if (k in remote) toPush = true // conta ainda tinha vivo → deleção sobe
      continue
    }
    const l = local[k]
    const r = remote[k]
    if (l === undefined) {
      mergedLocal[k] = r
      mergedPush[k] = r
      adopted = true // só na conta → local adota
    } else if (r === undefined) {
      mergedLocal[k] = l
      mergedPush[k] = l
      toPush = true // só local → sobe (entidade nova)
    } else {
      const la = entUpdatedAt(l)
      const ra = entUpdatedAt(r)
      // Winner por carimbo (empate → superset → local exibe/conta preserva),
      // mas as LISTAS (pessoas, objetivos) fazem união por item em cima do
      // winner — a mais completa nunca é descartada por uma edição não-relacionada.
      const decide = (winner: unknown, other: unknown): unknown =>
        LISTAS_UNIDAS.reduce((w, l) => comListaUnida(w, other, l), winner)
      let vLocal: unknown
      let vPush: unknown
      if (ra > la) {
        vLocal = vPush = decide(r, l)
      } else if (la > ra) {
        vLocal = vPush = decide(l, r)
      } else {
        // EMPATE de carimbo (dado legado). Se um lado é SUPERSET do outro, ele
        // vence (só acrescenta, nunca perde) — assim ficha antiga mais completa
        // propaga sem precisar de edição. Divergência real (nenhum contém o
        // outro): local exibe o seu e o push preserva a conta (não clobbera).
        const localSup = deepContains(l, r)
        const remoteSup = deepContains(r, l)
        if (remoteSup && !localSup) {
          vLocal = vPush = decide(r, l)
        } else if (localSup && !remoteSup) {
          vLocal = vPush = decide(l, r)
        } else {
          vLocal = decide(l, r)
          vPush = decide(r, l)
        }
      }
      mergedLocal[k] = vLocal
      mergedPush[k] = vPush
      // flags por COMPARAÇÃO (a união pode acrescentar dos dois lados)
      if (JSON.stringify(vLocal) !== JSON.stringify(l)) adopted = true
      if (JSON.stringify(vPush) !== JSON.stringify(r)) toPush = true
    }
  }
  if (Object.keys(tombs).length) {
    mergedLocal[TOMBSTONES_KEY] = tombs
    mergedPush[TOMBSTONES_KEY] = tombs
  }
  return {
    value: canon(mergedLocal),
    pushValue: canon(mergedPush),
    addedFromRemote: adopted,
    differsFromRemote: toPush,
  }
}

/** Timestamp ISO `updatedAt` de um blob (0 se ausente/ilegível). */
function updatedAtOf(raw: string | null): number {
  if (!raw) return 0
  try {
    const v = JSON.parse(raw) as { updatedAt?: unknown }
    const t = typeof v?.updatedAt === 'string' ? Date.parse(v.updatedAt) : NaN
    return Number.isFinite(t) ? t : 0
  } catch {
    return 0
  }
}

/** Blobs versionados por `updatedAt` (hexMap.<região>, groupState.<grupo>): NÃO
 *  são coleções de itens, são um documento por chave que carrega o carimbo da
 *  última edição. A união por-item não se aplica (sem id por célula/parada);
 *  a política é NEWER-WINS — a última atualização (maior updatedAt) vale, os dois
 *  sentidos. Corrige o report "marquei num device e sumiu no outro": a
 *  hidratação era fill-only-missing (device com a chave nunca recebia a versão
 *  mais nova). Empate de carimbo com conteúdo diferente → LOCAL vence (não
 *  regride o que está na mão) e sobe. */
export const mergeByUpdatedAt: CollectionMerger = (localRaw, remoteRaw) => {
  if (localRaw === null) {
    return { value: remoteRaw, pushValue: remoteRaw, addedFromRemote: true, differsFromRemote: false }
  }
  if (localRaw === remoteRaw) {
    return { value: localRaw, pushValue: remoteRaw, addedFromRemote: false, differsFromRemote: false }
  }
  const localAt = updatedAtOf(localRaw)
  const remoteAt = updatedAtOf(remoteRaw)
  if (remoteAt > localAt) {
    // conta tem a versão ESTRITAMENTE mais nova → adota (grava local + reload)
    return { value: remoteRaw, pushValue: remoteRaw, addedFromRemote: true, differsFromRemote: false }
  }
  if (localAt > remoteAt) {
    // local ESTRITAMENTE mais novo → vence e SOBE
    return { value: localRaw, pushValue: localRaw, addedFromRemote: false, differsFromRemote: true }
  }
  // EMPATE de carimbo (inclui blobs SEM updatedAt, ambos = 0) com conteúdo
  // distinto: NÃO dá pra saber quem é mais novo. O LOCAL segue exibindo o seu,
  // mas o PUSH preserva o REMOTO — ninguém clobbera a conta. Antes o "local
  // vence + push" deixava um device com versão vazia/velha sobrescrever a cheia
  // do outro (data-loss real: Pessoas viravam null). A 1ª edição (que carimba
  // updatedAt) desempata e propaga.
  return { value: localRaw, pushValue: remoteRaw, addedFromRemote: false, differsFromRemote: false }
}

function parseArray(raw: string | null): unknown[] | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/** União de blobs `Array<item>` chaveados por `idField` — ordem: locais
 *  primeiro (posições preservadas), remotos novos ao fim; local vence no id.
 *  TOMBSTONES (#449): um item `{[idField], __deleted__: ISO}` marca DELEÇÃO — o
 *  id sai da união nos dois lados (a deleção propaga e não ressuscita) e o
 *  marcador segue no blob (o mais recente por id) até ser podado na origem. */
export function mergeArrayBlobsBy(idField: string): CollectionMerger {
  const TOMB = '__deleted__'
  const isTomb = (it: unknown): boolean =>
    !!it && typeof it === 'object' && typeof (it as Record<string, unknown>)[TOMB] === 'string'
  const idOf = (it: unknown): string =>
    it && typeof it === 'object' ? String((it as Record<string, unknown>)[idField] ?? '') : ''
  return (localRaw, remoteRaw) => {
    const local = parseArray(localRaw)
    const remote = parseArray(remoteRaw)
    if (!remote) {
      return { value: localRaw ?? remoteRaw, pushValue: localRaw ?? remoteRaw, addedFromRemote: false, differsFromRemote: local !== null }
    }
    if (!local) {
      return { value: remoteRaw, pushValue: remoteRaw, addedFromRemote: localRaw !== remoteRaw, differsFromRemote: false }
    }
    // Tombstones (mais recente por id) dos dois lados.
    const tombs = new Map<string, string>()
    for (const it of [...remote, ...local]) {
      if (!isTomb(it)) continue
      const id = idOf(it)
      const iso = String((it as Record<string, unknown>)[TOMB])
      const prev = tombs.get(id)
      if (id && (!prev || iso > prev)) tombs.set(id, iso)
    }
    const liveLocal = local.filter((it) => !isTomb(it) && !tombs.has(idOf(it)))
    const liveRemote = remote.filter((it) => !isTomb(it) && !tombs.has(idOf(it)))
    const localIds = new Set(liveLocal.map(idOf))
    const novosDoRemoto = liveRemote.filter((it) => {
      const id = idOf(it)
      return id !== '' && !localIds.has(id)
    })
    const tombItems = [...tombs].map(([id, iso]) => ({ [idField]: id, [TOMB]: iso }))
    const merged = [...liveLocal, ...novosDoRemoto, ...tombItems]
    // Conjuntos de VIVOS crus (pré-tombstone) pra decidir added/differs.
    const localLiveRaw = local.filter((it) => !isTomb(it))
    const remoteLiveRaw = remote.filter((it) => !isTomb(it))
    const remoteById = new Map(remoteLiveRaw.map((it) => [idOf(it), it]))
    const remoteLiveIds = new Set(remoteLiveRaw.map(idOf))
    // added: local ganha item novo da conta OU perde um vivo por tombstone.
    const addedFromRemote =
      novosDoRemoto.length > 0 || localLiveRaw.some((it) => tombs.has(idOf(it)))
    // differs: local tem vivo/conteúdo que a conta não tem, OU um tombstone
    // remove um vivo da conta (deleção sobe).
    const differsFromRemote =
      liveLocal.some((it) => {
        const r = remoteById.get(idOf(it))
        return r === undefined || JSON.stringify(r) !== JSON.stringify(it)
      }) || [...remoteLiveIds].some((id) => tombs.has(id))
    const value = JSON.stringify(merged)
    return { value, pushValue: value, addedFromRemote, differsFromRemote }
  }
}
