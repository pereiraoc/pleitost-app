// PEÇA DO MÊS na aba RECURSOS: as três opções que a regalia da classe põe na
// mesa (item, consumível, dinheiro), a escolha de uma e o d6 de desgaste.
import { useMemo, useState, type CSSProperties } from 'react'
import { useCatalog } from '../../data/CatalogContext'
import { useDocs } from '../../data/useDoc'
import { formatValorMoeda } from '../../data/moeda'
import { reskinName } from '../../data/reskin'
import { tesouroAplicavelAoItem } from '../../rules/aplicavel-a'
import { DetailLink } from '../DetailLink'
import type { RecursosDoHeroi } from '../../recursos/hero-recursos'
import {
  ARMA_OBRA_PRIMA_NOTA,
  acabar,
  desfazerDoMes,
  desgastar,
  escolhaDoMes,
  escolherDoMes,
  ofertaDoMes,
  type Estoque,
  type MesaDoMes,
  type TipoDaPeca,
} from '../../recursos/peca-do-mes'
import { Botao, type Aplicar } from './RecursosTab'
import { clip } from './bits'
import { fmPath, wikiTarget } from './hero-model'

const MONO: CSSProperties = { fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', color: 'var(--muted)' }
const CARTA: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
  padding: '10px 12px',
  border: '1px solid var(--line2)',
  clipPath: clip(8),
}
const TITULO: Record<TipoDaPeca, string> = { item: 'ITEM', consumivel: 'CONSUMÍVEL', dinheiro: 'DINHEIRO' }

const PASTA_PERICIA = '/Equipamentos de Perícia/'
const PASTA_MODULO = '/Imbuições e Qualidade/Imbuições/'

/** O que este mundo e este herói têm pra sortear; null enquanto as notas carregam. */
function useEstoque(fm: Record<string, unknown>): Estoque | null {
  const catalog = useCatalog()
  const base = useMemo(() => {
    const resolve = (nome: string) => {
      const r = catalog.resolve(nome)
      return r.kind === 'doc' ? r.id : null
    }
    const ids = [...catalog.entryById.keys()].sort()
    const lista = fmPath(fm, 'Inventario', 'Armas', 'Lista')
    const armas = (Array.isArray(lista) ? lista : [])
      .map((a) => resolve(wikiTarget((a as Record<string, unknown> | null)?.Nome)))
      .filter((id): id is string => id !== null)
    return {
      resolve,
      pericia: ids.filter((id) => id.includes(PASTA_PERICIA)),
      modulos: ids.filter((id) => id.includes(PASTA_MODULO)),
      armas: [...new Set(armas)].sort(),
      obraPrima: resolve(ARMA_OBRA_PRIMA_NOTA),
    }
  }, [catalog, fm])
  const pedir = useMemo(() => [...base.armas, ...base.modulos, ...(base.obraPrima ? [base.obraPrima] : [])], [base])
  const docs = useDocs(pedir)
  return useMemo(() => {
    if (!docs) return null
    const cabe = (tesouro: string | null, arma: string) => {
      const t = tesouro ? docs.get(tesouro) : undefined
      const a = docs.get(arma)
      return !!t && !!a && tesouroAplicavelAoItem(t, a)
    }
    return {
      resolve: base.resolve,
      pericia: base.pericia,
      armas: base.armas.map((id) => ({ id, obraPrima: cabe(base.obraPrima, id), modulos: base.modulos.filter((m) => cabe(m, id)) })),
    }
  }, [docs, base])
}

function Notas({ ids }: { ids: string[] }) {
  return (
    <b style={{ fontSize: 14 }}>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 ? ' + ' : null}
          <DetailLink id={id}>{reskinName(id.split('/').pop() ?? id)}</DetailLink>
        </span>
      ))}
    </b>
  )
}

