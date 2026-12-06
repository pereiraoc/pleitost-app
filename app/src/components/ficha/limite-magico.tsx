// UI do LIMITE DE EQUIPAMENTOS MÁGICOS (rules/equipamentos-magicos): indicador
// "N / LIMITE" com tooltip do cálculo (hover no desktop, tap no celular — o
// mesmo TipHover/breakdown das demais fichas) e o botão de ativo/inativo de
// cada item. Acima do limite SÓ sinaliza; a escolha de desativar é do jogador.
import { useMemo, type CSSProperties } from 'react'
import { useHeroRules } from '../../rules/useHeroRules'
import { useHeroModel, type HeroModel } from '../../data/useHeroModel'
import type { VaultDoc } from '../../data/types'
import {
  calcularEquipamentosMagicos,
  lerRegraLimite,
  NOTA_REGRA_LIMITE,
  nivelEPre,
  POLITICA_POR_CATEGORIA,
  ROTULO,
  type FonteItem,
  type ItemLimite,
  type ResultadoLimite,
} from '../../rules/equipamentos-magicos'
import { reskinText } from '../../data/reskin'
import { clip } from './bits'
import { escapeHtml, renderBreakdownHtml, TipHover, type BreakdownPart } from './tooltips'
import { tokens } from './registry'
import type { HeroRefs } from './useHeroRefs'

/** Resultado do limite pro herói da ficha (FM salvo + nível/PRE derivados). */
export function useLimiteMagico(doc: VaultDoc, refs: HeroRefs): { model: HeroModel; resultado: ResultadoLimite } {
  const model = useHeroModel(doc, 'inventario')
  const rules = useHeroRules(model.fm)
  const regra = useMemo(() => lerRegraLimite(refs.refDoc(NOTA_REGRA_LIMITE)), [refs])
  const { nivel, pre } = nivelEPre(rules?.derivedFm ?? model.fm, regra?.atributo)
  const resultado = useMemo(
    () => calcularEquipamentosMagicos({ fm: model.fm, nivel, pre, docDe: refs.refDoc, regra }),
    [model.fm, nivel, pre, refs, regra],
  )
  return { model, resultado }
}

/** O item `fonte`/`indice` no resultado (conta ou não), ou undefined. */
export function itemDoLimite(r: ResultadoLimite, fonte: FonteItem, indice: number): ItemLimite | undefined {
  return [...r.contam, ...r.naoContam].find((x) => x.fonte === fonte && x.indice === indice)
}

/** Esse item tem controle de ativo/inativo? (categoria que a regra limita) */
export function temControleDeAtivo(item: ItemLimite | undefined): item is ItemLimite {
  return !!item && item.controle
}

function linha(label: string, tone?: 'pos' | 'neg'): BreakdownPart {
  return { emoji: '', label, value: 0, noValue: true, labelHtml: true, ...(tone ? { tone } : {}) }
}

/** HTML do tooltip: de onde vem o limite + o que conta + o que não conta. */
export function limiteTipHtml(r: ResultadoLimite): string {
  const o = r.origem
  const faixa = `base ${o.base} (a partir do nível ${o.aPartirDoNivel})`
  const preTxt = o.pre >= 0 ? `+ ${o.atributo} ${o.pre}` : `− ${o.atributo} ${Math.abs(o.pre)}`
  const item = (x: ItemLimite) => `${escapeHtml(reskinText(x.nome))} <em>— ${escapeHtml(x.motivo)}</em>`
  const parts: BreakdownPart[] = [
    linha(`<strong>${ROTULO.limite}</strong> ${r.limite} = ${faixa} ${preTxt} (nível ${o.nivel})`),
    linha(`<strong>${ROTULO.contam}</strong> (${r.contam.length})`),
    ...(r.contam.length ? r.contam.map((x) => linha(`• ${item(x)}`)) : [linha('<em>nenhum</em>')]),
  ]
  if (r.naoContam.length) {
    parts.push(linha(`<strong>${ROTULO.naoContam}</strong> (${r.naoContam.length})`))
    parts.push(...r.naoContam.map((x) => linha(`• ${item(x)}`)))
  }
  if (r.excesso > 0) parts.push(linha(`<strong>${r.excesso} acima.</strong> ${ROTULO.acima}`, 'neg'))
  return renderBreakdownHtml({
    headerEmoji: tokens.emojis.bonusType.Item,
    title: `${ROTULO.indicador} ${r.contam.length} / ${r.limite}`,
    total: r.contam.length,
    parts,
    hideTotal: true,
  })
}

