import { createServer } from 'node:http'
import process from 'node:process'
import { log } from 'node:console'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const SERVER_PORT = Number(process.env.TERMUX_SERVER_PORT || 8787)
export const SERVER_NAME = 'salon-toc-quyen-termux-server'

export function createTermuxServer() {
  return createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')

    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }

    if (request.method === 'GET' && (request.url === '/health' || request.url === '/api/health')) {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({
        ok: true,
        service: SERVER_NAME,
        protocolVersion: 1,
        capabilities: ['health-check'],
        message: 'Termux LAN server is reachable. Business data relay is not enabled yet.',
        timestamp: new Date().toISOString(),
      }))
      return
    }

    response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ ok: false, error: 'NOT_FOUND' }))
  })
}

export function startTermuxServer() {
  const server = createTermuxServer()
  server.listen(SERVER_PORT, '0.0.0.0', () => {
    log('TÓC QUYỀN local test server')
    log(`Listening: http://0.0.0.0:${SERVER_PORT}`)
    log(`Health:    http://<TERMUX_WIFI_IP>:${SERVER_PORT}/health`)
    log('Only the non-sensitive health endpoint is enabled in Phase 53.')
  })
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startTermuxServer()
}