export function PecaDoMes({
  mesa,
  heroi,
  fm,
  estado,
  saldo,
  fator,
  aplicar,
}: {
  mesa: MesaDoMes
  heroi: string
  fm: Record<string, unknown>
  estado: RecursosDoHeroi
  saldo: number
  fator: number
  aplicar: Aplicar
}) {
  const estoque = useEstoque(fm)
  const nivel = Number(fm['Nível']) || 1
  const oferta = useMemo(() => (estoque ? ofertaDoMes(mesa, estoque, nivel, heroi, estado.mes) : null), [estoque, mesa, nivel, heroi, estado.mes])
  const escolha = escolhaDoMes(estado)

  const [rolagem, setRolagem] = useState<string | null>(null)
  const rolar = (quando: string) => {
    const dado = Math.floor(Math.random() * 6) + 1
    const msg = `${quando}: 1d6 deu ${dado}. ${dado === 1 ? 'Estragou.' : 'Aguentou.'}`
    setRolagem(msg)
    aplicar(desgastar(estado, dado), msg)
  }
  const opcoes: { tipo: TipoDaPeca; notas: string[]; valor?: number }[] = []
  if (oferta?.item) opcoes.push({ tipo: 'item', notas: oferta.item })
  if (oferta?.consumivel) opcoes.push({ tipo: 'consumivel', notas: oferta.consumivel })
  if (oferta?.dinheiro) opcoes.push({ tipo: 'dinheiro', notas: [], valor: oferta.dinheiro })

  return (
    <section data-secao="peca-do-mes" style={{ padding: '12px 16px', background: 'var(--panel)', border: '1px solid var(--line2)', clipPath: clip(12) }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ ...MONO, color: 'var(--text)', letterSpacing: '.16em' }}>{'// O QUE ESTE MÊS TROUXE'}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{escolha ? 'Muda quando tu abrir o próximo mês.' : 'Fica com um dos três.'}</span>
      </div>
      {escolha ? (
        <div data-escolha={escolha.tipo} style={{ ...CARTA, borderColor: 'var(--accent)' }}>
          <span style={MONO}>{TITULO[escolha.tipo]}</span>
          <span style={escolha.acabou ? { opacity: 0.5, textDecoration: 'line-through' } : undefined}>
            {escolha.tipo === 'dinheiro' ? <b>{formatValorMoeda(escolha.valor ?? 0)}</b> : <Notas ids={escolha.notas} />}
          </span>
          {rolagem ? <span data-rolagem style={{ fontSize: 13 }}>{rolagem}</span> : null}
          {escolha.acabou ? <span style={MONO}>ACABOU</span> : null}
          {escolha.acabou ? null : (
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {escolha.tipo === 'item' ? <Botao onClick={() => rolar('Depois do uso')}>Usei · 1d6</Botao> : null}
              {escolha.tipo === 'consumivel' ? <Botao onClick={() => aplicar(acabar(estado), 'Consumível usado.')}>Usei</Botao> : null}
              {escolha.tipo !== 'dinheiro' ? <Botao onClick={() => rolar('De manhã')}>Amanheceu sem usar · 1d6</Botao> : null}
              <Botao tom="muted" onClick={() => {
                setRolagem(null)
                aplicar(desfazerDoMes(estado, saldo, fator), 'Escolha desfeita.')
              }}>
                Desfazer
              </Botao>
            </span>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10 }}>
          {opcoes.map((o) => (
            <div key={o.tipo} data-opcao={o.tipo} style={CARTA}>
              <span style={MONO}>{TITULO[o.tipo]}</span>
              {o.tipo === 'dinheiro' ? <b style={{ fontSize: 14 }}>{formatValorMoeda(o.valor ?? 0)}</b> : <Notas ids={o.notas} />}
              <span style={{ marginTop: 'auto' }}>
                <Botao onClick={() => aplicar(escolherDoMes(estado, o, saldo, fator), 'Escolha do mês feita.', 'Este mês já foi escolhido.')}>Ficar com este</Botao>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
