-- APLICADO no NAS em 2026-12-06. O app chama esta função em
-- commerce-store.acoesDaLoja.comprar (via SessionRepo.lojaComprar); servidor
-- sem ela (PGRST202) cai no caminho antigo.
--
-- Antes (caminho antigo, ainda usado só como fallback): o mestre publica o
-- estoque em sessions.state.lojas e a compra do JOGADOR era registrada no state
-- do PRÓPRIO personagem (session_characters.state.comprasLoja, via
-- session_character_patch_state); todo cliente abatia estoque = publicado − Σ
-- compras da mesma rolagemId. Limites que só uma RPC resolve:
--  1. não há trava: dois jogadores comprando a ÚLTIMA unidade ao mesmo tempo
--     levam os dois (o estoque efetivo fica negativo e a entrada some);
--  2. o registro mora na linha do personagem — personagem removido/re-inserido
--     na mesa leva as compras junto (a unidade "volta" pra loja).
--
-- A RPC abaixo faz a compra ATÔMICA por membro: trava a linha da sessão,
-- confere a rolagem e a quantidade e decrementa state.lojas[local].pronta.
-- Devolve a quantidade restante (>= 0) ou null quando não havia (esgotou /
-- rolagem trocada). Mesmo molde do session_inventario_tirar.

create or replace function public.session_loja_comprar(
  p_session_id uuid,
  p_local text,
  p_rolagem text,
  p_key text,
  p_tier text
)
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  loja jsonb;
  pronta jsonb;
  idx integer;
  qtd integer;
begin
  if not (
    is_session_member(p_session_id)
    or exists (select 1 from sessions where id = p_session_id and gm_user_id = auth.uid())
  ) then
    raise exception 'not a session member';
  end if;
  select s.state->'lojas'->p_local into loja
    from sessions s where s.id = p_session_id for update;
  if loja is null or loja->>'rolagemId' is distinct from p_rolagem then
    return null;
  end if;
  pronta := coalesce(loja->'pronta', '[]'::jsonb);
  select (o.ord - 1)::integer, (o.e->>'quantidade')::integer into idx, qtd
    from jsonb_array_elements(pronta) with ordinality as o(e, ord)
   where o.e->>'key' = p_key and o.e->>'tier' = p_tier
   limit 1;
  if idx is null or qtd is null or qtd < 1 then
    return null;
  end if;
  if qtd = 1 then
    pronta := pronta - idx;
  else
    pronta := jsonb_set(pronta, array[idx::text, 'quantidade'], to_jsonb(qtd - 1));
  end if;
  update sessions
     set state = jsonb_set(state, array['lojas', p_local, 'pronta'], pronta)
   where id = p_session_id;
  return qtd - 1;
end;
$fn$;

revoke all on function public.session_loja_comprar(uuid, text, text, text, text) from public;
grant execute on function public.session_loja_comprar(uuid, text, text, text, text) to authenticated;

revoke execute on function public.session_loja_comprar(uuid, text, text, text, text) from anon;

-- Com ela aplicada, o app troca o registro em comprasLoja por esta chamada
-- (commerce-store.acoesDaLoja.comprar) e o estoque passa a ser só o publicado
-- (compras legadas de rolagens vigentes ainda são subtraídas até re-rolar).
-- Mesma ideia vale pro MURAL: session_mural_add hoje só deduplica
-- por target/url; deduplicar também `tipo = 'loja'` por `docId` dispensaria o
-- dedupe do cliente (mural-actions.adicionarLojaAoMural).
