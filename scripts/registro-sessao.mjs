#!/usr/bin/env node
// REGISTRO DA SESSÃO POR HORA (p6-171): o mestre ou o agente acha o que cada
// aparelho fez numa hora, com todos juntos numa linha do tempo.
//   node scripts/registro-sessao.mjs --sessao <uuid|código> --hora 21:15 [--data 2026-12-20] [--janela 10] [--pessoa <uuid|nome>]
//   --nas        (padrão) consulta o banco do NAS, SÓ LEITURA, por `ssh root@nas docker exec supabase-db psql`
//   --json       devolve as linhas cruas em vez da linha do tempo
//   --arquivo f  lê as linhas de um JSON (testes e conferência sem rede)
// Janela em minutos, centrada na hora (padrão 10). Hora no fuso de São Paulo.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { janela, lerHora, linhaDoTempo, montarConsulta } from './registro-sessao-lib.mjs'

const args = process.argv.slice(2)
const val = (n, d) => {
  const i = args.indexOf(`--${n}`)
  return i >= 0 ? args[i + 1] : d
}
const flag = (n) => args.includes(`--${n}`)
try {
  const sessao = val('sessao')
  const hora = val('hora')
  if (!sessao || !hora) {
    console.error('uso: registro-sessao.mjs --sessao <uuid|código> --hora HH:MM [--data AAAA-MM-DD] [--janela 10] [--pessoa x] [--json]')
    process.exit(2)
  }
  const { de, ate } = janela(lerHora(hora, val('data')), val('janela', '10'))
  let linhas
  if (val('arquivo')) {
    linhas = JSON.parse(fs.readFileSync(val('arquivo'), 'utf8')).filter((l) => l.t >= de && l.t <= ate)
  } else {
    const sql = montarConsulta({ sessao, de, ate, pessoa: val('pessoa') })
    // SQL por stdin (nada de dado em argumento); transação só de leitura
    const r = spawnSync('ssh', ['-o', 'BatchMode=yes', 'root@nas', 'docker exec -i supabase-db psql -U postgres -d postgres -tA -v ON_ERROR_STOP=1'], {
      input: `set default_transaction_read_only = on;\n${sql};\n`,
      encoding: 'utf8',
    })
    if (r.status !== 0) {
      console.error(r.stderr || 'falhou ao consultar o NAS')
      process.exit(1)
    }
    const json = r.stdout.split('\n').find((l) => l.startsWith('[')) ?? '[]'
    linhas = JSON.parse(json)
  }
  console.log(flag('json') ? JSON.stringify(linhas, null, 1) : linhaDoTempo(linhas))
} catch (e) {
  console.error(String(e instanceof Error ? e.message : e))
  process.exit(1)
}
