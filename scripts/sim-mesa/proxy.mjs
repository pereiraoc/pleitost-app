#!/usr/bin/env node
// Proxy local da mesa simulada (p6-172): junta PostgREST e Realtime sob um só endereço, como o
// gateway do Supabase (/rest/v1, /realtime/v1) e responde o mínimo de /auth/v1 para um login fingido.
// 127.0.0.1:54321 → rest 54331 / realtime 54332. Só para o ambiente descartável.
import http from 'node:http'
import net from 'node:net'

const REST = 54331
const RT = 54332
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-expose-headers': '*',
}
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const url = req.url ?? '/'
  if (url.startsWith('/auth/v1/user')) {
    const tok = (req.headers.authorization ?? '').replace('Bearer ', '')
    try {
      const claims = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString())
      res.writeHead(200, { ...cors, 'content-type': 'application/json' })
      return res.end(JSON.stringify({ id: claims.sub, aud: 'authenticated', role: 'authenticated', email: `${claims.sub}@sim.invalid`, user_metadata: { user_name: claims.nome ?? 'jogador' }, app_metadata: {} }))
    } catch { res.writeHead(401, cors); return res.end('{}') }
  }
  if (url.startsWith('/auth/v1/')) { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end('{}') }
  if (!url.startsWith('/rest/v1/')) { res.writeHead(404, cors); return res.end() }
  const up = http.request({ host: '127.0.0.1', port: REST, path: url.slice('/rest/v1'.length), method: req.method, headers: { ...req.headers, host: '127.0.0.1' } }, (r) => {
    res.writeHead(r.statusCode ?? 502, { ...r.headers, ...cors })
    r.pipe(res)
  })
  up.on('error', () => { res.writeHead(502, cors); res.end() })
  req.pipe(up)
})
server.on('upgrade', (req, socket, head) => {
  if (!(req.url ?? '').startsWith('/realtime/v1/')) return socket.destroy()
  const up = net.connect(RT, '127.0.0.1', () => {
    const path = (req.url ?? '').replace('/realtime/v1', '/socket')
    const headers = Object.entries({ ...req.headers, host: 'realtime-dev.supabase-realtime' }).map(([k, v]) => `${k}: ${v}`).join('\r\n')
    up.write(`${req.method} ${path} HTTP/1.1\r\n${headers}\r\n\r\n`)
    if (head?.length) up.write(head)
    socket.pipe(up).pipe(socket)
  })
  up.on('error', () => socket.destroy())
  socket.on('error', () => up.destroy())
})
server.listen(54321, '127.0.0.1', () => console.log('proxy em 127.0.0.1:54321'))
