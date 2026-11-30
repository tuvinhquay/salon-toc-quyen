import { createServer } from 'node:http'
import process from 'node:process'
import { log } from 'node:console'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const SERVER_PORT = Number(process.env.TERMUX_SERVER_PORT || 8787)
export const SERVER_NAME = 'salon-toc-quyen-termux-server'
const PAIR_TTL_MS = 15 * 60 * 1000
const MAX_MESSAGE_LENGTH = 240
const MAX_QUEUE_LENGTH = 30

function sendJson(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(payload))
}

async function readJson(request) {
  request.setEncoding('utf8')
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > 4096) throw new Error('BODY_TOO_LARGE')
  }
  if (!body) return {}
  try { return JSON.parse(body) } catch { throw new Error('INVALID_JSON') }
}

export function createTermuxServer() {
  const rooms = new Map()
  const codes = new Map()
  const tokens = new Map()

  function cleanupExpired() {
    const now = Date.now()
    for (const [id, room] of rooms) {
      if (room.expiresAt <= now) {
        rooms.delete(id)
        codes.delete(room.code)
        tokens.delete(room.ownerToken)
        if (room.employeeToken) tokens.delete(room.employeeToken)
      }
    }
  }

  function roomForRequest(request) {
    const auth = request.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    const record = tokens.get(token)
    if (!record) return null
    const room = rooms.get(record.roomId)
    if (!room || room.expiresAt <= Date.now()) return null
    return { token, role: record.role, room }
  }

  return createServer(async (request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')

    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }

    cleanupExpired()

    if (request.method === 'GET' && (request.url === '/health' || request.url === '/api/health')) {
      sendJson(response, 200, {
        ok: true,
        service: SERVER_NAME,
        protocolVersion: 1,
        capabilities: ['health-check', 'ephemeral-owner-employee-pairing', 'test-message-relay'],
        message: 'Termux LAN server is reachable. Pairing relays test messages only; salon business data sync is not enabled.',
        timestamp: new Date().toISOString(),
      })
      return
    }

    if (request.method === 'POST' && request.url === '/api/pair/create') {
      const roomId = randomUUID()
      const code = randomBytes(6).toString('hex').toUpperCase()
      const ownerToken = randomBytes(32).toString('hex')
      const room = {
        id: roomId, code, ownerToken, employeeToken: null,
        expiresAt: Date.now() + PAIR_TTL_MS,
        messages: { owner: [], employee: [] },
      }
      rooms.set(roomId, room)
      codes.set(code, roomId)
      tokens.set(ownerToken, { roomId, role: 'owner' })
      sendJson(response, 201, { ok: true, pairId: roomId, code, token: ownerToken, expiresAt: new Date(room.expiresAt).toISOString() })
      return
    }

    if (request.method === 'POST' && request.url === '/api/pair/join') {
      let body
      try { body = await readJson(request) } catch (error) {
        sendJson(response, 400, { ok: false, error: error.message === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' })
        return
      }
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
      const roomId = codes.get(code)
      const room = roomId ? rooms.get(roomId) : null
      if (!room || room.expiresAt <= Date.now() || room.employeeToken) {
        sendJson(response, 400, { ok: false, error: 'PAIR_CODE_INVALID_OR_USED' })
        return
      }
      const employeeToken = randomBytes(32).toString('hex')
      room.employeeToken = employeeToken
      codes.delete(code)
      tokens.set(employeeToken, { roomId, role: 'employee' })
      sendJson(response, 200, { ok: true, pairId: room.id, token: employeeToken, expiresAt: new Date(room.expiresAt).toISOString() })
      return
    }

    if (request.method === 'POST' && request.url === '/api/pair/message') {
      const session = roomForRequest(request)
      if (!session) { sendJson(response, 401, { ok: false, error: 'PAIR_SESSION_INVALID' }); return }
      let body
      try { body = await readJson(request) } catch (error) {
        sendJson(response, 400, { ok: false, error: error.message === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' })
        return
      }
      const message = typeof body.message === 'string' ? body.message.trim() : ''
      if (!message || message.length > MAX_MESSAGE_LENGTH) {
        sendJson(response, 400, { ok: false, error: 'MESSAGE_INVALID' })
        return
      }
      const recipient = session.role === 'owner' ? 'employee' : 'owner'
      const queue = session.room.messages[recipient]
      if (queue.length >= MAX_QUEUE_LENGTH) { sendJson(response, 429, { ok: false, error: 'MESSAGE_QUEUE_FULL' }); return }
      queue.push({ id: randomUUID(), from: session.role, message, createdAt: new Date().toISOString() })
      sendJson(response, 202, { ok: true, deliveredToQueue: recipient })
      return
    }

    if (request.method === 'GET' && request.url === '/api/pair/messages') {
      const session = roomForRequest(request)
      if (!session) { sendJson(response, 401, { ok: false, error: 'PAIR_SESSION_INVALID' }); return }
      const queue = session.room.messages[session.role]
      const messages = queue.splice(0, queue.length)
      sendJson(response, 200, { ok: true, messages })
      return
    }

    if (request.method === 'POST' && request.url === '/api/pair/close') {
      const session = roomForRequest(request)
      if (!session) { sendJson(response, 401, { ok: false, error: 'PAIR_SESSION_INVALID' }); return }
      rooms.delete(session.room.id)
      codes.delete(session.room.code)
      tokens.delete(session.room.ownerToken)
      if (session.room.employeeToken) tokens.delete(session.room.employeeToken)
      sendJson(response, 200, { ok: true, closed: true })
      return
    }

    sendJson(response, 404, { ok: false, error: 'NOT_FOUND' })
  })
}

export function startTermuxServer() {
  const server = createTermuxServer()
  server.listen(SERVER_PORT, '0.0.0.0', () => {
    log('TÓC QUYỀN local test server')
    log('Listening: http://0.0.0.0:' + SERVER_PORT)
    log('Health:    http://<TERMUX_WIFI_IP>:' + SERVER_PORT + '/health')
    log('Only temporary test pairing/message relay is enabled; salon data sync is not.')
  })
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startTermuxServer()
}
