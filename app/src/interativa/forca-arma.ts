// Propriedade `Força X` — a regra é a nota Regras/Propriedades/Força X:
//   corpo a corpo: −1 no ataque e no dano por ponto de FOR que falta;
//   distância sem Recarga: −2 no dano e −5 no alcance por ponto;
//   distância com Recarga: só muda as ações de recarregar (o app não controla).
// As exceções vêm do texto de outras notas e estão todas aqui.
import { fmPath, heroAtributos, listaEntries, str, wikiTarget } from '../components/ficha/hero-model'

export interface ArmaDaForca {
  nome: string
  grupo: string
  /** Rótulos das propriedades ('Força 3', 'Duas-mãos', 'Recarga 2'…). */
  propriedades: readonly string[]
  /** Empunhada com as duas mãos. */
  duasMaos?: boolean
}

export interface PenalidadeDeForca {
  ataque: number
  dano: number
  alcance: number
  requisito: number
  /** FOR considerada (com o bônus do Combatente, quando vale). */
  forca: number
}

/** Estratagema (Combatente): FOR 1 maior só nestas armas. */
const ARMAS_DO_COMBATENTE = ['Espada Curta', 'Espada Curva', 'Rapieira', 'Alfange', 'Lança', 'Pique', 'Alabarda']
/** Corpo em Sintonia (Vento): perdem a Força (além dos arcos). */
const ESPADAS_DO_VENTO = ['Espada Curva', 'Espada Longa', 'Espada Bastarda']

export function penalidadeDeForca(
  fm: Record<string, unknown>,
  arma: ArmaDaForca,
): PenalidadeDeForca | null {
  const lida = arma.propriedades.map((p) => /^for[çc]a\s+(\d+)$/i.exec(p.trim())).find(Boolean)
  if (!lida) return null
  const nomes = (path: string) =>
    listaEntries(fmPath(fm, ...path.split('.'))).map((e) => e.target.split('/').pop()!)
  const habilidades = nomes('Habilidades.Lista')
  const tecnicas = nomes('Tecnicas.Lista')

  let requisito = Number(lida[1])
  // Arma Monástica: bordão pede 1 com uma mão e 2 com as duas
  if (arma.nome === 'Bordão' && tecnicas.includes('Arma Monástica')) requisito = arma.duasMaos ? 2 : 1
  // Corpo em Sintonia (Vento): só sem armadura
  const armadura = wikiTarget(str(fmPath(fm, 'Inventario', 'Armadura', 'Nome')))
  if (
    habilidades.includes('Corpo em Sintonia (Vento)') &&
    (!armadura || armadura === 'Sem Armadura') &&
    (ESPADAS_DO_VENTO.includes(arma.nome) || arma.nome.startsWith('Arco'))
  )
    return null

  let forca = heroAtributos(fm).values['FOR'] ?? 0
  if (habilidades.includes('Estratagema (Combatente)') && ARMAS_DO_COMBATENTE.includes(arma.nome)) forca += 1

  const falta = requisito - forca
  if (falta <= 0) return null
  const distancia = arma.grupo.startsWith('d-')
  if (distancia && arma.propriedades.some((p) => /^recarga\b/i.test(p.trim()))) return null
  return distancia
    ? { ataque: 0, dano: -2 * falta, alcance: -5 * falta, requisito, forca }
    : { ataque: -falta, dano: -falta, alcance: 0, requisito, forca }
}
