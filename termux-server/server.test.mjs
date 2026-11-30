import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createTermuxServer, SERVER_NAME } from './server.mjs'

function requestJson(port, path, { method = 'GET', token, body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { Accept: 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const req = request({ host: '127.0.0.1', port, path, method, headers }, response => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { text += chunk })
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: JSON.parse(text),
      }))
    })
    req.on('error', reject)
    if (body !== undefined) req.write(JSON.stringify(body))
    req.end()
  })
}

async function withServer(run) {
  const server = createTermuxServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try { await run(address.port) } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

test('health endpoint exposes only non-sensitive protocol capabilities', async () => {
  await withServer(async port => {
    const response = await requestJson(port, '/health')
    assert.equal(response.status, 200)
    assert.equal(response.headers['access-control-allow-origin'], '*')
    assert.equal(response.body.ok, true)
    assert.equal(response.body.service, SERVER_NAME)
    assert.equal(response.body.protocolVersion, 1)
    assert.ok(response.body.capabilities.includes('health-check'))
    assert.match(response.body.message, /salon business data sync is not enabled/i)
  })
})

test('temporary pairing relays messages in both directions and rejects code reuse', async () => {
  await withServer(async port => {
    const created = await requestJson(port, '/api/pair/create', { method: 'POST', body: {} })
    assert.equal(created.status, 201)
    assert.match(created.body.code, /^[A-F0-9]{12}$/)
    assert.equal(typeof created.body.token, 'string')

    const joined = await requestJson(port, '/api/pair/join', { method: 'POST', body: { code: created.body.code } })
    assert.equal(joined.status, 200)
    assert.equal(typeof joined.body.token, 'string')
    assert.notEqual(joined.body.token, created.body.token)

    const reuse = await requestJson(port, '/api/pair/join', { method: 'POST', body: { code: created.body.code } })
    assert.equal(reuse.status, 400)

    const employeeSend = await requestJson(port, '/api/pair/message', {
      method: 'POST', token: joined.body.token, body: { message: 'EMPLOYEE_PING' },
    })
    assert.equal(employeeSend.status, 202)
    const ownerInbox = await requestJson(port, '/api/pair/messages', { token: created.body.token })
    assert.equal(ownerInbox.body.messages.length, 1)
    assert.equal(ownerInbox.body.messages[0].message, 'EMPLOYEE_PING')
    assert.equal(ownerInbox.body.messages[0].from, 'employee')

    const ownerSend = await requestJson(port, '/api/pair/message', {
      method: 'POST', token: created.body.token, body: { message: 'OWNER_ACK' },
    })
    assert.equal(ownerSend.status, 202)
    const employeeInbox = await requestJson(port, '/api/pair/messages', { token: joined.body.token })
    assert.equal(employeeInbox.body.messages.length, 1)
    assert.equal(employeeInbox.body.messages[0].message, 'OWNER_ACK')
    assert.equal(employeeInbox.body.messages[0].from, 'owner')

    const unauthenticated = await requestJson(port, '/api/pair/messages')
    assert.equal(unauthenticated.status, 401)
  })
})

test('unknown routes do not expose arbitrary data endpoints', async () => {
  await withServer(async port => {
    const response = await requestJson(port, '/api/arbitrary')
    assert.equal(response.status, 404)
    assert.deepEqual(response.body, { ok: false, error: 'NOT_FOUND' })
  })
})
