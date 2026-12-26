import { describe, expect, it } from 'vitest'
import { calculateCommissionAdjustmentDelta } from '../src/db/commission-adjustments'

describe('commission payout post-settlement adjustments', () => {
  it('claws back commission proportionally after a refund', () => {
    expect(calculateCommissionAdjustmentDelta(10_000, 100_000, 50_000, 0, 0)).toBe(5_000)
  })

  it('releases a prior clawback when the customer pays again', () => {
    expect(calculateCommissionAdjustmentDelta(10_000, 100_000, 50_000, 50_000, 5_000)).toBe(-5_000)
  })

  it('caps a full refund at the original commission amount', () => {
    expect(calculateCommissionAdjustmentDelta(10_000, 100_000, 150_000, 0, 0)).toBe(10_000)
  })

  it('returns zero for invalid or empty settlement bases', () => {
    expect(calculateCommissionAdjustmentDelta(10_000, 0, 10_000, 0, 0)).toBe(0)
  })
})
