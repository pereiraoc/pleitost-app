// Monitor dos RECURSOS DE COMBATE (dados de comando do Comandante…) na aba
// COMBATE. A definição é 100% das notas (interativa/recursos-combate.ts:
// `recurso_combate*::` — quem tem, limite do fim do turno, quanto recebe ao
// rolar iniciativa); o efeito numérico (Domínio Marcial +1 Defesa/Atacar) é
// do motor da Interativa via guard `recurso:`. Aqui só o visual — a mesma
// linguagem da barra do ESCUDO e dos losangos de EM da aba — e os ganchos:
//   - manual: −/+ e os losangos (como a EM), NOVO COMBATE (= iniciativa) e
//     FIM DO COMBATE (perde todos);
//   - sessão: o herói publicado entra no combate do mestre (INICIAR) → vai ao
//     valor de iniciativa; volta pra Mesa (PARAR) → zera. O combate aplicado
//     fica marcado na ficha (canal session) pra não reaplicar.
// O valor vive em `Interativa.Recursos_Restantes.<Chave>` (autosave volátil,
// como Vida/EM/Escudo).
import { useCallback, useEffect, useMemo, type CSSProperties } from 'react'
import type { VaultDoc } from '../../data/types'
import { useHeroModel, type HeroModel } from '../../data/useHeroModel'
import { useHeroRules } from '../../rules/useHeroRules'
import { characterNaSessao, useLiveSelector } from '../../data/session-repo/live-session'
import { reskinName, reskinText } from '../../data/reskin'
import { ItemHover } from '../item-card'
import { clip } from './bits'
import { TipHover, renderBreakdownHtml } from './tooltips'
import { COND_GRUPOS, RECURSO_COMBATE_ICONE, tokens } from './registry'
import { docField, str } from './hero-model'
import type { HeroRefs } from './useHeroRefs'
import type { InterativaCtxState } from '../../interativa/useInterativaCtx'
import {
  acoesDoRecurso,
  ajusteRecursoWrite,
  efeitosDoRecurso,
  excedeLimite,
  fimCombateWrites,
  ganchoCombateDaSessao,
  inicioCombateWrites,
  pathRecursoCombate,
  podeConsumir,
  recursosCombateDoHeroi,
  valorRecursoCombate,
  type RecursoCombateDef,
  type RecursoWrite,
} from '../../interativa/recursos-combate'

/** Canal session da ficha: id do combate da sessão já aplicado. */
const MARCADOR_COMBATE = 'combate.sessao'

const basename = (id: string) => id.split('/').pop() ?? id

function aplicar(model: HeroModel, writes: readonly RecursoWrite[]) {
  for (const [path, value] of writes) model.setVolatile(path, value)
}

/** Gancho da sessão (ver ganchoCombateDaSessao): idempotente — depois de
 *  aplicar, o marcador muda e o próximo render não faz nada. */
function useGanchoCombateDaSessao(doc: VaultDoc, defs: readonly RecursoCombateDef[], model: HeroModel) {
  const id = doc.id
  const naSessao = useLiveSelector(useCallback((l) => !!l?.sessionId && characterNaSessao(l, id), [id]))
  const combate = useLiveSelector(
    useCallback((l) => l?.characters.find((c) => c.characterPath === id)?.encounterId ?? null, [id]),
  )
  const marcador = str(model.session(MARCADOR_COMBATE)) || null
  useEffect(() => {
    if (!defs.length) return
    const g = ganchoCombateDaSessao(naSessao, combate, marcador)
    if (!g) return
    aplicar(model, g.tipo === 'inicio' ? inicioCombateWrites(defs) : fimCombateWrites(defs))
    model.setSession(MARCADOR_COMBATE, g.tipo === 'inicio' ? g.combate : null, 'imediato')
  }, [defs, naSessao, combate, marcador, model])
}

