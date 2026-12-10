/**
 * Phase 57A: writer lease/fencing protocol primitives.
 *
 * This module is deliberately storage-agnostic. A production adapter MUST implement
 * compareAndSwap atomically in a strongly consistent authority and use trusted server
 * time. A browser/localStorage/IndexedDB lease is NOT sufficient for split-brain safety.
 */
export type WriterLease = {
  salonId: string
  holderDeviceId: string
  epoch: number
  issuedAt: number
  expiresAt: number
}

export interface WriterLeaseStore {
  read(salonId: string): Promise<WriterLease | null>
  /** Atomically replace the lease only when the currently stored epoch matches. */
  compareAndSwap(salonId: string, expectedEpoch: number | null, next: WriterLease): Promise<boolean>
}

export type AcquireLeaseInput = {
  salonId: string
  deviceId: string
  now: number
  leaseMs: number
  maxAttempts?: number
}

export class WriterLeaseError extends Error {
  constructor(readonly code: 'INVALID_REQUEST' | 'LEASE_HELD' | 'LEASE_RACE' | 'FENCED' | 'LEASE_EXPIRED', message: string) {
    super(message)
    this.name = 'WriterLeaseError'
  }
}

function validateInput(input: AcquireLeaseInput) {
  if (!input.salonId.trim() || !input.deviceId.trim() ||
      !Number.isFinite(input.now) || !Number.isSafeInteger(input.leaseMs) ||
      input.leaseMs < 1_000 || input.leaseMs > 120_000) {
    throw new WriterLeaseError('INVALID_REQUEST', 'Thông tin xin quyền máy chủ không hợp lệ.')
  }
}

export async function acquireWriterLease(store: WriterLeaseStore, input: AcquireLeaseInput): Promise<WriterLease> {
  validateInput(input)
  const maxAttempts = input.maxAttempts ?? 3
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new WriterLeaseError('INVALID_REQUEST', 'Số lần thử cấp quyền không hợp lệ.')
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const current = await store.read(input.salonId)
    if (current && current.salonId !== input.salonId) {
      throw new WriterLeaseError('INVALID_REQUEST', 'Lease thuộc salon khác.')
    }
    if (current && current.expiresAt > input.now && current.holderDeviceId !== input.deviceId) {
      throw new WriterLeaseError('LEASE_HELD', 'Thiết bị khác vẫn đang giữ quyền máy chủ.')
    }

    const renewingLease = current && current.holderDeviceId === input.deviceId && current.expiresAt > input.now ? current : null
    const next: WriterLease = {
      salonId: input.salonId,
      holderDeviceId: input.deviceId,
      epoch: renewingLease ? renewingLease.epoch : (current?.epoch ?? 0) + 1,
      issuedAt: renewingLease ? renewingLease.issuedAt : input.now,
      expiresAt: input.now + input.leaseMs,
    }
    if (await store.compareAndSwap(input.salonId, current?.epoch ?? null, next)) return next
  }
  throw new WriterLeaseError('LEASE_RACE', 'Có thiết bị khác vừa thay đổi quyền máy chủ. Hãy thử lại.')
}

/** Rejects stale writers even if they still believe their local lease is valid. */
export async function assertWriterFence(
  store: WriterLeaseStore,
  claim: Pick<WriterLease, 'salonId' | 'holderDeviceId' | 'epoch'>,
  now: number,
): Promise<WriterLease> {
  const current = await store.read(claim.salonId)
  if (!current || current.expiresAt <= now) {
    throw new WriterLeaseError('LEASE_EXPIRED', 'Quyền máy chủ đã hết hạn.')
  }
  if (current.holderDeviceId !== claim.holderDeviceId || current.epoch !== claim.epoch) {
    throw new WriterLeaseError('FENCED', 'Thiết bị đã mất quyền ghi dữ liệu; yêu cầu bị chặn.')
  }
  return current
}
