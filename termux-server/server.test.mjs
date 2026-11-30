import test from 'node:test'
import assert from 'node:assert/strict'
import { createTermuxServer, SERVER_NAME } from './server.mjs'

test('health endpoint reports protocol and no data relay capability', async () => {
  const server = createTermuxServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/health`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), '*')
    const body = await response.json()
    assert.equal(body.ok, true)
    assert.equal(body.service, SERVER_NAME)
    assert.equal(body.protocolVersion, 1)
    assert.deepEqual(body.capabilities, ['health-check'])
    assert.match(body.message, /relay is not enabled/i)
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
    const response = await fetch(`http://127.0.0.1:${address.port}/api/relay`)
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { ok: false, error: 'NOT_FOUND' })
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
