import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const MIN_CHANGE_RETENTION_MS = 10 * 24 * 60 * 60 * 1000
const MAX_BATCH = 500
const MAX_CIPHERTEXT_CHARS = 5_000_000

/**
 * Durable ciphertext-only journal for a single Node host process.
 * It is a storage primitive, not a public API or distributed consensus service.
 */
export class DurableChangeJournal {
  #filePath
  #queue = Promise.resolve()

  constructor(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('JOURNAL_PATH_REQUIRED')
    this.#filePath = filePath
  }

  async #exclusive(operation) {
    const result = this.#queue.then(operation)
    this.#queue = result.then(() => undefined, () => undefined)
    return result
  }

  async #read() {
    try {
      const data = JSON.parse(await readFile(this.#filePath, 'utf8'))
      if (!data || data.version !== 1 || !Array.isArray(data.entries) || !data.acks || typeof data.acks !== 'object') {
        throw new Error('JOURNAL_CORRUPT')
      }
      return data
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return { version: 1, nextSequence: 1, entries: [], acks: {} }
      }
      throw error
    }
  }

  async #write(data) {
    await mkdir(dirname(this.#filePath), { recursive: true })
    const temp = join(dirname(this.#filePath), `.journal-${randomUUID()}.tmp`)
    try {
      await writeFile(temp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      await rename(temp, this.#filePath)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
  }

  async appendBatch({ salonId, sourceDeviceId, changes, now = Date.now() }) {
    return this.#exclusive(async () => {
      if (typeof salonId !== 'string' || !salonId.trim() || typeof sourceDeviceId !== 'string' || !sourceDeviceId.trim() ||
          !Array.isArray(changes) || changes.length < 1 || changes.length > MAX_BATCH || !Number.isFinite(now)) {
        throw new Error('JOURNAL_BATCH_INVALID')
      }
      const data = await this.#read()
      if (!Number.isSafeInteger(data.nextSequence) || data.nextSequence < 1) data.nextSequence = data.entries.reduce((max, entry) => Math.max(max, Number(entry.sequence) || 0), 0) + 1
      const byId = new Map(data.entries.filter(x => x.salonId === salonId).map(x => [x.id, x]))
      let inserted = 0
      for (const change of changes) {
        if (!change || typeof change.id !== 'string' || !change.id.trim() ||
            typeof change.entityType !== 'string' || !change.entityType.trim() ||
            typeof change.entityId !== 'string' || !change.entityId.trim() ||
            !['create', 'update', 'archive'].includes(change.operation) ||
            !Number.isSafeInteger(change.baseRevision) || !Number.isSafeInteger(change.entityRevision) ||
            change.entityRevision <= change.baseRevision ||
            typeof change.encryptedPayload !== 'string' || !change.encryptedPayload.trim() ||
            change.encryptedPayload.length > MAX_CIPHERTEXT_CHARS ||
            typeof change.createdAt !== 'string' || !Number.isFinite(Date.parse(change.createdAt))) {
          throw new Error('JOURNAL_CHANGE_INVALID')
        }
        const existing = byId.get(change.id)
        if (existing) {
          if (existing.sourceDeviceId !== sourceDeviceId ||
              existing.encryptedPayload !== change.encryptedPayload ||
              existing.entityId !== change.entityId || existing.entityType !== change.entityType ||
              existing.operation !== change.operation || existing.baseRevision !== change.baseRevision ||
              existing.entityRevision !== change.entityRevision) {
            throw new Error('JOURNAL_IDEMPOTENCY_CONFLICT')
          }
          continue
        }
        const entry = { salonId, sourceDeviceId, ...change, sequence: data.nextSequence++, receivedAt: now }
        data.entries.push(entry)
        byId.set(change.id, entry)
        inserted += 1
      }
      if (inserted) await this.#write(data)
      return { inserted, duplicates: changes.length - inserted }
    })
  }

  async readAfter({ salonId, afterSequence = 0, limit = 100 }) {
    return this.#exclusive(async () => {
      if (typeof salonId !== 'string' || !salonId.trim() || !Number.isSafeInteger(afterSequence) || afterSequence < 0 ||
          !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_BATCH) throw new Error('JOURNAL_CURSOR_INVALID')
      const data = await this.#read()
      return data.entries.filter(x => x.salonId === salonId && x.sequence > afterSequence)
        .sort((a, b) => a.sequence - b.sequence).slice(0, limit)
    })
  }

  async acknowledge({ salonId, peerDeviceId, changeIds, now = Date.now() }) {
    return this.#exclusive(async () => {
      if (typeof salonId !== 'string' || !salonId.trim() || typeof peerDeviceId !== 'string' || !peerDeviceId.trim() ||
          !Array.isArray(changeIds) || changeIds.length < 1 || changeIds.length > MAX_BATCH ||
          changeIds.some(id => typeof id !== 'string' || !id.trim()) || !Number.isFinite(now)) {
        throw new Error('JOURNAL_ACK_INVALID')
      }
      const data = await this.#read()
      const known = new Set(data.entries.filter(x => x.salonId === salonId).map(x => x.id))
      if (changeIds.some(id => !known.has(id))) throw new Error('JOURNAL_ACK_UNKNOWN_CHANGE')
      const key = `${salonId}:${peerDeviceId}`
      const previous = new Set(data.acks[key] ?? [])
      for (const id of changeIds) previous.add(id)
      data.acks[key] = [...previous]
      await this.#write(data)
      return { acknowledged: changeIds.length, totalForPeer: previous.size, acknowledgedAt: now }
    })
  }

  async prune({ now = Date.now(), retentionMs = MIN_CHANGE_RETENTION_MS, fullyReplicatedChangeIds = [] } = {}) {
    return this.#exclusive(async () => {
      if (!Number.isFinite(now) || !Number.isSafeInteger(retentionMs) || retentionMs < MIN_CHANGE_RETENTION_MS ||
          !Array.isArray(fullyReplicatedChangeIds) || fullyReplicatedChangeIds.some(item => !item || typeof item.salonId !== 'string' || !item.salonId.trim() || typeof item.changeId !== 'string' || !item.changeId.trim())) {
        throw new Error('JOURNAL_RETENTION_INVALID')
      }
      const data = await this.#read()
      const cutoff = now - retentionMs
      const before = data.entries.length
      const safeToDelete = new Set(fullyReplicatedChangeIds.map(item => `${item.salonId}: ${item.changeId}`))
      data.entries = data.entries.filter(entry => entry.receivedAt > cutoff || !safeToDelete.has(`${entry.salonId}: ${entry.id}`))
      const removed = before - data.entries.length
      if (removed) {
        const retainedIds = new Set(data.entries.map(entry => entry.id))
        for (const [key, ids] of Object.entries(data.acks)) data.acks[key] = ids.filter(id => retainedIds.has(id))
        await this.#write(data)
      }
      return { removed, retained: data.entries.length }
    })
  }
}
