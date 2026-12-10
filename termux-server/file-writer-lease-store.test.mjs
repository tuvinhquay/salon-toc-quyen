import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FileWriterLeaseStore } from './file-writer-lease-store.mjs'

test('file lease store persists lease across store instances (process restart simulation)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'salon-lease-'))
  const path = join(dir, 'state', 'leases.json')
  try {
    const first = new FileWriterLeaseStore(path)
    const lease = { salonId: 'salon-a', holderDeviceId: 'android-owner', epoch: 4, issuedAt: 1000, expiresAt: 11000 }
    assert.equal(await first.compareAndSwap('salon-a', null, lease), true)
    const afterRestart = new FileWriterLeaseStore(path)
    assert.deepEqual(await afterRestart.read('salon-a'), lease)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('file lease store serializes concurrent compare-and-swap operations', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'salon-lease-race-'))
  const path = join(dir, 'leases.json')
  try {
    const store = new FileWriterLeaseStore(path)
    const make = holderDeviceId => ({ salonId: 'salon-a', holderDeviceId, epoch: 1, issuedAt: 1000, expiresAt: 11000 })
    const results = await Promise.all([
      store.compareAndSwap('salon-a', null, make('pc')),
      store.compareAndSwap('salon-a', null, make('iphone')),
    ])
    assert.equal(results.filter(Boolean).length, 1)
    const current = await store.read('salon-a')
    assert.ok(['pc', 'iphone'].includes(current.holderDeviceId))
    const raw = JSON.parse(await readFile(path, 'utf8'))
    assert.equal(raw.version, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('file lease store refuses malformed persisted state rather than silently resetting', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'salon-lease-corrupt-'))
  const path = join(dir, 'leases.json')
  try {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(path, '{broken', 'utf8')
    const store = new FileWriterLeaseStore(path)
    await assert.rejects(store.read('salon-a'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
