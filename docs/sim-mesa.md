# Mesa simulada com seis pessoas (E17 · mesa-registro, p6-172)

Prova de que o registro da sessão (`docs/registro-sessao.md`) acha falha de verdade, sem ninguém ligar nada e sem tocar em servidor de verdade.

- **Ambiente descartável:** `scripts/sim-mesa/ambiente.sh subir <services/supabase/schema do nas-nixos>` sobe Postgres (imagem do Supabase), PostgREST e Realtime em contêineres `--network host`, presos a 127.0.0.1 (regra do PC: contêiner na rede padrão derruba a conexão do navegador dele). Os SQL são os mesmos do NAS mais o `95-registro-sessao.sql`. `ambiente.sh limpar` apaga os dados por SQL entre rodadas; contêiner sobe uma vez só.
- **Proxy:** `node scripts/sim-mesa/proxy.mjs` junta `/rest/v1` e `/realtime/v1` em `127.0.0.1:54321`, como o gateway do Supabase, e responde o mínimo de `/auth/v1`.
- **App:** `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=<chave anônima assinada com o segredo do ambiente> npx vite --port 5287` (em `app/`).
- **Roteiro:** `node scripts/sim-mesa/mesa.mjs <pasta> [minutos]`: seis Chromium sem janela e mudos (dois com CPU 4x, dois sem registro para comparar o mapa), mestre escrevendo no estado da mesa a cada 4 s (mapa, dano, loja, magia), gestos no mapa, uma pessoa sem rede e outra com resposta corrompida no meio.
- **Achar a falha:** só pelo registro, com `scripts/registro-sessao.mjs` (ou o SQL de `supabase/registro-sessao.sql`).
