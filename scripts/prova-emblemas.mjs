#!/usr/bin/env node
// PROVA DOS EMBLEMAS DOS LUGARES (E17, p6-178): abre a página de cada lugar com
// desenho e recorta o cabeçalho. Uso (dev server no ar, apontado para um
// Supabase falso para não tocar em servidor de verdade):
//   cd app && VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_ANON_KEY=x npx vite --port 5287
//   node scripts/prova-emblemas.mjs <pasta-de-saída> <lista.json>   # lista: [[nome, id do doc], ...]
// Escreve <nome>.png por lugar e resultado.json ({ nome, ok, n, nomes }).
// A sessão é fingida no localStorage (chave sb-127-auth-token) só para passar o
// portão de login do app.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
const out = process.argv[2]
const lista = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 900, height: 700 } })
const exp = Math.floor(Date.now()/1000)+86400*30
const b64 = (o)=>Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:'00000000-0000-0000-0000-000000000001',exp,role:'authenticated',aud:'authenticated'})+'.x'
const sess = {access_token:jwt,refresh_token:'r',token_type:'bearer',expires_in:2592000,expires_at:exp,user:{id:'00000000-0000-0000-0000-000000000001',aud:'authenticated',role:'authenticated',email:'t@example.com',user_metadata:{user_name:'teste'},app_metadata:{}}}
await ctx.addInitScript((s)=>{ try{ localStorage.setItem('sb-127-auth-token', s) }catch{} }, JSON.stringify(sess))
const page = await ctx.newPage()
await page.goto('http://localhost:5287/'); await page.waitForTimeout(15000)
const res = []
for (const [nome, id] of lista) {
  await page.goto('http://localhost:5287/doc/' + id.split('/').map(encodeURIComponent).join('/'))
  let ok = false
  try { await page.waitForSelector('header.doc-header h1', { timeout: 40000 }) ; await page.waitForSelector('[data-emblemas-lugar]', { timeout: 6000 }); ok = true } catch {}
  await page.waitForTimeout(400)
  const n = await page.locator('[data-emblemas-lugar] [data-emblema]').count()
  const nomes = await page.locator('[data-emblemas-lugar] [data-emblema]').evaluateAll(e => e.map(x => x.dataset.emblema))
  const h = page.locator('article').first()
  const safe = nome.replace(/[^\p{L}\p{N}]+/gu, '_')
  await page.screenshot({ path: `${out}/${safe}.png`, clip: { x: 0, y: 0, width: 900, height: 330 } })
  res.push({ nome, ok, n, nomes })
}
fs.writeFileSync(`${out}/resultado.json`, JSON.stringify(res, null, 1))
await b.close()
