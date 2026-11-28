import { describe, expect, it } from 'vitest'
import { assertEnaOwnerActor, isValidEnaOwnerMembership } from '../src/app/assistant-ena-policy'
import type { ActorContext } from '../src/db/types'

const actor: ActorContext = { salonId: 'salon-a', actorId: 'owner-a', deviceId: 'device-a' }

describe('ENA owner boundary', () => {
  it('allows only the authenticated identity represented by the verified Owner context', () => {
    expect(() => assertEnaOwnerActor(actor, 'owner-a')).not.toThrow()
  })
  it('rejects a different or missing authenticated identity', () => {
    expect(() => assertEnaOwnerActor(actor, 'employee-b')).toThrow(/không xác minh được quyền Owner/i)
    expect(() => assertEnaOwnerActor(actor, null)).toThrow(/không xác minh được quyền Owner/i)
  })
  it('rejects incomplete salon or device context', () => {
    expect(() => assertEnaOwnerActor({ ...actor, salonId: '' }, 'owner-a')).toThrow()
    expect(() => assertEnaOwnerActor({ ...actor, deviceId: '' }, 'owner-a')).toThrow()
  })
})

describe('ENA membership revalidation', () => {
  const activeOwner = { uid: 'owner-a', salonId: 'salon-a', role: 'owner', status: 'active' }
  it('accepts the active Owner membership for this salon and UID', () => {
    expect(isValidEnaOwnerMembership(actor, 'owner-a', activeOwner)).toBe(true)
    expect(isValidEnaOwnerMembership(actor, 'owner-b', activeOwner)).toBe(false)
    expect(isValidEnaOwnerMembership(actor, 'owner-a', { ...activeOwner, salonId: 'salon-b' })).toBe(false)
    expect(isValidEnaOwnerMembership(actor, 'owner-a', { ...activeOwner, status: 'revoked' })).toBe(false)
    expect(isValidEnaOwnerMembership(actor, 'owner-a', { ...activeOwner, role: 'employee' })).toBe(false)
    expect(isValidEnaOwnerMembership(actor, 'owner-a', { ...activeOwner, uid: 'owner-b' })).toBe(false)
  })
  it('supports older membership documents without a redundant uid field', () => {
    const legacyMembership = { salonId: 'salon-a', role: 'owner', status: 'active' }
    expect(isValidEnaOwnerMembership(actor, 'owner-a', legacyMembership)).toBe(true)
  })
})
