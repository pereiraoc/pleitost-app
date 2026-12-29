// FORMATO DE AVENTURA (docs/plano-aventuras-na-sessao.md v2.1, aprovado
// 2026-09-05) — modelo PURO que o parser produz a partir de uma nota
// `categoria: Aventura` escrita no esqueleto fixo (Resumo · Contexto · Cenas)
// com registros `### Nome` + callout `[!info]` de `**Rótulo:** valor`.
// A UI (AventuraSheet, painel da sessão, PDF do mapa) consome SÓ este modelo.
import type { CalloutField } from '../components/compendium/callout-template-fields'
import type { EncounterRoster } from '../data/session-repo/contract'
import type { CartaObjetivo } from './objetivos-aventura'
import type { LeafletBlock } from '../map/parse-leaflet'

/** Um bloco `> [!quote] 🔊 …` — texto pra ler/parafrasear pra mesa. */
export interface Leitura {
  /** Título do callout (sem o marcador), ex.: "🔊 Como descrever (a frente)". */
  titulo: string
  /** Corpo do callout, markdown sem o prefixo `> `. */
  texto: string
}

/** Figura do registro/cena: uma linha que é SÓ um embed de imagem
 *  (`![[01 — Nico.png|Nico]]`). A linha sai do corpo e a UI mostra a tira de
 *  figuras; numa aventura trancada os bytes vêm cifrados (arquivos-cifrados). */
export interface Figura {
  target: string
  legenda: string | null
  /** Só mapa de mesa: a versão COM GRID (link simples de imagem no item do
   *  campo), que só o papel usa — a tela mostra sempre `target`. */
  grid?: Figura
}

/** Referência de um campo (`Local:`/`Personagens:`/`Atlas:`/`Nota:`):
 *  `[[#Nome]]` = registro INTERNO da própria nota; `[[Nota]]` = doc da vault. */
export interface Ref {
  alvo: string
  label: string
  interno: boolean
}

/** Registro de Personagem ou Local (2.3/2.4): heading `###` + callout
 *  `[!info]` com campos. Campos-núcleo E extras vêm na ORDEM da nota — quem
 *  decide destaque/ordem fixa é o registro de campos (registros.ts). */
export interface Registro {
  slug: string
  nome: string
  campos: CalloutField[]
  /** Embeds de imagem do registro, na ordem da nota. */
  figuras: Figura[]
  /** Mapas de mesa declarados no campo do callout (imprimíveis). */
  mapas: Figura[]
  leituras: Leitura[]
  /** Blocos `[!gm]` (título + corpo, markdown). */
  segredos: string[]
  /** Markdown que sobrou fora dos callouts (raro nos registros). */
  corpo: string
}

/** Registro de COMBATE (2.5): heading `###` + `[!info] Combate` + o fence do
 *  roster (com as velocidades por instância). A cena referencia por
 *  `**Combates:** [[#Nome]]` e o app mostra o mesmo bloco dentro dela. */
export interface Combate {
  slug: string
  nome: string
  campos: CalloutField[]
  figuras: Figura[]
  mapas: Figura[]
  leituras: Leitura[]
  segredos: string[]
  /** Markdown fora dos callouts e do fence. */
  corpo: string
  roster: EncounterRoster
  code: string
  /** `<docId>#<slug>` — chave do prep por monstro e sourceNotePath do encounter. */
  encounterPath: string
}

export type Segmento =
  | { kind: 'md'; md: string }
  | {
      kind: 'combate'
      /** 1-based dentro da cena. */
      n: number
      /** Heading `####` mais próximo acima do fence (ex.: "Combate — Fase 1: …"). */
      titulo: string
      roster: EncounterRoster
      /** Corpo cru do fence (pra reuso do CombatMarkerBlock). */
      code: string
      /** Chave estável do prep por monstro e do sourceNotePath do encounter:
       *  `<docId>#<cenaSlug>#<n>`. */
      encounterPath: string
    }

export interface Cena {
  n: number
  titulo: string
  slug: string
  campos: CalloutField[]
  figuras: Figura[]
  tipo: string | null
  locais: Ref[]
  personagens: Ref[]
  /** Refs `[[#Nome]]` do campo Combates → registros de 2.5. */
  combates: Ref[]
  leituras: Leitura[]
  /** Corpo da cena em ordem, com os fences de combate destacados. */
  segmentos: Segmento[]
}

export interface AventuraModel {
  /** false = nota sem o esqueleto (aventura só-bounty da fantasia, "Encontro"…):
   *  a view cai no render de hoje (carta + corpo). */
  temFormato: boolean
  resumo: {
    /** Corpo do `[!abstract] Resumo` (markdown). */
    texto: string
    /** Campos do `[!info] Estrutura da sessão` que NÃO são refs `= this.X`
     *  (os do FM a view lê direto do frontmatter). */
    estruturaExtra: CalloutField[]
    /** Corpo do `[!info] Como ler esta nota`, se houver. */
    comoLer: string | null
    /** Seção "Roteiro em uma página" (markdown). */
    roteiro: string | null
  }
  /** 2.1 e 2.2 — markdown inteiro das seções (prosa livre). */
  contextoAventura: string | null
  notasMestre: string | null
  /** Cartas de objetivo (público + secreto) escritas nas notas do mestre. */
  objetivos: CartaObjetivo[]
  personagens: Registro[]
  locais: Registro[]
  mapa: LeafletBlock | null
  combates: Combate[]
  abertura: { campos: CalloutField[]; corpo: string } | null
  cenas: Cena[]
  desfecho: { campos: CalloutField[]; corpo: string; leituras: Leitura[] } | null
  /** Combates fora do roteiro (nota legada com fence solto). */
  combatesSoltos: Extract<Segmento, { kind: 'combate' }>[]
}
