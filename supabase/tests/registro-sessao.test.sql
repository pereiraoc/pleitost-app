-- TESTE DO REGISTRO DA SESSÃO NO SERVIDOR (p6-171): quem escreve, quem lê, teto,
-- limpeza e desligar. Roda numa transação e DESFAZ no fim (ROLLBACK); usuários e
-- mesa sintéticos. Cada persona é emulada como o PostgREST faz.
--
--   psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f registro-sessao.test.sql
--
-- Precisa do schema do Pleitost (install.sql) e de registro-sessao.sql.
-- Define as duas formas de claim (claims JSON e claim.sub), porque o auth.uid() muda
-- de uma versão do Supabase para outra.
\set ON_ERROR_STOP 1
begin;

-- G = mestre · M = jogador · J = outro jogador · N = não membro
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-00000000c0a1', 'authenticated', 'authenticated', 'reg-g@teste.invalid'),
  ('00000000-0000-4000-8000-00000000c0a2', 'authenticated', 'authenticated', 'reg-m@teste.invalid'),
  ('00000000-0000-4000-8000-00000000c0a3', 'authenticated', 'authenticated', 'reg-n@teste.invalid'),
  ('00000000-0000-4000-8000-00000000c0a4', 'authenticated', 'authenticated', 'reg-j@teste.invalid');
insert into public.sessions (id, code, gm_user_id, name, state) values
  ('00000000-0000-4000-8000-00000000c0b1', 'REG0S1', '00000000-0000-4000-8000-00000000c0a1', 'Teste registro', '{}');
insert into public.session_members (session_id, user_id, role, display_name) values
  ('00000000-0000-4000-8000-00000000c0b1', '00000000-0000-4000-8000-00000000c0a1', 'gm', 'Mestre'),
  ('00000000-0000-4000-8000-00000000c0b1', '00000000-0000-4000-8000-00000000c0a2', 'player', 'Jogador 1'),
  ('00000000-0000-4000-8000-00000000c0b1', '00000000-0000-4000-8000-00000000c0a4', 'player', 'Jogador 2');

-- ── anônimo: nada ───────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  begin
    perform public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1', '[]');
    raise exception 'FALHOU: anônimo enviou registro';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.session_registro;
    raise exception 'FALHOU: anônimo leu a tabela';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: anônimo';
end $$;

-- ── jogador M: escreve o dele, não lê, não escreve direto ───────────────────
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a2"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a2', true);
set local role authenticated;
do $$
declare n int; agora bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  n := public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1', jsonb_build_array(
    jsonb_build_object('t', agora,        'a', 'sessao.abrir', 'v', '0.1.0+x'),
    jsonb_build_object('t', agora + 1000, 'a', 'sync.refetch', 'v', '0.1.0+x', 'd', 180),
    jsonb_build_object('t', agora + 2000, 'a', repeat('x', 200), 'e', repeat('e', 400), 'v', 'v')));
  if n <> 3 then raise exception 'FALHOU: entraram % linhas em vez de 3', n; end if;
  -- a quem manda não é quem diz ser: user_id vem do login mesmo com "q" no lote
  perform public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
    jsonb_build_array(jsonb_build_object('t', agora + 3000, 'a', 'falso', 'q', '00000000-0000-4000-8000-00000000c0a1')));
  -- jogador não lê nada, nem o que ele mesmo mandou
  if (select count(*) from public.session_registro) <> 0 then
    raise exception 'FALHOU: jogador leu o registro';
  end if;
  begin
    insert into public.session_registro (session_id, user_id, t, acao) values
      ('00000000-0000-4000-8000-00000000c0b1', '00000000-0000-4000-8000-00000000c0a2', now(), 'direto');
    raise exception 'FALHOU: jogador inseriu direto na tabela';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
      (select jsonb_agg(jsonb_build_object('t', agora, 'a', 'x')) from generate_series(1, 501)));
    raise exception 'FALHOU: lote de 501 linhas entrou';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.faxina_registro_sessao(1);
    raise exception 'FALHOU: jogador chamou a faxina';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: jogador escreve só pela função e não lê';
end $$;

-- ── não membro N ────────────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a3"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a3', true);
set local role authenticated;
do $$
begin
  begin
    perform public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
      jsonb_build_array(jsonb_build_object('t', 1, 'a', 'intruso')));
    raise exception 'FALHOU: não membro enviou registro';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.session_registro) <> 0 then raise exception 'FALHOU: não membro leu'; end if;
  raise notice 'ok: não membro';
