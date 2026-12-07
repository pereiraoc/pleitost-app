// A nota-hub das Essências (FM `Ciclo_Elemental`) desenha o ciclo num <svg> cru,
// que o Obsidian renderiza e o app não (markdown sem HTML — saía como texto).
// Troca o desenho pelo fence do Círculo das Essências, interativo.
import type { VaultDoc } from '../../data/types'

export const FENCE_CIRCULO = 'circulo-essencias'

export function trocarSvgDoCiclo(doc: VaultDoc, body: string): string {
  if (!(doc.frontmatter as Record<string, unknown> | undefined)?.['Ciclo_Elemental']) return body
  return body.replace(/<svg[\s\S]*?<\/svg>/g, `\n\`\`\`${FENCE_CIRCULO}\n\`\`\`\n`)
}
