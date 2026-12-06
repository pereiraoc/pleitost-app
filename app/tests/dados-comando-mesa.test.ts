// Dados de Comando (recurso de combate, recurso_combate::) CHEGAM à mesa: o
// herói publicado leva Interativa.Recursos_Restantes.<Chave> no state e o doc
// sintético do mestre (Escudo/iniciativa) recomputa a Defesa com o valor do
// jogador — 0 dados = sem o +1 de Domínio Marcial; padrão = 1 dado.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import type { IndexManifest, VaultDoc } from '../src/data/types'
import type { SessionCharacter } from '../src/data/session-repo/contract'
import { buildCharacterState, buildCharacterSummary, extractFmBlob } from '../src/data/session-repo/publish'
import { synthDocFromCharacter } from '../src/data/session-repo/live-session'
import { projectHeroRules } from '../src/rules/useHeroRules'
import { migrarFichaLegada } from '../src/rules/renomes-vault'
import { computeInterativaCtx, CONDICOES_FOLDER, ERGUER_ESCUDO_ID } from '../src/interativa/hero-context'
import { applyTarget } from '../src/interativa/apply'
import { str, wikiTarget } from '../src/components/ficha/hero-model'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const temVault = fs.existsSync(path.join(vaultDataDir, 'index.json'))
const catalog = temVault
  ? buildCatalog(JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest)
  : (null as never)
const loadSync = (id: string): VaultDoc => JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc
const load = async (id: string): Promise<VaultDoc> => loadSync(id)
const refDoc = (value: unknown): VaultDoc | undefined => {
  const target = wikiTarget(str(value))
  if (!target) return undefined
  const res = catalog.resolve(target)
  return res.kind === 'doc' ? loadSync(res.id) : undefined
}

const ASSIS = 'Sistema/Criaturas/Heróis/Assis Porenquanto'

function docComDados(dados: number | undefined): VaultDoc {
  const doc = structuredClone(loadSync(ASSIS))
  const fm = doc.frontmatter as Record<string, any>
  fm['Interativa'] = { ...(fm['Interativa'] ?? {}), Recursos_Restantes: { ...(fm['Interativa']?.Recursos_Restantes ?? {}) } }
  if (dados === undefined) delete fm['Interativa'].Recursos_Restantes.Dados_Comando
  else fm['Interativa'].Recursos_Restantes.Dados_Comando = dados
  return doc
}

/** Lado do jogador publica → lado do mestre lê (state + fmBlob → doc sintético). */
function publicado(doc: VaultDoc): SessionCharacter {
  const fm = doc.frontmatter as Record<string, unknown>
  return {
    id: 'c1', sessionId: 's1', memberId: 'm1', kind: 'heroi', tutorCharacterId: null,
    characterPath: doc.id, visibility: 'public',
    summary: buildCharacterSummary(doc), state: buildCharacterState(doc), fmBlob: extractFmBlob(fm),
    updatedAt: '2026-12-06T00:00:00Z',
  } as unknown as SessionCharacter
}

async function defesaDoMestre(c: SessionCharacter) {
  const synth = synthDocFromCharacter(c)
  const { projection } = await projectHeroRules(migrarFichaLegada(synth.frontmatter as Record<string, unknown>), catalog, load)
  const computed = computeInterativaCtx({
    fm: projection.derivedFm, refDoc,
    condicaoDocs: catalog.content.filter((e) => e.id.startsWith(CONDICOES_FOLDER) && e.basename !== 'Condições').map((e) => loadSync(e.id)),
    extraDocs: [loadSync(ERGUER_ESCUDO_ID)],
  })
  return applyTarget(computed.ctx, { kind: 'number', key: 'defesa' }).entries.filter((e) => /Domínio Marcial/.test(e.label))
}

describe.skipIf(!temVault)('Dados de Comando chegam à mesa', () => {
  it('state publicado carrega o recurso de combate gravado (0 inclusive); nada gravado = nada publicado', () => {
    expect(buildCharacterState(docComDados(0)).recursosCombate).toEqual({ Dados_Comando: 0 })
    expect(buildCharacterState(docComDados(3)).recursosCombate).toEqual({ Dados_Comando: 3 })
    expect(buildCharacterState(docComDados(undefined)).recursosCombate).toBeUndefined()
  })

  it('mestre: jogador com 0 dados → Defesa SEM o +1; com 2 → com; sem nada gravado → com (padrão 1)', async () => {
    expect(await defesaDoMestre(publicado(docComDados(0)))).toEqual([])
    expect((await defesaDoMestre(publicado(docComDados(2)))).map((e) => e.value)).toEqual([1])
    expect((await defesaDoMestre(publicado(docComDados(undefined)))).map((e) => e.value)).toEqual([1])
  })
})
