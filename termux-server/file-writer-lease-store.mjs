import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

/**
 * Durable lease state for a SINGLE Node server process.
 *
 * This survives process restarts and serializes concurrent requests in this process.
 * It is NOT a distributed consensus service and MUST NOT be used as the sole fencing
 * authority when independent PC/mobile hosts can be active at the same time.
 * Production multi-host failover requires a strongly consistent shared coordinator.
 */
export class FileWriterLeaseStore {
  #filePath
  #queue = Promise.resolve()

  constructor(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('LEASE_STORE_PATH_REQUIRED')
    this.#filePath = filePath
  }

  async #readAll() {
    try {
      const raw = await readFile(this.#filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (!parsed || parsed.version !== 1 || !parsed.leases || typeof parsed.leases !== 'object' || Array.isArray(parsed.leases)) {
        throw new Error('LEASE_STORE_CORRUPT')
      }
      return parsed
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return { version: 1, leases: {} }
      }
      throw error
    }
  }

  async #writeAll(data) {
    await mkdir(dirname(this.#filePath), { recursive: true })
    const temporaryPath = join(dirname(this.#filePath), `.lease-state-${randomUUID()}.tmp`)
    try {
      await writeFile(temporaryPath, JSON.stringify(data), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      await rename(temporaryPath, this.#filePath)
    } catch (error) {
      const { unlink } = await import('node:fs/promises')
      await unlink(temporaryPath).catch(() => {})
      throw error
    }
  }

  async #exclusive(operation) {
    const result = this.#queue.then(operation)
    this.#queue = result.then(() => undefined, () => undefined)
    return result
  }

  async read(salonId) {
    return this.#exclusive(async () => {
      const data = await this.#readAll()
      return data.leases[salonId] ?? null
    })
  }

  async compareAndSwap(salonId, expectedEpoch, next) {
    return this.#exclusive(async () => {
      const data = await this.#readAll()
      const current = data.leases[salonId] ?? null
      if ((current?.epoch ?? null) !== expectedEpoch) return false
      if (!next || next.salonId !== salonId || !Number.isSafeInteger(next.epoch) ||
          next.epoch < 1 || !Number.isFinite(next.issuedAt) ||
          !Number.isFinite(next.expiresAt) || next.expiresAt <= next.issuedAt ||
          typeof next.holderDeviceId !== 'string' || !next.holderDeviceId.trim()) {
        throw new Error('LEASE_RECORD_INVALID')
      }
      data.leases[salonId] = next
      await this.#writeAll(data)
      return true
    })
  }
}
