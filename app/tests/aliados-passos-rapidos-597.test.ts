// #597 — "Passos Rápidos não aparece no Efeito do grupo". Diagnóstico: o efeito
// é compartilhável (nota tem escopo.compartilharGrupo) e sai quando a magia está
// APRENDIDA no FM salvo do aliado (Magias.Lista…). Planejamento (#492) é bloco
// inerte: magia só planejada NÃO é descoberta — desenho documentado aqui.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/data/catalog'
import { sharedAllyDescriptors } from '../src/interativa/aliados'
import { collectEffectTargets } from '../src/interativa/hero-context'
import type { IndexManifest, VaultDoc } from '../src/data/types'

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const vaultDataDir = path.join(path.dirname(appDir), 'vault-data')
const manifest = JSON.parse(fs.readFileSync(path.join(vaultDataDir, 'index.json'), 'utf8')) as IndexManifest
const catalog = buildCatalog(manifest)
const readDoc = (id: string) =>
  JSON.parse(fs.readFileSync(path.join(vaultDataDir, `${id}.json`), 'utf8')) as VaultDoc

/** Mesmo caminho do hook: FM → alvos → docs resolvidos → descriptors. */
function descritoresDo(fm: Record<string, unknown>) {
  const docs = collectEffectTargets(fm).flatMap((t) => {
    const r = catalog.resolve(t)
    return r.kind === 'doc' ? [readDoc(r.id)] : []
  })
  return sharedAllyDescriptors('Bardo', fm, docs)
}

describe('#597 Passos Rápidos compartilhado pelo grupo', () => {
  const carlos = readDoc('Sistema/Criaturas/Heróis/Carlos Facão de Andradas')
  const fm = carlos.frontmatter as Record<string, unknown>

  it('Bardo com Passos Rápidos em Magias.Lista → descriptor compartilhado', () => {
    const d = descritoresDo(fm).find((x) => x.label === 'Passos Rápidos')
    expect(d).toBeTruthy()
    expect(d!.sharedFrom).toBe('Bardo')
  })

  it('mesma magia só em Planejamento (fora de Magias.Lista) → não sai', () => {
    const clone = JSON.parse(JSON.stringify(fm)) as Record<string, any>
    for (const escola of clone.Magias.Lista)
      escola.Lista = (escola.Lista ?? []).filter((e: Record<string, unknown>) => !('[[Passos Rápidos]]' in e))
    clone.Planejamento = { Niveis: { '5': { Magias: ['[[Passos Rápidos]]'] } } }
    expect(descritoresDo(clone).find((x) => x.label === 'Passos Rápidos')).toBeUndefined()
  })
})
