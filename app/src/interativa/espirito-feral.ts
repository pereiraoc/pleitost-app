// ESPÍRITO FERAL do Druida Xamã — nota Tradição Druídica (Xamã) e a secundária
// Espírito Feral Menor. É uma INVOCAÇÃO (mesmo estado do Amálgama das Sombras),
// mas o bloco depende da forma escolhida e ele não tem vida própria: o dano sai
// da EH do Xamã. O Xamã não se transforma.
import type { VaultDoc } from '../data/types'
import {
  PROF_DICE,
  danoArmaDisplay,
  fmOf,
  fmPath,
  num,
  parseDanoArma,
  rowMod,
  str,
  type ProfRow,
} from '../components/ficha/hero-model'
import { PROF_BONUS, type RankLetter } from '../components/ficha/registry'
import { applyTarget } from './apply'
import { applyDanoCtx, computeDanoAdO, type DanoAdOResult } from './dano'
import { computeInterativaCtx } from './hero-context'
import { armaNatural, formasDasAcoes, profDruidica, soInvocaEspirito, type FormaFeral } from './forma-feral'
import type { EffectDescriptor } from './descriptor'

/** Chave da invocação em `Interativa.Invocacoes_Ativas`. */
export const ESPIRITO = 'Espírito Feral'
/** "Considerando FOR 1" e "AGI 1" (nota do Xamã). */
const FOR_ESPIRITO = 1
const AGI_ESPIRITO = 1

type RefDoc = (value: unknown) => VaultDoc | undefined
type Fm = Record<string, unknown>

/** Formas que o herói pode dar ao espírito (vazio pra quem não invoca). */
export function formasDoEspirito(fm: Fm, refDoc: RefDoc): FormaFeral[] {
  return soInvocaEspirito(fm) ? formasDasAcoes(fm, refDoc) : []
}

/** Categorias de ataque → armas naturais do espírito (FOR 1). */
export function armasDoEspirito(forma: FormaFeral): string[] {
  return forma.ataques.map((c) => armaNatural(c, FOR_ESPIRITO))
}

/** A Forma Menor não declara resistência (o Guardião menor não a recebe), mas o
 *  espírito menor usa a "resistência da forma": é a da forma cheia. */
export function formaCheia(label: string): string {
  return label.replace(/ Menor$/, '')
}
function resistenciaDaForma(forma: FormaFeral, refDoc: RefDoc): string | null {
  if (forma.resistencia) return forma.resistencia
  const blocos = fmOf(refDoc(`[[${formaCheia(forma.label)}]]`))['Efeitos_Interativos']
  if (!Array.isArray(blocos)) return null
  const forma_ = (blocos[0] as Fm | undefined)?.['forma'] as Fm | undefined
  return str(forma_?.['resistencia']).replace(/^\[\[|\]\]$/g, '') || null
}

const UM_ABAIXO: Record<RankLetter, RankLetter> = { N: 'N', A: 'N', E: 'A', M: 'E' }

export interface NumerosDoEspirito {
  Defesa: number
  Vigor: number
  Evasão: number
  Ímpeto: number
  Movimento: number
}

const linhas = (fm: Fm, ...path: string[]) => (fmPath(fm, ...path) ?? []) as ProfRow[]
const int = (fm: Fm) => num(fmPath(fm, 'Atributos', 'INT'))

/** Defesa e resistências: INT + proficiência druídica (um grau abaixo nas que
 *  não são da forma) + o bônus de item do Xamã. */
function numerosDoEspirito(fm: Fm, forma: FormaFeral, refDoc: RefDoc, movimentoExtra: number): NumerosDoEspirito {
  const druidica = profDruidica(fm) as RankLetter
  const daForma = resistenciaDaForma(forma, refDoc)
  const alvo = daForma === 'Evasão' ? 'Reflexo' : daForma
  const item = (nome: string) =>
    num(linhas(fm, 'Defesas_Resistencias', 'Lista').find((r) => str(r.Nome) === nome)?.Bonus_Item)
  const valor = (nome: string, prof: RankLetter) => 10 + int(fm) + PROF_BONUS[prof] + item(nome)
  const resistencia = (nome: string) => valor(nome, nome === alvo ? druidica : UM_ABAIXO[druidica])
  return {
    Defesa: valor('Defesa', druidica),
    Vigor: resistencia('Vigor'),
    Evasão: resistencia('Reflexo'),
    Ímpeto: resistencia('Ímpeto'),
    Movimento: forma.movimento + AGI_ESPIRITO + movimentoExtra,
  }
}

export interface AtaqueDoEspirito {
  nome: string
  acerto: number
  dano: string
  ado: DanoAdOResult | null
  propriedades: string[]
}

