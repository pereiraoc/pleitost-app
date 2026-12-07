// Monitor dos RECURSOS DE COMBATE (dados de comando do Comandante…), na
// sub-aba ATAQUES. A definição é 100% das notas (interativa/recursos-combate.ts:
// `recurso_combate*::`); o efeito numérico (Domínio Marcial +1 Defesa/Atacar) é
// do motor da Interativa via guard `recurso:`. Aqui só o visual e os ganchos:
//   - manual: −/+ como a EM; um espaço por dado (vazio ganha; clicar num que já
//     tem aumenta só ele, em verde, no formato do tamanho novo; de novo volta);
//   - sessão: o herói publicado entra no combate do mestre (INICIAR) → vai ao
//     valor de iniciativa; volta pra Mesa (PARAR) → zera. Montado na FICHA
//     (GanchoCombateSessao), vale em qualquer aba; o combate aplicado fica
//     marcado (canal session) pra não reaplicar;
//   - descansar/dormir zeram (descanso.ts).
// O valor vive em `Interativa.Recursos_Restantes.<Chave>` (+ `<Chave>_Buff`).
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
import { useInterativaCtx, type InterativaCtxState } from '../../interativa/useInterativaCtx'
import {
  acoesDoRecurso,
  ajusteRecursoWrites,
  alternarBuffWrite,
  dadosDoRecurso,
  efeitosDoRecurso,
  excedeLimite,
  fimCombateWrites,
  ganchoCombateDaSessao,
  inicioCombateWrites,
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

/** Gancho da sessão montado na ficha inteira: o INICIAR/PARAR do mestre vale
 *  com o jogador em qualquer aba. Só monta o contexto (caro) com o herói na
 *  sala, e só aplica depois das notas carregadas. */
export function GanchoCombateSessao({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  const id = doc.id
  const naSessao = useLiveSelector(useCallback((l) => !!l?.sessionId && characterNaSessao(l, id), [id]))
  return naSessao ? <GanchoNaSala doc={doc} refs={refs} /> : null
}

function GanchoNaSala({ doc, refs }: { doc: VaultDoc; refs: HeroRefs }) {
  const model = useHeroModel(doc, 'combate')
  const inter = useInterativaCtx(doc, refs)
  useGanchoCombateDaSessao(doc, inter.loaded ? inter.recursosCombate : SEM_RECURSOS, model)
  return null
}

const SEM_RECURSOS: readonly RecursoCombateDef[] = []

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
  if (!inter.recursosCombate.length) return null
  return (
    <>
      {inter.recursosCombate.map((def) => (
        <RecursoCombateBar key={def.guarda} def={def} fm={fm} model={model} refs={refs} inter={inter} />
      ))}
    </>
  )
}

/** Formato por tamanho do dado (viewBox 24×24). */
const FORMA_DADO: Record<number, string> = {
  4: '12,3 22,21 2,21',
  6: '4,4 20,4 20,20 4,20',
  8: '12,1 23,12 12,23 1,12',
  10: '12,1 22,10 12,23 2,10',
  12: '12,2 22,9.5 18,21.5 6,21.5 2,9.5',
}

function EspacoDado({
  indice,
  faces,
  estado,
  cor,
  title,
  onClick,
}: {
  indice: number
  faces: number
  estado: 'vazio' | 'normal' | 'buff'
  cor: string
  title: string
  onClick: () => void
}) {
  const cheio = estado !== 'vazio'
  return (
    <button
      data-dado-slot=""
      data-estado={estado}
      data-faces={faces}
      aria-label={`Dado ${indice + 1}: ${estado === 'vazio' ? 'vazio' : `d${faces}`}`}
      title={title}
      onClick={onClick}
      style={{ width: 30, height: 30, padding: 1, background: 'none', border: 'none', cursor: 'pointer', flex: 'none' }}
    >
      <svg
        viewBox="0 0 24 24"
        width="28"
        height="28"
        style={{ display: 'block', filter: cheio ? `drop-shadow(0 0 4px color-mix(in srgb,${cor} 55%,transparent))` : 'none' }}
      >
        <polygon
          points={FORMA_DADO[faces] ?? FORMA_DADO[6]}
          strokeWidth="2"
          strokeLinejoin="round"
          style={{
            fill: `color-mix(in srgb,${cor} ${cheio ? 88 : 8}%,transparent)`,
            stroke: `color-mix(in srgb,${cor} ${cheio ? 100 : 45}%,transparent)`,
          }}
        />
      </svg>
    </button>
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

function RecursoCombateBar({
  def,
  fm,
  model,
  refs,
  inter,
}: {
  def: RecursoCombateDef
  fm: Record<string, unknown>
  model: HeroModel
  refs: HeroRefs
  inter: InterativaCtxState
}) {
  const nome = reskinText(def.nome)
  const dados = dadosDoRecurso(fm, def)
  const valor = dados.length
  const ajustar = (delta: number) => aplicar(model, ajusteRecursoWrites(fm, def, delta))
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

  // Aumentado = o tamanho de sucesso decisivo que as notas declaram.
  const faces = dado?.faces ?? 6
  const facesBuff = dado?.decisivo ?? faces

  return (
    <div
      data-recurso-combate={def.chave}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 12px',
        background: 'linear-gradient(135deg,var(--panel2),var(--panel))',
        border: `1px solid ${excede ? 'color-mix(in srgb,var(--red) 55%,var(--line2))' : 'var(--line2)'}`,
        clipPath: clip(14),
      }}
    >
      {/* rótulo · − N / limite + · um espaço por dado · efeitos que dependem deles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 16, lineHeight: 1, flex: 'none' }}>{RECURSO_COMBATE_ICONE}</span>
        <ItemHover doc={refs.refDoc(`[[${basename(def.notaDeclarante)}]]`)} fullBody>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>
            {nome.toUpperCase()}
          </span>
        </ItemHover>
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
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none' }}>
          <button aria-label={`Diminuir ${nome}`} title={`Diminuir ${nome}`} disabled={valor <= 0} onClick={() => ajustar(-1)} style={miniBtn(valor > 0)}>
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
          <button aria-label={`Aumentar ${nome}`} title={`Aumentar ${nome}`} onClick={() => ajustar(1)} style={miniBtn(true)}>
            {tokens.emojis.ui.Increment}
          </button>
        </span>
        <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {Array.from({ length: slots }, (_, i) => {
            const estado = i >= valor ? 'vazio' : dados[i] ? 'buff' : 'normal'
            const f = estado === 'buff' ? facesBuff : faces
            // Acima do limite: o dado que vai ter que ser descartado no fim do turno.
            const cor =
              estado === 'buff' ? positiva : def.limite !== null && i >= def.limite ? 'var(--red)' : 'var(--accent)'
            return (
              <EspacoDado
                key={i}
                indice={i}
                faces={f}
                estado={estado}
                cor={cor}
                title={
                  estado === 'vazio'
                    ? `Receber dado (d${faces})`
                    : estado === 'buff'
                      ? `d${f} — tocar volta pra d${faces}`
                      : facesBuff !== faces
                        ? `d${f} — tocar aumenta pra d${facesBuff}`
                        : `d${f}`
                }
                onClick={() => {
                  if (estado === 'vazio') ajustar(i + 1 - valor)
                  else if (facesBuff !== faces) model.setVolatile(...alternarBuffWrite(fm, def, i))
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
        onClick={() => aplicar(model, ajusteRecursoWrites(fm, def, gasta ? -qtd : qtd))}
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
