// Cartão do ESPÍRITO FERAL na aba de Invocações, e a linha dele no painel do
// mestre. Contas em interativa/espirito-feral.ts.
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { VaultDoc } from '../../data/types'
import { reskinName, reskinText } from '../../data/reskin'
import { useHeroModel } from '../../data/useHeroModel'
import { useHeroRules } from '../../rules/useHeroRules'
import type { InterativaCtxState } from '../../interativa/useInterativaCtx'
import {
  ESPIRITO,
  atordoadoDoExcesso,
  calcularEspirito,
  formasDoEspirito,
  type EspiritoCalculado,
} from '../../interativa/espirito-feral'
import { elementosDoCirculo, profDruidica, repartirEmDosAspectos, type FormaFeral } from '../../interativa/forma-feral'
import { genId, invocStatEmoji, invocacoesAtivas } from '../../interativa/invocacao'
import { applyTarget } from '../../interativa/apply'
import { isEfeitoOn } from '../../interativa/state'
import type { EffectDescriptor } from '../../interativa/descriptor'
import { ItemHover } from '../item-card'
import { useNamedDocs } from './useNamedDocs'
import { useVidaLocal } from './pop-panels'
import { useAcoesPorPericia } from './acoes-pericia'
import { clip } from './bits'
import { fmPath, num, signed, str, type ProfRow } from './hero-model'
import { PROF_BONUS, slugify, type RankLetter } from './registry'
import { wikiStrip } from './local-tip'
import { AspectoChip } from './AspectoChip'

const caixa: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 11,
  padding: '13px 16px',
  background: 'var(--panel)',
  border: '1px solid var(--line)',
  clipPath: clip(13),
}
const ficha: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 10px',
  background: 'var(--card)',
  border: '1px solid var(--line2)',
  fontSize: 12.5,
}
const fileira: CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }
const botao: CSSProperties = {
  padding: '7px 15px',
  background: 'color-mix(in srgb,var(--accent) 16%,var(--panel))',
  border: '1px solid color-mix(in srgb,var(--accent) 55%,var(--line2))',
  color: 'var(--text)',
  fontWeight: 600,
  fontSize: 13,
  cursor: 'pointer',
  clipPath: clip(8),
}

/** O stat block do espírito ativo, calculado. */
function CartaoDoEspirito({
  calc,
  forma,
  fm,
}: {
  calc: EspiritoCalculado
  forma: FormaFeral
  fm: Record<string, unknown>
}) {
  const acoesPorPericia = useAcoesPorPericia()
  const habilidade = useNamedDocs(forma.habilidades)
  const int = num(fmPath(fm, 'Atributos', 'INT'))
  const druidica = profDruidica(fm) as RankLetter
  // ações em que a forma se especializa: INT + proficiência druídica + o bônus
  // de item do Xamã na perícia da ação
  const pericias = (fmPath(fm, 'Pericias', 'Lista') ?? []) as ProfRow[]
  const acoes = forma.pericias.map((acao) => {
    const slug = [...acoesPorPericia].find(([, docs]) => docs.some((d) => d.basename === acao))?.[0]
    const row = pericias.find((p) => slugify(str(p.Nome)) === slug)
    const delta = slug
      ? applyTarget(calc.ctx, { kind: 'skill', pericia: slug, attr: 'INT' }).delta
      : 0
    return { acao, valor: int + PROF_BONUS[druidica] + num(row?.Bonus_Item) + delta }
  })
  const stats = Object.entries(calc.numeros) as Array<[string, number]>
  return (
    <>
      <div style={fileira}>
        {stats.map(([nome, valor]) => (
          <span key={nome} data-stat={nome} style={ficha}>
            <span>{invocStatEmoji(nome)}</span>
            <span style={{ fontSize: 9, color: 'var(--muted)', fontFamily: 'var(--mono)' }}>{nome.toUpperCase()}</span>
            <b style={{ fontFamily: 'var(--mono)' }}>{valor}</b>
          </span>
        ))}
      </div>
      {calc.ataques.map((a) => (
        <div key={a.nome} data-ataque-espirito={a.nome} style={fileira}>
          <span style={{ fontWeight: 600, minWidth: 130 }}>{reskinName(a.nome)}</span>
          <span style={ficha}>{signed(a.acerto)}</span>
          <span style={ficha}>⚔️ {a.dano}</span>
          {a.ado ? <span style={ficha}>AdO {a.ado.display}</span> : null}
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{a.propriedades.map(reskinText).join(' · ')}</span>
        </div>
      ))}
      <div style={fileira}>
        <span style={{ fontWeight: 600 }}>Manobras {signed(calc.manobra)}</span>
        {forma.manobras.map((m) => (
          <span key={m} style={ficha}>
            {reskinName(m)}
          </span>
        ))}
      </div>
      <div style={fileira}>
        {acoes.map((a) => (
          <span key={a.acao} style={ficha}>
            {reskinName(a.acao)} <b style={{ fontFamily: 'var(--mono)' }}>{signed(a.valor)}</b>
          </span>
        ))}
      </div>
      <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
        Demais perícias: {signed(int)} (INT, sem proficiência), mais os seus bônus de item.
      </span>
      {forma.habilidades.length ? (
        <div style={fileira}>
          {forma.habilidades.map((h) => (
            <ItemHover key={h} doc={habilidade(h)} fullBody>
              <span style={{ ...ficha, color: 'var(--blue)' }}>{reskinName(h)}</span>
            </ItemHover>
          ))}
        </div>
      ) : null}
      {forma.beneficios ? (
        <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
          {reskinText(wikiStrip(forma.beneficios))}
        </span>
      ) : null}
    </>
  )
}

