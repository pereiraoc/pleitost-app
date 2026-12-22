-- REGISTRO DA SESSÃO NO SERVIDOR (E17 · mesa-registro, p6-171).
-- Cada aparelho manda o registro leve (app/src/data/registro-sessao.ts) em
-- lotes; o MESTRE e o agente procuram por hora e por pessoa
-- (scripts/registro-sessao.mjs). Idempotente (create if not exists / or replace).
--
-- Quem acessa:
--   escrever: só membro da mesa, só pela função session_registro_enviar (nenhum
--             insert direto; user_id vem do login, nunca do que o aparelho diz);
--   ler:      só o mestre da mesa (policy abaixo). Jogador não lê nem o próprio.
-- Não guarda texto digitado: o aparelho só manda campos fixos (ação, hora,
-- versão, erro curto do sistema, atraso).
-- Limites: teto por mesa (padrão 50.000 linhas; passou, sai a mais antiga);
-- apaga sozinho depois de 90 dias (faxina_registro_sessao); desligável com
-- `update registro_config set ligado = false` (o app lê e para de enviar).

create table if not exists public.registro_config (
  id boolean primary key default true check (id), -- uma linha só
  ligado boolean not null default true,
  teto_por_sessao int not null default 50000 check (teto_por_sessao between 100 and 1000000),
  dias int not null default 90 check (dias between 1 and 3650)
);
insert into public.registro_config (id) values (true) on conflict do nothing;
alter table public.registro_config enable row level security;
drop policy if exists config_le on public.registro_config;
create policy config_le on public.registro_config for select to authenticated using (true);
revoke all on public.registro_config from anon, authenticated;
grant select on public.registro_config to authenticated;

create table if not exists public.session_registro (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null,
  t timestamptz not null,
  acao text not null check (char_length(acao) between 1 and 48),
  versao text check (char_length(versao) <= 40),
  erro text check (char_length(erro) <= 160),
  atraso_ms int,
  recebido_em timestamptz not null default now()
);
create index if not exists session_registro_sessao_t on public.session_registro (session_id, t);
create index if not exists session_registro_recebido on public.session_registro (recebido_em);

alter table public.session_registro enable row level security;
drop policy if exists mestre_le on public.session_registro;
create policy mestre_le on public.session_registro for select to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_registro.session_id and s.gm_user_id = auth.uid()));
-- sem policy de insert/update/delete: a escrita é só pela função abaixo.
revoke all on public.session_registro from anon, authenticated;
grant select on public.session_registro to authenticated;

-- Lote de linhas {t (epoch ms), a, v, e, d}. Devolve quantas entraram.
create or replace function public.session_registro_enviar(p_session_id uuid, p_linhas jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg public.registro_config;
  entrou int;
begin
  if auth.uid() is null then
    raise exception 'sem login' using errcode = '42501';
  end if;
  if not exists (select 1 from public.session_members m where m.session_id = p_session_id and m.user_id = auth.uid()) then
    raise exception 'não é membro da mesa' using errcode = '42501';
  end if;
  select * into cfg from public.registro_config where id;
  if not coalesce(cfg.ligado, true) then
    return 0;
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then
    raise exception 'lote inválido' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 500 then
    raise exception 'lote grande demais (máx. 500 linhas)' using errcode = '22023';
  end if;

  insert into public.session_registro (session_id, user_id, t, acao, versao, erro, atraso_ms)
  select p_session_id, auth.uid(), to_timestamp(x.t / 1000.0), left(x.a, 48), left(x.v, 40), left(x.e, 160), x.d
  from jsonb_to_recordset(p_linhas) as x(t bigint, a text, v text, e text, d int)
  where x.t is not null and coalesce(x.a, '') <> '';
  get diagnostics entrou = row_count;

  -- teto por mesa: sai a linha mais antiga
  delete from public.session_registro
  where id in (
    select id from public.session_registro where session_id = p_session_id
    order by t desc, id desc offset coalesce(cfg.teto_por_sessao, 50000)
  );
  return entrou;
end;
$$;
revoke all on function public.session_registro_enviar(uuid, jsonb) from public, anon;
grant execute on function public.session_registro_enviar(uuid, jsonb) to authenticated;

-- Config para o app (liga/desliga, teto): qualquer logado lê.
create or replace function public.registro_config_ler()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('ligado', ligado, 'teto', teto_por_sessao, 'dias', dias) from public.registro_config where id
$$;
revoke all on function public.registro_config_ler() from public, anon;
grant execute on function public.registro_config_ler() to authenticated;

-- Faxina: apaga o que passou do prazo (padrão = registro_config.dias, 90).
create or replace function public.faxina_registro_sessao(p_dias int default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  d int := coalesce(p_dias, (select dias from public.registro_config where id), 90);
  apagadas int;
begin
  delete from public.session_registro where recebido_em < now() - make_interval(days => d);
  get diagnostics apagadas = row_count;
  return apagadas;
end;
$$;
revoke all on function public.faxina_registro_sessao(int) from public, anon, authenticated;

-- Agendar diário às 4h30, se o pg_cron existir (no NAS é o timer da faxina das
-- sessões que roda esta função; sem pg_cron este bloco não faz nada):
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('faxina-registro-sessao', '30 4 * * *', 'select public.faxina_registro_sessao()');
  end if;
end
$$;