export interface EspiritoCalculado {
  numeros: NumerosDoEspirito
  ataques: AtaqueDoEspirito[]
  manobra: number
  /** Efeitos ligados sobre o espírito (Aspectos, Oportunidade Feral). */
  ctx: ReturnType<typeof computeInterativaCtx>['ctx']
  aspectos: EffectDescriptor[]
}

/** O stat block do espírito. `bonusDesarmado` = bônus de item de ataques
 *  desarmados do Xamã (Pulseira da Potência). */
export function calcularEspirito({
  fm,
  forma,
  refDoc,
  bonusDesarmado,
}: {
  fm: Fm
  forma: FormaFeral
  refDoc: RefDoc
  bonusDesarmado: number
}): EspiritoCalculado {
  const inter = (fm['Interativa'] ?? {}) as Fm
  const prof = (str(fmPath(fm, 'Ataques', 'Proficiencia')) || 'N') as RankLetter
  const armas = armasDoEspirito(forma)
  // Ficha própria do espírito: só os ataques naturais e as TÉCNICAS do Xamã
  // (aspectos e o que depende da forma). Condições e tesouros dele não vão.
  const fmEspirito: Fm = {
    Nível: fm['Nível'],
    Atributos: { INT: int(fm), FOR: FOR_ESPIRITO, AGI: AGI_ESPIRITO, PRE: num(fmPath(fm, 'Atributos', 'PRE')) },
    Habilidades: { Lista: [] },
    Magias: { EM: num(fmPath(fm, 'Magias', 'EM')) },
    Tecnicas: fm['Tecnicas'],
    // a forma do espírito conta como ligada: é dela que os Aspectos dependem
    Acoes: { Lista: [{ [`[[${forma.label}]]`]: 'Forma' }] },
    Ataques: { Proficiencia: prof, Lista: [] },
    Inventario: { Armas: { Lista: armas.map((n) => ({ Nome: `[[${n}]]`, Atributo: 'INT', Bonus_Item: bonusDesarmado })) } },
    Interativa: {
      Efeitos_Ativos: { ...((inter['Efeitos_Ativos'] ?? {}) as Fm), [forma.label]: { on: true } },
      Seletores: inter['Seletores'] ?? {},
    },
  }
  const { ctx, descriptors } = computeInterativaCtx({
    fm: fmEspirito,
    refDoc,
    condicaoDocs: [],
    extraDocs: [],
    emForma: true,
  })
  const ataques = armas.map((nome): AtaqueDoEspirito => {
    const nota = fmOf(refDoc(`[[${nome}]]`))
    const bruto = str(nota['dano']).replace(/^"|"$/g, '')
    const calc = parseDanoArma(bruto)
    const res = calc.die
      ? applyDanoCtx(
          { baseDice: calc.dice, profDice: PROF_DICE[prof] ?? 0, dieSize: calc.die, offset: calc.offset },
          ctx,
          nome,
        )
      : null
    const props = nota['propriedades']
    return {
      nome,
      acerto:
        rowMod({ Nome: nome, Atributo: 'INT', Proficiencia: prof, Bonus_Item: bonusDesarmado }, { INT: int(fm) }) +
        applyTarget(ctx, { kind: 'attack', attr: 'INT', sourceId: nome }).delta,
      dano: res ? res.display : danoArmaDisplay(bruto, prof),
      ado: res && prof !== 'N' ? computeDanoAdO({ ...res.adoInput, prof: prof as 'A' | 'E' | 'M' }) : null,
      propriedades: (Array.isArray(props) ? props.map(str) : []).map((p) => p.replace(/^\[\[([^\]|]+\|)?|\]\]$/g, '')),
    }
  })
  const manobras = linhas(fm, 'Ataques', 'Lista').find((r) => str(r.Nome) === 'Manobras')
  return {
    numeros: numerosDoEspirito(fm, forma, refDoc, applyTarget(ctx, { kind: 'number', key: 'movimento' }).delta),
    ataques,
    manobra:
      int(fm) +
      PROF_BONUS[prof] +
      num(manobras?.Bonus_Item) +
      applyTarget(ctx, { kind: 'number', key: 'manobra' }).delta,
    ctx,
    aspectos: descriptors.filter((d) => d.tipo === 'Estado' && d.aplicacao === 'AtaqueNatural'),
  }
}

/** Dano além da EH que o Xamã tinha: Atordoado a cada 4 (6 no 4º nível, 8 no
 *  7º), até 3. */
export function atordoadoDoExcesso(excesso: number, nivel: number): number {
  const limiar = nivel >= 7 ? 8 : nivel >= 4 ? 6 : 4
  return Math.min(3, Math.floor(Math.max(0, excesso) / limiar))
}