export function RecursosCombateRow({
  doc,
  refs,
  inter,
}: {
  doc: VaultDoc
  refs: HeroRefs
  inter: InterativaCtxState
}) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  // Mesmo FM que o contexto da Interativa lê (derivado; volátil intacto).
  const fm = rules?.derivedFm ?? model.fm
  const defs = inter.recursosCombate
  useGanchoCombateDaSessao(doc, defs, model)
  if (!defs.length) return null
  return (
    <>
      {defs.map((def) => (
        <RecursoCombateBar key={def.guarda} def={def} valor={valorRecursoCombate(fm, def)} model={model} refs={refs} inter={inter} />
      ))}
    </>
  )
}

const miniBtn = (enabled: boolean): CSSProperties => ({
  width: 32,
  height: 32,
  flex: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--card)',
  border: '1px solid color-mix(in srgb,var(--accent) 45%,var(--line2))',
  color: enabled ? 'var(--accent)' : 'var(--muted)',
  fontFamily: 'var(--mono)',
  fontWeight: 700,
  fontSize: 15,
  cursor: enabled ? 'pointer' : 'default',
  opacity: enabled ? 1 : 0.45,
})

/** Chip de ação no estilo dos ▶ INICIAR / ■ PARAR do combate da sala. */
const chipStyle = (tone: 'accent' | 'red'): CSSProperties => ({
  padding: '7px 12px',
  background: `color-mix(in srgb,var(--${tone}) 12%,transparent)`,
  border: `1px solid color-mix(in srgb,var(--${tone}) 45%,var(--line2))`,
  color: `var(--${tone})`,
  cursor: 'pointer',
  fontFamily: 'var(--mono)',
  fontSize: 10,
  letterSpacing: '.1em',
  clipPath: clip(5),
})

