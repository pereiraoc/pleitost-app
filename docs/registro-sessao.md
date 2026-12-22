# Registro da sessão (E17 · mesa-registro, p6-170/171)

Para achar o que deu errado numa mesa sem ninguém ter ligado o modo de teste.

- **No aparelho** (`app/src/data/registro-sessao.ts`): sempre ligado. Cada linha tem só campos fixos: hora, ação
  (código curto), conta, mesa, versão, erro curto do sistema e atraso. Nunca texto digitado. Fila em memória, gravada em
  lote a cada 10 s num momento ocioso, em IndexedDB com teto de 2 MB (some o mais antigo). Modo privado: só memória.
  Fechar o app perde no máximo 10 s (a página grava ao esconder/fechar).
- **No servidor** (`supabase/registro-sessao.sql`, `app/src/data/registro-envio.ts`): a cada minuto, ao esconder a
  página e quando a rede volta, o aparelho manda o que falta (lotes de 500) por `session_registro_enviar`. Só membro
  escreve; só o mestre lê; teto de 50.000 linhas por mesa; apaga com 90 dias (`faxina_registro_sessao`, timer
  `nas-supabase-faxina-registro` no NAS). Falhou? Fica no aparelho e vai na próxima.
- **Desligar:** `update public.registro_config set ligado = false` (o app lê no início e para de registrar e enviar);
  no aparelho, `localStorage pleitost.registro = 0`; no build, `VITE_REGISTRO_SESSAO=0`.
- **Procurar:** `node scripts/registro-sessao.mjs --sessao <uuid|código> --hora 21:15 [--janela 10] [--pessoa <nome|uuid>]`
  (só leitura, pelo NAS) devolve a linha do tempo de todos os aparelhos juntos. O relato de problema (`bug-report.ts`)
  leva os últimos 15 minutos do registro do aparelho de quem relatou.
- **Aplicar no banco:** o arquivo SQL é idempotente; no NAS entra como `95-registro-sessao.sql` do
  `nas-supabase-schema`. Publicar fora de dia de jogo. Teste de permissão: `supabase/tests/registro-sessao.test.sql`.
- **Modo de teste** (`debug-log.ts`) continua como era, com mais detalhe e só quando ligado.
