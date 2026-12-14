// Regras sobre ATAQUES DESARMADOS (`Ataques.Lista.{Desarmadas}.<Campo>`, ex.:
// Pulseira da Potência). Desarmado = ataque que não ocupa mão (`mãos: 0` na
// nota da arma): o Ataque Desarmado, as armas naturais e as especiais da Arte
// Marcial. Arma Monástica e Corpo em Sintonia (Vento) liberam técnicas de
// desarmado com arma, mas não este bônus (autor das regras, 2026-12-14).
import type { VaultDoc } from '../data/types'
import { docField, fmPath, num, str, wikiTarget } from '../components/ficha/hero-model'

const REGRA_RX = /^(?:Ataques|Inventario\.Armas)\.Lista\.\{Desarmadas\}\.(\w+)$/
const LISTAS = [
  ['Ataques', 'Lista'],
  ['Inventario', 'Armas', 'Lista'],
] as const

const regrasDe = (calculated: Record<string, unknown>) =>
  Object.entries(calculated).flatMap(([chave, valor]) => {
    const campo = REGRA_RX.exec(chave)?.[1]
    return campo ? [[campo, valor] as const] : []
  })

const nomeDe = (valor: unknown): string => wikiTarget(str(valor)) || str(valor).trim()

/** Quais das armas citadas são desarmadas — só lê as notas quando há regra
 *  `{Desarmadas}` pra aplicar. */
export async function armasDesarmadas(
  calculated: Record<string, unknown>,
  nomes: readonly unknown[],
  resolver: (nome: string) => Promise<VaultDoc | null | undefined>,
): Promise<Set<string>> {
  const out = new Set<string>()
  if (!regrasDe(calculated).length) return out
  for (const nome of new Set(nomes.map(nomeDe).filter(Boolean))) {
    const maos = docField((await resolver(nome)) ?? undefined, 'mãos')
    if (maos !== undefined && maos !== '' && Number(maos) === 0) out.add(nome)
  }
  return out
}

/** Escreve nas linhas desarmadas os valores das regras `{Desarmadas}` — o
 *  merge não as distribui porque precisa da nota de cada arma. Muta o derivado,
 *  trocando as linhas tocadas por cópias. */
export function aplicarRegrasDeDesarmados(
  derivedFm: Record<string, unknown>,
  calculated: Record<string, unknown>,
  desarmadas: ReadonlySet<string> | undefined,
): void {
  const regras = regrasDe(calculated)
  if (!regras.length || !desarmadas?.size) return
  for (const caminho of LISTAS) {
    const linhas = fmPath(derivedFm, ...caminho) as Record<string, unknown>[] | undefined
    if (!Array.isArray(linhas)) continue
    const novas = linhas.map((linha) => {
      if (!desarmadas.has(nomeDe(linha['Nome']))) return linha
      const nova = { ...linha }
      for (const [campo, valor] of regras) nova[campo] = campo === 'Atributo' ? String(valor) : num(valor)
      return nova
    })
    const pai = caminho
      .slice(0, -1)
      .reduce((o, k) => (o[k] = { ...(o[k] as object) }) as Record<string, unknown>, derivedFm)
    pai['Lista'] = novas
  }
}
