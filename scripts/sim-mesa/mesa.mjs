#!/usr/bin/env node
// SESSÃO SIMULADA COM SEIS PESSOAS (p6-172). Seis navegadores mudos e sem janela contra o ambiente
// descartável (ambiente.sh + proxy.mjs + dev server do app apontado para 127.0.0.1:54321).
//   node scripts/sim-mesa/mesa.mjs <pasta-de-saída> [minutos=30]
// Cada pessoa entra na mesa SIM001, abre o mapa e faz gestos de tempos em tempos; o mestre escreve no
// estado da mesa (mapa, dano, loja, magia) e o realtime faz todos buscarem de novo. No meio da
// sessão: uma pessoa fica sem rede e outra recebe uma resposta corrompida. Dois aparelhos são lentos
// (CPU 4x); duas pessoas rodam SEM registro, para comparar a fluidez do mapa.
import { chromium } from '@playwright/test'
import crypto from 'node:crypto'
import fs from 'node:fs'

const out = process.argv[2]
const MIN = Number(process.argv[3] ?? 30)
fs.mkdirSync(out, { recursive: true })
const SEGREDO = 'sim-segredo-so-para-teste-com-mais-de-32-caracteres'
const APP = 'http://localhost:5287'
const API = 'http://127.0.0.1:54321'
const MESA = '00000000-0000-4000-8000-000000005200'
const ANON = fs.readFileSync('/tmp/sim-anon.txt', 'utf8').trim()
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (sub, nome) => {
  const d = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86400, nome })
  return d + '.' + crypto.createHmac('sha256', SEGREDO).update(d).digest('base64url')
}
const uid = (i) => `00000000-0000-4000-8000-0000000051${String(i).padStart(2, '0')}`
const PESSOAS = [
  { i: 1, nome: 'Mestre' },
  { i: 2, nome: 'Ana', semRegistro: true },
  { i: 3, nome: 'Beto' },
  { i: 4, nome: 'Caio', lento: true, semRede: true },
  { i: 5, nome: 'Duda', corrompida: true },
  { i: 6, nome: 'Edu', lento: true, semRegistro: true },
]
const t0 = Date.now()
const fim = t0 + MIN * 60_000
const eventos = []
const nota = (m) => { eventos.push({ t: new Date().toISOString(), m }); console.log(m) }

const browser = await chromium.launch({ args: ['--mute-audio'] })
const abas = []
for (const p of PESSOAS) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
  const tok = jwt(uid(p.i), p.nome)
  const exp = Math.floor(Date.now() / 1000) + 86400
  const sess = { access_token: tok, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: { id: uid(p.i), aud: 'authenticated', role: 'authenticated', email: `${p.nome}@sim.invalid`, user_metadata: { user_name: p.nome }, app_metadata: {} } }
  await ctx.addInitScript(([s, off]) => {
    localStorage.setItem('sb-127-auth-token', s)
    localStorage.setItem('pleitost.sessaoAtiva', JSON.stringify({ codigo: 'SIM001', updatedAt: new Date().toISOString() }))
    if (off) localStorage.setItem('pleitost.registro', '0')
  }, [JSON.stringify(sess), !!p.semRegistro])
  const page = await ctx.newPage()
  if (p.lento) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  abas.push({ p, ctx, page, quadros: [] })
}
await Promise.all(abas.map(async (a) => {
  await a.page.goto(APP + '/'); await a.page.waitForTimeout(15000)
  await a.page.goto(APP + '/doc/Atlas/Mundo%20Livre/Mundo%20Livre'); await a.page.waitForTimeout(5000)
}))
nota(`todos na mesa SIM001 (${PESSOAS.length} navegadores)`)

const rpc = async (nome, args, sub, n) => (await fetch(`${API}/rest/v1/rpc/${nome}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${jwt(sub, n)}`, 'content-type': 'application/json' }, body: JSON.stringify(args) })).status
const temas = ['mapa', 'dano', 'loja', 'magia']
let tick = 0
const mestre = (async () => {
  while (Date.now() < fim) {
    tick++
    await rpc('session_state_patch', { p_session_id: MESA, p_patch: { simulacao: { tick, tema: temas[tick % 4], t: Date.now() } } }, uid(1), 'Mestre')
    await new Promise((r) => setTimeout(r, 4000))
  }
})()

const gestos = abas.map(async (a) => {
  const { page, p } = a
  while (Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 15000 + Math.random() * 10000))
    try {
      await page.evaluate(() => { window.__q = []; window.__on = true; let l = performance.now(); const f = (t) => { window.__q.push(t - l); l = t; if (window.__on) requestAnimationFrame(f) }; requestAnimationFrame(f) })
      const x = 520, y = 560 // dentro do mapa (coluna central, a 1280 px)
      await page.mouse.move(x, y); await page.mouse.down()
      for (let k = 0; k < 25; k++) { await page.mouse.move(x + k * 6, y + k * 4); await page.waitForTimeout(16) }
      await page.mouse.up()
      await page.mouse.wheel(0, -300); await page.waitForTimeout(400)
      const q = await page.evaluate(() => { window.__on = false; return window.__q.slice(2) })
      if (q.length) a.quadros.push(...q)
    } catch (e) { console.log('gesto falhou em', p.nome, String(e).slice(0, 120)) }
  }
})

// falha 1: uma pessoa fica sem rede por ~90 s; falha 2: outra recebe resposta corrompida por ~90 s
const falhas = (async () => {
  const caio = abas.find((a) => a.p.semRede), duda = abas.find((a) => a.p.corrompida)
  await new Promise((r) => setTimeout(r, (fim - Date.now()) / 3))
  nota('FALHA 1 começa: sem rede (Caio)'); await caio.ctx.setOffline(true)
  await new Promise((r) => setTimeout(r, 90_000))
  await caio.ctx.setOffline(false); nota('FALHA 1 termina: rede volta (Caio)')
  await new Promise((r) => setTimeout(r, Math.max(0, (fim - Date.now()) / 2 - 45_000)))
  nota('FALHA 2 começa: resposta corrompida (Duda)')
  await duda.page.route(/rest\/v1\/session_characters/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"oops": [' }))
  await new Promise((r) => setTimeout(r, 90_000))
  await duda.page.unroute(/rest\/v1\/session_characters/); nota('FALHA 2 termina (Duda)')
})()
await Promise.all([mestre, ...gestos, falhas])
nota('fim do roteiro; esperando o último envio (70 s)')
await new Promise((r) => setTimeout(r, 70_000))
const stats = abas.map((a) => {
  const q = [...a.quadros].sort((x, y) => x - y)
  const med = q.reduce((s, v) => s + v, 0) / (q.length || 1)
  return { pessoa: a.p.nome, lento: !!a.p.lento, registro: !a.p.semRegistro, quadros: q.length, gapMedioMs: +med.toFixed(2), p95Ms: +(q[Math.floor(q.length * 0.95)] ?? 0).toFixed(2) }
})
fs.writeFileSync(`${out}/medida-mapa.json`, JSON.stringify(stats, null, 1))
fs.writeFileSync(`${out}/roteiro-eventos.json`, JSON.stringify({ inicio: new Date(t0).toISOString(), minutos: MIN, eventos }, null, 1))
console.log(JSON.stringify(stats))
await browser.close()