export function EspiritoFeralPanel({ doc, inter }: { doc: VaultDoc; inter: InterativaCtxState }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  const fm = rules?.derivedFm ?? model.fm
  const vida = useVidaLocal(doc)
  const formas = formasDoEspirito(fm, inter.refDoc)
  const ativas = invocacoesAtivas(fm)
  const inst = ativas[ESPIRITO]?.[0]
  const forma = formas.find((f) => f.label === inst?.forma) ?? null
  const efeitos = (fmPath(fm, 'Interativa', 'Efeitos_Ativos') ?? {}) as Record<string, unknown>
  const seletores = (fmPath(fm, 'Interativa', 'Seletores') ?? {}) as Record<string, unknown>
  const [escolha, setEscolha] = useState('')
  const [dano, setDano] = useState('')
  const [atordoado, setAtordoado] = useState(0)
  const eh = vida.moral + vida.temp

  const calc = useMemo(
    () =>
      forma
        ? calcularEspirito({
            fm,
            forma,
            refDoc: inter.refDoc,
            bonusDesarmado: num(rules?.calculated?.['Ataques.Lista.{Desarmadas}.Bonus_Item']),
          })
        : null,
    [fm, forma, inter.refDoc, rules],
  )

  // dissipar leva junto os aspectos que encantavam o espírito
  const dissipar = () => {
    const resto = { ...ativas }
    delete resto[ESPIRITO]
    model.setVolatile('Interativa.Invocacoes_Ativas', resto)
    const nextEfeitos = { ...efeitos }
    for (const a of calc?.aspectos ?? []) delete nextEfeitos[a.label]
    model.setVolatile('Interativa.Efeitos_Ativos', nextEfeitos)
  }
  // EH zerada por qualquer motivo dissipa o espírito
  useEffect(() => {
    if (inst && vida.moralMax > 0 && eh <= 0) dissipar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst, eh, vida.moralMax])

  const invocar = () => {
    const nome = escolha || formas[0]?.label
    if (!nome || eh <= 0) return
    setAtordoado(0)
    model.setVolatile('Interativa.Invocacoes_Ativas', {
      ...ativas,
      [ESPIRITO]: [{ id: genId(ESPIRITO), potencia: 0, vitalidade: 0, moralTemporaria: 0, forma: nome }],
    })
  }
  // o dano no espírito é dano na EH do Xamã (a temporária sai primeiro)
  const ferir = () => {
    const n = Math.max(0, Math.floor(Number(dano)))
    if (!n) return
    const daTemp = Math.min(vida.temp, n)
    const daMoral = Math.min(vida.moral, n - daTemp)
    model.setVolatile('Interativa.Recursos_Restantes.Moral_Temporaria', vida.temp - daTemp)
    model.setVolatile('Interativa.Recursos_Restantes.Moral', vida.moral - daMoral)
    setAtordoado(atordoadoDoExcesso(n - daTemp - daMoral, num(fm['Nível']) || 1))
    setDano('')
  }

  const aspectos = [...new Map((calc?.aspectos ?? []).map((d) => [d.label, d])).values()]
  const emMaxima = num(fmPath(fm, 'Magias', 'EM'))
  const emAspectos = repartirEmDosAspectos(aspectos, efeitos, seletores, emMaxima)
  const toggleAspecto = (d: EffectDescriptor) => {
    const next = { ...efeitos }
    if (isEfeitoOn(next[d.label])) delete next[d.label]
    else {
      next[d.label] = { on: true }
      const sel = { ...seletores }
      if (d.numericSelector) sel[`${d.label}::${d.numericSelector.label}`] ??= d.numericSelector.min
      const circulo = elementosDoCirculo(fm)
      for (const s of d.selectors) {
        sel[`${d.label}::${s.label}`] ??= s.options.find((o) => circulo.includes(o)) ?? s.options[0]
      }
      model.setVolatile('Interativa.Seletores', sel)
    }
    model.setVolatile('Interativa.Efeitos_Ativos', next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {atordoado ? (
        <div role="status" style={{ ...caixa, borderColor: 'var(--red)' }}>
          Espírito dissipado pelo dano excedente: você fica Atordoado {atordoado}.
        </div>
      ) : null}
      {inst && forma && calc ? (
        <div data-espirito={forma.label} style={caixa}>
          <div style={fileira}>
            <b style={{ flex: 1, fontSize: 15 }}>
              {forma.iconeLigado} {reskinName(ESPIRITO)} — {reskinName(forma.label)}
            </b>
            <button onClick={dissipar} style={{ ...botao, fontSize: 12 }}>
              Dissipar
            </button>
          </div>
          <div style={fileira}>
            <span style={{ fontSize: 12.5 }}>
              Sem vida própria — o dano sai da sua EH: <b>{eh}</b>
            </span>
            <input
              type="number"
              min={0}
              aria-label="Dano no espírito"
              value={dano}
              onChange={(e) => setDano(e.target.value)}
              style={{ width: 70, background: 'var(--card)', border: '1px solid var(--line2)', color: 'var(--text)', padding: '5px 8px' }}
            />
            <button onClick={ferir} style={botao}>
              Aplicar dano
            </button>
          </div>
          {aspectos.length ? (
            <div style={fileira}>
              {aspectos.map((d) => (
                <AspectoChip
                  key={d.label}
                  desc={d}
                  on={emAspectos.porAspecto.has(d.label) || (!d.numericSelector && isEfeitoOn(efeitos[d.label]))}
                  investido={emAspectos.porAspecto.get(d.label)}
                  emLivre={emMaxima - emAspectos.usado + (emAspectos.porAspecto.get(d.label) ?? 0)}
                  seletores={seletores}
                  onToggle={() => toggleAspecto(d)}
                  onSel={(chave, valor) => model.setVolatile('Interativa.Seletores', { ...seletores, [chave]: valor })}
                />
              ))}
            </div>
          ) : null}
          {aspectos.length ? (
            <span style={{ fontSize: 12, color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
              EM nos aspectos: {emAspectos.usado} de {emMaxima}
            </span>
          ) : null}
          <CartaoDoEspirito calc={calc} forma={forma} fm={fm} />
        </div>
      ) : (
        <div style={{ ...caixa, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ flex: 1 }}>🐾 {reskinName(ESPIRITO)}</b>
          <select
            aria-label="Forma do espírito"
            value={escolha || formas[0]?.label || ''}
            onChange={(e) => setEscolha(e.target.value)}
            style={{ background: 'var(--card)', border: '1px solid var(--line2)', color: 'var(--text)', padding: '6px 8px' }}
          >
            {formas.map((f) => (
              <option key={f.label} value={f.label}>
                {reskinName(f.label)}
              </option>
            ))}
          </select>
          <button onClick={invocar} disabled={eh <= 0} style={{ ...botao, opacity: eh <= 0 ? 0.5 : 1 }}>
            Invocar espírito
          </button>
        </div>
      )}
    </div>
  )
}

/** Painel do mestre: o espírito ativo de um combatente. */
export function EspiritoNoRoster({
  doc,
  forma: nomeForma,
  inter,
}: {
  doc: VaultDoc
  forma: string
  inter: InterativaCtxState
}) {
  const rules = useHeroRules(doc.frontmatter)
  const fm = rules?.derivedFm ?? doc.frontmatter
  const forma = formasDoEspirito(fm, inter.refDoc).find((f) => f.label === nomeForma)
  if (!forma || !inter.loaded) return null
  const calc = calcularEspirito({
    fm,
    forma,
    refDoc: inter.refDoc,
    bonusDesarmado: num(rules?.calculated?.['Ataques.Lista.{Desarmadas}.Bonus_Item']),
  })
  const mono: CSSProperties = { fontFamily: 'var(--mono)', fontSize: 9.5, color: 'var(--muted)' }
  return (
    <div data-espirito-roster="" style={{ ...caixa, gap: 3, padding: '7px 10px' }}>
      <span style={{ fontSize: 12.5, fontWeight: 700 }}>
        ↳ {forma.iconeLigado} {reskinName(ESPIRITO)} — {reskinName(forma.label)}
      </span>
      <span style={mono}>
        {Object.entries(calc.numeros)
          .map(([n, v]) => `${invocStatEmoji(n)} ${v}`)
          .join('  ')}
      </span>
      {calc.ataques.map((a) => (
        <span key={a.nome} style={mono}>
          ⚔️ {reskinName(a.nome)} {signed(a.acerto)} · {a.dano}
        </span>
      ))}
      <span style={mono}>dano sai da EH do dono</span>
    </div>
  )
}
