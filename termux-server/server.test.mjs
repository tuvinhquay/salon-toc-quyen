import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createTermuxServer, SERVER_NAME } from './server.mjs'

function getJson(port, path) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET' }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: JSON.parse(body),
      }))
    })
    req.on('error', reject)
    req.end()
  })
}

test('health endpoint reports protocol and no data relay capability', async () => {
  const server = createTermuxServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const response = await getJson(address.port, '/health')
    assert.equal(response.status, 200)
    assert.equal(response.headers['access-control-allow-origin'], '*')
    assert.equal(response.body.ok, true)
    assert.equal(response.body.service, SERVER_NAME)
    assert.equal(response.body.protocolVersion, 1)
    assert.deepEqual(response.body.capabilities, ['health-check'])
    assert.match(response.body.message, /relay is not enabled/i)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})

test('unknown routes do not expose data endpoints', async () => {
  const server = createTermuxServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const response = await getJson(address.port, '/api/relay')
    assert.equal(response.status, 404)
    assert.deepEqual(response.body, { ok: false, error: 'NOT_FOUND' })
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
