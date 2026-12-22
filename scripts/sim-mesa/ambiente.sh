#!/usr/bin/env bash
# AMBIENTE DESCARTÁVEL DA MESA (p6-172): Postgres + PostgREST + Realtime em contêineres
# efêmeros, com os MESMOS SQL do NAS (nas-nixos/services/supabase/schema) mais o registro
# da sessão. Nada toca servidor de verdade; tudo escuta só em 127.0.0.1.
#   scripts/sim-mesa/ambiente.sh subir <pasta-do-schema-do-nas>   # UMA vez: db, rest e realtime (--network host, só 127.0.0.1)
#   scripts/sim-mesa/ambiente.sh limpar                           # entre rodadas: apaga os dados por SQL, sem recriar contêiner
#   scripts/sim-mesa/ambiente.sh descer                           # só no fim de tudo
# REGRA DO PC (22/12): contêiner na rede padrão cria/apaga placa virtual e derruba as conexões do navegador dele;
# por isso `--network host`, sem `docker network create`, e os serviços ficam de pé entre as rodadas.
# Portas locais: db 54329, rest 54331, realtime 54332 (o proxy em Node junta tudo em 54321).
set -euo pipefail
P=pleitost-sim
SEGREDO='sim-segredo-so-para-teste-com-mais-de-32-caracteres'
SENHA='sim'
cmd=${1:-}
case "$cmd" in
  descer)
    for c in $P-realtime $P-rest $P-db; do docker rm -f "$c" >/dev/null 2>&1 || true; done
    echo descido ;;
  limpar)
    docker exec -i $P-db psql -p 54329 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q <<'SQL'
truncate public.session_registro, public.session_events, public.session_encounters, public.session_characters restart identity cascade;
delete from public.session_members; delete from public.sessions;
delete from public.user_state;
SQL
    echo limpo ;;
  subir)
    SCHEMA=${2:?pasta do schema do nas-nixos (services/supabase/schema)}
    docker run -d --name $P-db --network host --cpus 2 --memory 1g -e POSTGRES_PASSWORD=$SENHA -e PGPORT=54329 \
      supabase/postgres:17.6.1.136 postgres -c listen_addresses=127.0.0.1 -c port=54329 >/dev/null
    # a imagem reinicia o Postgres no fim da inicialização: espera 3 respostas seguidas
    ok=0
    for i in $(seq 1 90); do
      if docker exec $P-db psql -p 54329 -U supabase_admin -d postgres -tAc 'select 1' >/dev/null 2>&1; then ok=$((ok + 1)); else ok=0; fi
      [ "$ok" -ge 3 ] && break; sleep 3
    done
    [ "$ok" -ge 3 ] || { echo "db não subiu" >&2; exit 1; }
    psqlx() { docker exec -i $P-db psql -p 54329 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
    psqlx -c "alter role authenticator with password '$SENHA'; create schema if not exists _realtime; alter schema _realtime owner to supabase_admin;" >/dev/null
    # no NAS o gotrue instala um auth.uid() que lê request.jwt.claims (JSON); a imagem pura só lê o GUC antigo
    psqlx -c "create or replace function auth.uid() returns uuid language sql stable as \$\$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid \$\$;" >/dev/null
    for f in 00-install 10-bug-reports 20-doc-overlays 30-user-state 60-session-inventario-rpc 65-session-exploracao-rpc 70-session-state-atomic 75-session-character-patch-state 80-retencao-sessoes 95-registro-sessao; do
      psqlx -f - < "$SCHEMA/$f.sql" 2>&1 | grep -v NOTICE || true
    done
    docker run -d --name $P-rest --network host --memory 256m \
      -e PGRST_SERVER_HOST=127.0.0.1 -e PGRST_SERVER_PORT=54331 -e PGRST_DB_URI="postgres://authenticator:$SENHA@127.0.0.1:54329/postgres" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
      -e PGRST_JWT_SECRET="$SEGREDO" postgrest/postgrest:v12.2.12 >/dev/null
    docker run -d --name $P-realtime --network host --memory 768m \
      -e PORT=54332 -e DB_HOST=127.0.0.1 -e DB_PORT=54329 -e DB_USER=supabase_admin -e DB_PASSWORD=$SENHA -e DB_NAME=postgres \
      -e DB_AFTER_CONNECT_QUERY='SET search_path TO _realtime' -e DB_ENC_KEY=supabaserealtime -e API_JWT_SECRET="$SEGREDO" \
      -e SECRET_KEY_BASE=sim-secret-key-base-com-mais-de-64-caracteres-para-o-realtime-aceitar-1234567890 \
      -e ERL_AFLAGS='-proto_dist inet_tcp' -e DNS_NODES="''" -e APP_NAME=realtime -e SEED_SELF_HOST=true -e RUN_JANITOR=false \
      -e METRICS_JWT_SECRET="$SEGREDO" supabase/realtime:v2.174.0 >/dev/null
    echo "subiu: db 54329, rest 54331, realtime 54332" ;;
  *) echo "uso: $0 subir <schema> | descer"; exit 2 ;;
esac