function RecursoCombateBar({
  def,
  valor,
  model,
  refs,
  inter,
}: {
  def: RecursoCombateDef
  valor: number
  model: HeroModel
  refs: HeroRefs
  inter: InterativaCtxState
}) {
  const nome = reskinText(def.nome)
  const set = (n: number) => model.setVolatile(pathRecursoCombate(def), Math.max(0, n))
  const excede = excedeLimite(def, valor)
  const efeitos = efeitosDoRecurso(inter.descriptors, def, valor)
  const slots = Math.max(def.limite ?? 0, valor)
  const dado = def.dado
  // Origem do tamanho do dado — nota a nota, no hover.
  const tipDado = dado
    ? renderBreakdownHtml({
        headerEmoji: RECURSO_COMBATE_ICONE,
        title: `${nome}: d${dado.faces}${dado.decisivo ? ` (d${dado.decisivo} em sucesso decisivo)` : ''}`,
        total: dado.faces,
        hideTotal: true,
        parts: dado.fontes.map((f) => ({ emoji: '', label: `${basename(f.nota)} — ${f.texto}`, value: 0, noValue: true })),
      })
    : null
  const positiva = COND_GRUPOS.find((g) => g.id === 'Positiva')!.cor
  // Origem dos números (limite / iniciativa) — nota a nota, no hover.
  const tip = renderBreakdownHtml({
    headerEmoji: RECURSO_COMBATE_ICONE,
    title: def.nome,
    total: valor,
    hideTotal: true,
    parts: def.fontes.flatMap((f) => [
      ...(f.limite !== undefined
        ? [{ emoji: '', label: `${basename(f.nota)} — mantém no fim do turno`, value: f.limite, unsigned: true }]
        : []),
      ...(f.iniciativa !== undefined
        ? [{ emoji: '', label: `${basename(f.nota)} — ao rolar iniciativa`, value: f.iniciativa }]
        : []),
    ]),
  })

  return (
    <div
      data-recurso-combate={def.chave}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '10px 12px',
        background: 'linear-gradient(135deg,var(--panel2),var(--panel))',
        border: `1px solid ${excede ? 'color-mix(in srgb,var(--red) 55%,var(--line2))' : 'var(--line2)'}`,
        clipPath: clip(14),
      }}
    >
      {/* Linha 1: rótulo (nota declarante no hover) · − N / limite + */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 16, lineHeight: 1, flex: 'none' }}>{RECURSO_COMBATE_ICONE}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <ItemHover doc={refs.refDoc(`[[${basename(def.notaDeclarante)}]]`)} fullBody>
            <span style={{ fontFamily: 'var(--mono)', fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>
              {nome.toUpperCase()}
            </span>
          </ItemHover>
        </span>
        {dado ? (
          <TipHover html={tipDado}>
            <span
              data-dado=""
              style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 700, color: 'var(--accent)', whiteSpace: 'nowrap' }}
            >
              {`d${dado.faces}`}
              {dado.decisivo ? (
                <span style={{ fontWeight: 400, color: 'var(--muted)' }}>{` · decisivo d${dado.decisivo}`}</span>
              ) : null}
            </span>
          </TipHover>
        ) : null}
        <button aria-label={`Diminuir ${nome}`} title={`Diminuir ${nome}`} disabled={valor <= 0} onClick={() => set(valor - 1)} style={miniBtn(valor > 0)}>
          {tokens.emojis.ui.Decrement}
        </button>
        <TipHover html={tip}>
          <span
            style={{
              fontFamily: 'var(--mono)',
              fontSize: 15,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              color: excede ? 'var(--red)' : 'var(--text)',
            }}
          >
            <span data-valor="">{valor}</span>
            {def.limite !== null ? (
              <>
                {' / '}
                <span data-limite="">{def.limite}</span>
              </>
            ) : null}
          </span>
        </TipHover>
        <button aria-label={`Aumentar ${nome}`} title={`Aumentar ${nome}`} onClick={() => set(valor + 1)} style={miniBtn(true)}>
          {tokens.emojis.ui.Increment}
        </button>
      </div>
      {/* Linha 2: dados (losangos como a EM) · efeitos que dependem deles · ganchos */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {Array.from({ length: slots }, (_, i) => {
            const on = i < valor ? 1 : 0
            // Acima do limite: o dado que vai ter que ser descartado no fim do turno.
            const cor = def.limite !== null && i >= def.limite ? 'var(--red)' : 'var(--accent)'
            return (
              <span
                key={i}
                onClick={() => set(valor === i + 1 ? i : i + 1)}
                title={nome}
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 4,
                  cursor: 'pointer',
                  background: `color-mix(in srgb,${cor} ${8 + on * 80}%,transparent)`,
                  border: `2px solid color-mix(in srgb,${cor} ${45 + on * 55}%,transparent)`,
                  boxShadow: on ? `0 0 10px color-mix(in srgb,${cor} 45%,transparent)` : 'none',
                  transition: 'background .12s,box-shadow .12s,border-color .12s',
                }}
              />
            )
          })}
        </span>
        {efeitos.map((e) => (
          <ItemHover key={e.label} doc={refs.refDoc(`[[${basename(e.sourceNote)}]]`)} fullBody>
            <span
              data-efeito-recurso={e.label}
              data-ativo={e.ativo ? 'sim' : 'nao'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 10px',
                fontWeight: 600,
                fontSize: 12,
                color: e.ativo ? positiva : 'var(--muted)',
                background: `color-mix(in srgb,${positiva} ${e.ativo ? 16 : 0}%,var(--panel))`,
                border: `1px solid color-mix(in srgb,${positiva} ${e.ativo ? 60 : 20}%,var(--line2))`,
                clipPath: 'polygon(0 0,100% 0,100% 100%,8px 100%,0 calc(100% - 8px))',
              }}
            >
              {reskinName(e.label)}
            </span>
          </ItemHover>
        ))}
        <span style={{ flex: 1 }} />
        {/* Os dois ganchos quebram juntos (nunca um sozinho na linha). */}
        <span style={{ display: 'inline-flex', gap: 8, flex: 'none' }}>
          <button
            onClick={() => aplicar(model, inicioCombateWrites([def]))}
            title={`Rolou iniciativa: ${nome} = ${def.iniciativa}`}
            style={chipStyle('accent')}
          >
            ▶ NOVO COMBATE
          </button>
          <button onClick={() => aplicar(model, fimCombateWrites([def]))} title={`Fim do combate: ${nome} = 0`} style={chipStyle('red')}>
            ■ FIM DO COMBATE
          </button>
        </span>
      </div>
      {excede ? (
        <div
          data-excede=""
          style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.08em', color: 'var(--red)' }}
        >
          FIM DO TURNO: DESCARTE ATÉ FICAR COM {def.limite}
        </div>
      ) : null}
    </div>
  )
}