end $$;

-- ── outro jogador J manda o dele ────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a4"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a4', true);
set local role authenticated;
select public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
  jsonb_build_array(jsonb_build_object('t', (extract(epoch from now()) * 1000)::bigint + 500, 'a', 'mapa.gesto', 'v', 'v')));

-- ── mestre G: lê os seis (aqui, dois) juntos, em ordem de hora ──────────────
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a1"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a1', true);
set local role authenticated;
do $$
declare quem text; ordem boolean;
begin
  if (select count(*) from public.session_registro) <> 5 then
    raise exception 'FALHOU: mestre vê % linhas em vez de 5', (select count(*) from public.session_registro);
  end if;
  -- o campo longo foi cortado
  if exists (select 1 from public.session_registro where char_length(acao) > 48 or char_length(erro) > 160) then
    raise exception 'FALHOU: campo passou do limite';
  end if;
  -- a linha com "q" falso ficou no nome de quem mandou (M), não do mestre
  if (select user_id from public.session_registro where acao = 'falso') <> '00000000-0000-4000-8000-00000000c0a2' then
    raise exception 'FALHOU: user_id veio do aparelho';
  end if;
  select string_agg(acao, ',' order by t) into quem from public.session_registro;
  if quem not like 'sessao.abrir,mapa.gesto,sync.refetch,%' then
    raise exception 'FALHOU: linha do tempo fora de ordem: %', quem;
  end if;
  -- mestre não escreve direto nem apaga
  begin
    delete from public.session_registro;
    raise exception 'FALHOU: mestre apagou direto';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: mestre lê os dois jogadores juntos, em ordem';
end $$;

-- ── teto por mesa ───────────────────────────────────────────────────────────
reset role;
update public.registro_config set teto_por_sessao = 100;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a2"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a2', true);
set local role authenticated;
do $$
declare i int;
begin
  for i in 1..4 loop
    perform public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
      (select jsonb_agg(jsonb_build_object('t', 1900000000000 + i * 1000 + g, 'a', 'teto.' || i)) from generate_series(1, 50) g));
  end loop;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.session_registro) <> 100 then
    raise exception 'FALHOU: teto de 100 não valeu (%)', (select count(*) from public.session_registro);
  end if;
  if exists (select 1 from public.session_registro where acao in ('sessao.abrir', 'teto.1', 'teto.2')) then
    raise exception 'FALHOU: ficaram linhas antigas no lugar das novas';
  end if;
  raise notice 'ok: teto por mesa tira a mais antiga';
end $$;

-- ── apagar depois de 90 dias ────────────────────────────────────────────────
update public.registro_config set teto_por_sessao = 50000;
update public.session_registro set recebido_em = now() - interval '91 days' where acao = 'teto.3';
do $$
declare apagadas int;
begin
  apagadas := public.faxina_registro_sessao();
  if apagadas <> 50 then raise exception 'FALHOU: faxina apagou % (esperado 50)', apagadas; end if;
  if exists (select 1 from public.session_registro where acao = 'teto.3') then raise exception 'FALHOU: sobrou linha velha'; end if;
  raise notice 'ok: faxina de 90 dias';
end $$;

-- ── desligar pelo servidor ──────────────────────────────────────────────────
update public.registro_config set ligado = false;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000c0a2"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000c0a2', true);
set local role authenticated;
do $$
declare antes int;
begin
  if (public.registro_config_ler() ->> 'ligado') <> 'false' then raise exception 'FALHOU: config não diz desligado'; end if;
  if public.session_registro_enviar('00000000-0000-4000-8000-00000000c0b1',
       jsonb_build_array(jsonb_build_object('t', 1, 'a', 'depois-de-desligar'))) <> 0 then
    raise exception 'FALHOU: entrou linha com o registro desligado';
  end if;
  raise notice 'ok: desligado pelo servidor';
end $$;

-- ── apagar a mesa leva o registro junto ─────────────────────────────────────
reset role;
delete from public.sessions where id = '00000000-0000-4000-8000-00000000c0b1';
do $$
begin
  if (select count(*) from public.session_registro) <> 0 then raise exception 'FALHOU: registro sobrou sem a mesa'; end if;
  raise notice 'ok: cascata';
end $$;

select 'TUDO OK: registro da sessão' as resultado;
rollback;
