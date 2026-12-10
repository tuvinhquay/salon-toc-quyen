import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DurableChangeJournal, MIN_CHANGE_RETENTION_MS } from './durable-change-journal.mjs'

const change = (id, encryptedPayload = `cipher-${id}`) => ({
  id, entityType: 'customer', entityId: `customer-${id}`, operation: 'update',
  baseRevision: 1, entityRevision: 2, encryptedPayload, createdAt: '2026-12-10T00:00:00.000Z',
})

async function withJournal(run) {
  const dir = await mkdtemp(join(tmpdir(), 'salon-journal-'))
  const path = join(dir, 'journal.json')
  try { await run(new DurableChangeJournal(path), path) }
  finally { await rm(dir, { recursive: true, force: true }) }
}

test('journal appends ciphertext only, deduplicates retries, and survives restart', async () => {
  await withJournal(async (journal, path) => {
    const batch = [change('c1'), change('c2')]
    assert.deepEqual(await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'android', changes: batch, now: 1000 }), { inserted: 2, duplicates: 0 })
    assert.deepEqual(await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'android', changes: batch, now: 2000 }), { inserted: 0, duplicates: 2 })
    const afterRestart = new DurableChangeJournal(path)
    const restored = await afterRestart.readAfter({ salonId: 'salon-a', afterSequence: 0, limit: 10 })
    assert.equal(restored.length, 2)
    assert.equal(restored[0].encryptedPayload, 'cipher-c1')
    assert.equal('fullName' in restored[0], false)
  })
})

test('journal rejects idempotency key reuse with different ciphertext', async () => {
  await withJournal(async journal => {
    await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'android', changes: [change('same')], now: 1000 })
    await assert.rejects(journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'android', changes: [change('same', 'different-cipher')], now: 2000 }), /IDEMPOTENCY_CONFLICT/)
  })
})

test('journal cursors and acknowledgements are salon-scoped', async () => {
  await withJournal(async journal => {
    await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'pc', changes: [change('a1'), change('a2')], now: 1000 })
    await journal.appendBatch({ salonId: 'salon-b', sourceDeviceId: 'pc', changes: [change('b1')], now: 1000 })
    const page = await journal.readAfter({ salonId: 'salon-a', afterSequence: 0, limit: 10 })
    assert.equal(page.length, 2)
    await journal.acknowledge({ salonId: 'salon-a', peerDeviceId: 'iphone', changeIds: ['a1'], now: 2000 })
    await assert.rejects(journal.acknowledge({ salonId: 'salon-a', peerDeviceId: 'iphone', changeIds: ['b1'] }), /ACK_UNKNOWN_CHANGE/)
  })
})

test('journal retains unacknowledged changes and enforces at least ten-day retention', async () => {
  await withJournal(async journal => {
    const old = change('old')
    await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'pc', changes: [old], now: 1000 })
    await journal.acknowledge({ salonId: 'salon-a', peerDeviceId: 'iphone', changeIds: ['old'], now: 2000 })
    await assert.rejects(journal.prune({ now: 1000 + MIN_CHANGE_RETENTION_MS + 1, retentionMs: MIN_CHANGE_RETENTION_MS - 1 }), /RETENTION_INVALID/)
    const notYetSafe = await journal.prune({ now: 1000 + MIN_CHANGE_RETENTION_MS + 1 })
    assert.deepEqual(notYetSafe, { removed: 0, retained: 1 })
    const result = await journal.prune({ now: 1000 + MIN_CHANGE_RETENTION_MS + 1, fullyReplicatedChangeIds: [{ salonId: 'salon-a', changeId: 'old' }] })
    assert.deepEqual(result, { removed: 1, retained: 0 })
  })
  await withJournal(async journal => {
    await journal.appendBatch({ salonId: 'salon-a', sourceDeviceId: 'pc', changes: [change('pending')], now: 1000 })
    const result = await journal.prune({ now: 1000 + MIN_CHANGE_RETENTION_MS + 1 })
    assert.deepEqual(result, { removed: 0, retained: 1 })
  })
})
