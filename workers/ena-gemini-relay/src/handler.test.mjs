import { Buffer } from 'node:buffer'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createHandler } from './handler.mjs'

function mockRequest(method, url, headers = {}, body = '') {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  req.headers = headers
  req[Symbol.asyncIterator] = async function* () { if (body) yield Buffer.from(body) }
  return req
}

function mockResponse() {
  return {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body || '' },
  }
}

test('health endpoint does not expose secrets', async () => {
  const handler = createHandler({ GEMINI_API_KEY: 'never-return-this' })
  const res = mockResponse()
  await handler(mockRequest('GET', '/health'), res)
  assert.equal(res.status, 200)
  assert.deepEqual(JSON.parse(res.body), { ok: true, service: 'ena-gemini-regional-relay' })
  assert.equal(res.body.includes('never-return-this'), false)
})

test('rejects calls without the relay secret', async () => {
  const handler = createHandler({ ENA_RELAY_SHARED_SECRET: 'correct-secret' })
  const res = mockResponse()
  await handler(mockRequest('POST', '/api/gemini', {}, JSON.stringify({ prompt: 'hello' })), res)
  assert.equal(res.status, 401)
  assert.equal(JSON.parse(res.body).error, 'ENA_RELAY_UNAUTHORIZED')
})

test('forwards a valid request and returns generated text', async () => {
  let requestedUrl = ''
  const handler = createHandler({
    ENA_RELAY_SHARED_SECRET: 'correct-secret',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
  }, async (url) => {
    requestedUrl = url
    return new globalThis.Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ENA hoạt động' }] } }] }), { status: 200 })
  })
  const res = mockResponse()
  await handler(mockRequest('POST', '/api/gemini', { 'x-ena-relay-secret': 'correct-secret' }, JSON.stringify({ prompt: 'hello' })), res)
  assert.equal(res.status, 200)
  assert.deepEqual(JSON.parse(res.body), { text: 'ENA hoạt động' })
  assert.match(requestedUrl, /generativelanguage\.googleapis\.com/)
})

test('returns a safe location diagnostic when Google rejects relay egress', async () => {
  const handler = createHandler({
    ENA_RELAY_SHARED_SECRET: 'correct-secret',
    GEMINI_API_KEY: 'test-key',
  }, async () => new Response(JSON.stringify({
    error: { status: 'FAILED_PRECONDITION', message: 'User location is not supported for the API use.' },
  }), { status: 400 }))
  const res = mockResponse()
  await handler(mockRequest('POST', '/api/gemini', { 'x-ena-relay-secret': 'correct-secret' }, JSON.stringify({ prompt: 'hello' })), res)
  assert.equal(res.status, 502)
  assert.equal(JSON.parse(res.body).error, 'GEMINI_UPSTREAM_ERROR_HTTP_400_FAILED_PRECONDITION_LOCATION_UNSUPPORTED')
})