/** Botão discreto na linha de uma ação/habilidade/técnica que CONCEDE ou CONSOME
 *  dados do recurso (declarado na nota: `recurso_combate_concede::`/`_consome::`,
 *  interativa/recursos-combate.ts). Aplica o ganho/gasto ao contador do monitor;
 *  consumir fica desabilitado sem dados suficientes. Não renderiza nada quando a
 *  nota não declara — o pré-filtro evita montar hooks pesados em toda linha. */
export function DadosComandoAcao({ doc, refs, nota }: { doc: VaultDoc; refs: HeroRefs; nota: VaultDoc | undefined }) {
  if (!nota) return null
  if (docField(nota, 'recurso_combate_concede') == null && docField(nota, 'recurso_combate_consome') == null) return null
  return <DadosComandoAcaoBtn doc={doc} refs={refs} nota={nota} />
}

function DadosComandoAcaoBtn({ doc, refs, nota }: { doc: VaultDoc; refs: HeroRefs; nota: VaultDoc }) {
  const model = useHeroModel(doc, 'combate')
  const rules = useHeroRules(model.fm)
  const fm = rules?.derivedFm ?? model.fm
  const defs = useMemo(() => recursosCombateDoHeroi(fm, refs.refDoc), [fm, refs])
  const acao = useMemo(() => acoesDoRecurso(fm, refs.refDoc).get(nota.id), [fm, refs, nota.id])
  const def = acao ? defs.find((d) => d.guarda === acao.guarda) : undefined
  if (!acao || !def) return null
  const valor = valorRecursoCombate(fm, def)
  const nome = reskinText(def.nome).toLowerCase()
  const tam = def.dado
    ? ` (d${def.dado.faces}${def.dado.decisivo ? `; d${def.dado.decisivo} em sucesso decisivo` : ''})`
    : ''
  const botao = (tipo: 'concede' | 'consome', qtd: number, quando: string | undefined) => {
    const gasta = tipo === 'consome'
    const habilitado = !gasta || podeConsumir(valor, qtd)
    const rotulo = gasta
      ? `Consome ${qtd} ${nome}${qtd > 1 ? 's' : ''}${habilitado ? '' : ` — você tem ${valor}`}`
      : `Concede ${qtd} ${nome}${qtd > 1 ? 's' : ''}${tam}`
    return (
      <button
        key={tipo}
        data-dados-tipo={tipo}
        aria-label={`${gasta ? 'Gastar' : 'Receber'} ${qtd} ${nome} — ${basename(nota.id)}`}
        title={quando ? `${rotulo} — ${quando}` : rotulo}
        disabled={!habilitado}
        onClick={() => model.setVolatile(...ajusteRecursoWrite(def, valor, gasta ? -qtd : qtd))}
        style={{
          padding: '1px 7px',
          background: 'var(--card)',
          border: '1px solid color-mix(in srgb,var(--accent) 45%,var(--line2))',
          color: habilitado ? 'var(--accent)' : 'var(--muted)',
          fontFamily: 'var(--mono)',
          fontWeight: 700,
          fontSize: 11,
          lineHeight: '16px',
          whiteSpace: 'nowrap',
          cursor: habilitado ? 'pointer' : 'default',
          opacity: habilitado ? 1 : 0.45,
          flex: 'none',
        }}
      >
        {RECURSO_COMBATE_ICONE} {gasta ? tokens.emojis.ui.Decrement : tokens.emojis.ui.Increment}
        {qtd}
      </button>
    )
  }
  return (
    <span data-dados-acao={basename(nota.id)} style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, flex: 'none' }}>
      {acao.consome ? botao('consome', acao.consome.qtd, acao.consome.quando) : null}
      {acao.concede ? botao('concede', acao.concede.qtd, acao.concede.quando) : null}
    </span>
  )
}
