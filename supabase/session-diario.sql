-- DIÁRIO da mesa (2026-12): entradas por sessão de jogo em sessions.state->'diario'
-- (array de { id, data, titulo, descricao, criadoEm, atualizadoEm }).
--
-- Escrever em `sessions.state` é gm-only (RLS), mas o diário é do GRUPO: qualquer
-- membro E o mestre criam/editam título, data e descrição. Por isso funções
-- SECURITY DEFINER (mesmo padrão de session_set_exploracao / session_inventario_set):
-- contornam a RLS SÓ pra chave `diario`, depois de checar quem chama.
--
--   session_diario_upsert(sessão, entrada)  membro OU mestre. Valida a forma,
--       MONTA o objeto gravado a partir dos campos (nunca grava o jsonb cru),
--       preserva `criadoEm` de uma entrada existente e carimba `atualizadoEm`.
--       Linha travada (SELECT … FOR UPDATE) → edições de entradas DIFERENTES
--       simultâneas não se atropelam; na MESMA entrada, o último vence.
--       Devolve true (gravou) / false (forma inválida, limites, sessão inexistente,
--       lista cheia). Não-membro → exceção 'not a session member'.
--   session_diario_remove(sessão, id)       SÓ o mestre. true = removeu (ou já
--       não existia); false = não é o mestre / sessão inexistente.
--
-- Idempotente (create or replace), sem ALTER em tabela, sem tocar policies.
-- Limites (espelham app/src/data/session-repo/diario.ts): titulo ≤ 80,
-- descricao ≤ 8000, até 500 entradas.

create or replace function public.session_diario_upsert(p_session_id uuid, p_entrada jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id      text;
  v_data    text;
  v_titulo  text;
  v_desc    text;
  v_criado  text;
  v_lista   jsonb;
  v_exist   jsonb;
  v_novo    jsonb;
  v_agora   text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if not (
    is_session_member(p_session_id)
    or exists (select 1 from sessions where id = p_session_id and gm_user_id = auth.uid())
  ) then
    raise exception 'not a session member';
  end if;

  -- forma: objeto só com as chaves esperadas, cada uma string
  if p_entrada is null or jsonb_typeof(p_entrada) <> 'object' then return false; end if;
  if exists (
    select 1 from jsonb_object_keys(p_entrada) k
     where k not in ('id', 'data', 'titulo', 'descricao', 'criadoEm', 'atualizadoEm')
  ) then return false; end if;
  if jsonb_typeof(p_entrada->'id') is distinct from 'string'
     or jsonb_typeof(p_entrada->'data') is distinct from 'string'
     or jsonb_typeof(p_entrada->'titulo') is distinct from 'string'
     or jsonb_typeof(p_entrada->'descricao') is distinct from 'string' then
    return false;
  end if;

  v_id     := p_entrada->>'id';
  v_data   := p_entrada->>'data';
  v_titulo := p_entrada->>'titulo';
  v_desc   := p_entrada->>'descricao';
  v_criado := p_entrada->>'criadoEm';

  if length(btrim(v_id)) = 0 or length(v_id) > 100 then return false; end if;
  if v_data !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  begin
    perform v_data::date;           -- 2026-02-31 etc. não passam
  exception when others then
    return false;
  end;
  if length(v_titulo) > 80 then return false; end if;
  if length(v_desc) > 8000 then return false; end if;
  -- criadoEm só vale pra entrada NOVA (formato do toISOString); senão = agora
  if v_criado is null or v_criado !~ '^\d{4}-\d{2}-\d{2}T[0-9:.]{8,12}Z$' then
    v_criado := v_agora;
  end if;

  -- trava a linha: a leitura e a escrita da lista são uma só transação atômica
  select coalesce(state->'diario', '[]'::jsonb) into v_lista
    from sessions where id = p_session_id for update;
  if not found then return false; end if;
  if jsonb_typeof(v_lista) <> 'array' then v_lista := '[]'::jsonb; end if;

  select e into v_exist
    from jsonb_array_elements(v_lista) e
   where e->>'id' = v_id
   limit 1;

  if v_exist is not null and v_exist ? 'criadoEm' then
    v_criado := v_exist->>'criadoEm';   -- preserva
  end if;

  v_novo := jsonb_build_object(
    'id', v_id, 'data', v_data, 'titulo', v_titulo, 'descricao', v_desc,
    'criadoEm', v_criado, 'atualizadoEm', v_agora
  );

  if v_exist is null then
    if jsonb_array_length(v_lista) >= 500 then return false; end if;
    v_lista := v_lista || jsonb_build_array(v_novo);
  else
    select coalesce(jsonb_agg(case when e->>'id' = v_id then v_novo else e end order by ord), '[]'::jsonb)
      into v_lista
      from jsonb_array_elements(v_lista) with ordinality as t(e, ord);
  end if;

  update sessions
     set state = jsonb_set(coalesce(state, '{}'::jsonb), array['diario'], v_lista)
   where id = p_session_id;
  return true;
end;
$fn$;

create or replace function public.session_diario_remove(p_session_id uuid, p_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
begin
  -- só o mestre da sessão (e a linha fica travada pelo próprio UPDATE)
  update sessions
     set state = jsonb_set(
           coalesce(state, '{}'::jsonb),
           array['diario'],
           coalesce((select jsonb_agg(e order by ord)
                       from jsonb_array_elements(
                              case when jsonb_typeof(state->'diario') = 'array' then state->'diario' else '[]'::jsonb end
                            ) with ordinality as t(e, ord)
                      where e->>'id' is distinct from p_id), '[]'::jsonb))
   where id = p_session_id and gm_user_id = auth.uid();
  return found;
end;
$fn$;

revoke all on function public.session_diario_upsert(uuid, jsonb) from public;
revoke all on function public.session_diario_remove(uuid, text) from public;
grant execute on function public.session_diario_upsert(uuid, jsonb) to authenticated;
grant execute on function public.session_diario_remove(uuid, text) to authenticated;
-- o Supabase concede EXECUTE a anon por default privileges: tirar explicitamente
revoke execute on function public.session_diario_upsert(uuid, jsonb) from anon;
revoke execute on function public.session_diario_remove(uuid, text) from anon;