/** Indicador "EQUIPAMENTOS MÁGICOS N / LIMITE" (alerta quando acima). */
export function LimiteMagicoIndicador({ resultado: r }: { resultado: ResultadoLimite }) {
  const acima = r.excesso > 0
  const cor = acima ? 'var(--red)' : 'var(--muted)'
  return (
    <div
      data-limite-magico={acima ? 'acima' : 'ok'}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '8px 10px',
        margin: '6px 0 4px',
        border: `1px solid ${acima ? 'var(--red)' : 'var(--line2)'}`,
        background: acima ? 'color-mix(in srgb, var(--red) 10%, var(--card))' : 'var(--card)',
        clipPath: clip(8),
      }}
    >
      <TipHover html={limiteTipHtml(r)} always style={{ alignSelf: 'flex-start' }}>
        <span
          role="button"
          tabIndex={0}
          aria-label={`${reskinText(ROTULO.indicador)}: ${r.contam.length} de ${r.limite}. Toque para ver o cálculo.`}
          style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}
        >
          <span style={{ fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 700, letterSpacing: '.06em', color: cor }}>
            {reskinText(ROTULO.indicador).toUpperCase()}
          </span>
          <span data-limite-contagem="" style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 800, color: acima ? 'var(--red)' : 'var(--text)' }}>
            {r.contam.length} / {r.limite}
          </span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>ⓘ</span>
        </span>
      </TipHover>
      {acima ? (
        <span data-limite-alerta="" style={{ fontSize: 12.5, color: 'var(--red)' }}>
          {r.excesso} {r.excesso === 1 ? 'item acima' : 'itens acima'} do limite. {ROTULO.acima}
        </span>
      ) : null}
    </div>
  )
}

/** Botão de ativo/inativo de um item. `imbuicao` troca os rótulos (a imbuição
 *  sempre dá o bônus; o botão liga/desliga os efeitos ativáveis). */
export function AtivoToggle({
  item,
  onToggle,
  compact,
}: {
  item: ItemLimite
  onToggle: () => void
  compact?: boolean
}) {
  const imbuicao = POLITICA_POR_CATEGORIA[item.categoria] === 'ativavel'
  const rotulo = item.ativo
    ? imbuicao ? ROTULO.efeitosEmUso : ROTULO.vestido
    : imbuicao ? ROTULO.soBonus : ROTULO.inativo
  const base: CSSProperties = {
    fontFamily: 'var(--mono)',
    fontSize: compact ? 9 : 10,
    letterSpacing: '.06em',
    padding: compact ? '4px 7px' : '5px 10px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    clipPath: clip(6),
    // imbuição desligada ("SÓ O BÔNUS") em vermelho; equipamento INATIVO segue esmaecido
    color: item.ativo ? 'var(--accent)' : imbuicao ? 'var(--red)' : 'var(--muted)',
    background: item.ativo ? 'color-mix(in srgb, var(--accent) 10%, transparent)' : 'transparent',
    border: item.ativo
      ? '1px solid color-mix(in srgb,var(--accent) 45%,var(--line2))'
      : `1px dashed ${imbuicao ? 'var(--red)' : 'var(--line2)'}`,
  }
  return (
    <button
      type="button"
      data-ativo-toggle={item.ativo ? 'ativo' : 'inativo'}
      aria-pressed={item.ativo}
      aria-label={`${reskinText(item.nome)}: ${rotulo.toLowerCase()}`}
      title={item.motivo}
      onClick={onToggle}
      style={base}
    >
      {rotulo}
    </button>
  )
}
