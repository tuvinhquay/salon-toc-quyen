import { describe, expect, it } from 'vitest'
import { acquireWriterLease, assertWriterFence, WriterLeaseError, type WriterLease, type WriterLeaseStore } from '../src/sync/writer-lease'

class MemoryLeaseStore implements WriterLeaseStore {
  private leases = new Map<string, WriterLease>()
  async read(salonId: string) { return this.leases.get(salonId) ?? null }
  async compareAndSwap(salonId: string, expectedEpoch: number | null, next: WriterLease) {
    const current = this.leases.get(salonId) ?? null
    if ((current?.epoch ?? null) !== expectedEpoch) return false
    this.leases.set(salonId, next)
    return true
  }
}

describe('writer lease and fencing protocol primitives', () => {
  it('grants the first writer with epoch 1 and allows same-writer renewal without changing epoch', async () => {
    const store = new MemoryLeaseStore()
    const first = await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'pc', now: 1_000, leaseMs: 10_000 })
    const renewed = await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'pc', now: 2_000, leaseMs: 10_000 })
    expect(first.epoch).toBe(1)
    expect(renewed.epoch).toBe(1)
    expect(renewed.expiresAt).toBe(12_000)
  })

  it('does not let another device take over before expiry', async () => {
    const store = new MemoryLeaseStore()
    await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'pc', now: 1_000, leaseMs: 10_000 })
    await expect(acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'iphone', now: 9_000, leaseMs: 10_000 }))
      .rejects.toMatchObject({ code: 'LEASE_HELD' })
  })

  it('increments the fencing epoch after expiry and rejects the stale PC writer', async () => {
    const store = new MemoryLeaseStore()
    const pc = await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'pc', now: 1_000, leaseMs: 10_000 })
    const phone = await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'iphone', now: 11_001, leaseMs: 10_000 })
    expect(phone.epoch).toBe(2)
    await expect(assertWriterFence(store, pc, 11_002)).rejects.toMatchObject({ code: 'FENCED' })
    await expect(assertWriterFence(store, phone, 11_002)).resolves.toMatchObject({ holderDeviceId: 'iphone' })
  })

  it('rejects malformed lease requests and expired claims', async () => {
    const store = new MemoryLeaseStore()
    await expect(acquireWriterLease(store, { salonId: '', deviceId: 'pc', now: 1, leaseMs: 10_000 }))
      .rejects.toBeInstanceOf(WriterLeaseError)
    const claim = await acquireWriterLease(store, { salonId: 'salon-a', deviceId: 'pc', now: 1_000, leaseMs: 1_000 })
    await expect(assertWriterFence(store, claim, 2_000)).rejects.toMatchObject({ code: 'LEASE_EXPIRED' })
  })
})
