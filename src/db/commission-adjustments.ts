import { salonDb } from './database'
import type { ActorContext, CommissionPayoutAdjustment, Invoice } from './types'

const makeId = () => crypto.randomUUID()
const timestamp = () => new Date().toISOString()

export function calculateCommissionAdjustmentDelta(
  originalCommissionVnd: number,
  netCollectedAtPayoutVnd: number,
  postPayoutRefundsVnd: number,
  postPayoutPaymentsVnd: number,
  previousSignedAdjustmentVnd: number,
) {
  if (![originalCommissionVnd, netCollectedAtPayoutVnd, postPayoutRefundsVnd,
    postPayoutPaymentsVnd, previousSignedAdjustmentVnd].every(Number.isFinite) ||
    originalCommissionVnd <= 0 || netCollectedAtPayoutVnd <= 0) return 0
  const signedOutflow = postPayoutRefundsVnd - postPayoutPaymentsVnd
  const target = Math.round(originalCommissionVnd *
    Math.max(-1, Math.min(1, signedOutflow / netCollectedAtPayoutVnd)))
  return target - previousSignedAdjustmentVnd
}

/**
 * Reconciles post-payout collections/refunds against each immutable payout
 * snapshot. A refund creates a clawback; a later collection can release it.
 * The adjustment ledger is append-only and never edits the original payout.
 * Call only inside a transaction containing payments, refunds, payouts,
 * commissionPayoutAdjustments and auditEvents.
 */
export async function reconcileCommissionPayoutsForInvoice(
  actor: ActorContext,
  invoice: Invoice,
  source: { type: 'payment' | 'refund'; id: string },
) {
  const payouts = await salonDb.commissionPayouts.where('salonId').equals(actor.salonId)
    .filter((payout) => payout.invoiceIds.includes(invoice.id)).toArray()
  if (!payouts.length) return [] as CommissionPayoutAdjustment[]

  const [payments, refunds, allAdjustments] = await Promise.all([
    salonDb.payments.where('salonId').equals(actor.salonId)
      .filter((payment) => payment.invoiceId === invoice.id && payment.status !== 'void').toArray(),
    salonDb.refunds.where('salonId').equals(actor.salonId)
      .filter((refund) => refund.invoiceId === invoice.id).toArray(),
    salonDb.commissionPayoutAdjustments.where('salonId').equals(actor.salonId)
      .filter((row) => row.invoiceId === invoice.id).toArray(),
  ])
  const created: CommissionPayoutAdjustment[] = []

  for (const payout of payouts) {
    const lines = payout.calculationSnapshot.filter((line) => line.invoiceId === invoice.id)
    const originalCommission = lines.reduce((sum, line) => sum + line.commissionVnd, 0)
    const collectionRatio = lines[0]?.collectionRatio ?? 0
    const netCollectedAtPayout = invoice.totalVnd * collectionRatio
    if (originalCommission <= 0 || netCollectedAtPayout <= 0) continue

    const afterPayout = (value: string) => Date.parse(value) > Date.parse(payout.createdAt)
    const postPayoutPayments = payments.filter((row) => afterPayout(row.createdAt))
      .reduce((sum, row) => sum + row.amountVnd, 0)
    const postPayoutRefunds = refunds.filter((row) => afterPayout(row.createdAt))
      .reduce((sum, row) => sum + row.amountVnd, 0)
    const previousSignedAdjustment = allAdjustments
      .filter((row) => row.payoutId === payout.id)
      .reduce((sum, row) => sum + (row.direction === 'decrease' ? row.amountVnd : -row.amountVnd), 0)
    const delta = calculateCommissionAdjustmentDelta(
      originalCommission, netCollectedAtPayout, postPayoutRefunds,
      postPayoutPayments, previousSignedAdjustment,
    )
    if (!delta) continue

    const at = timestamp()
    const adjustment: CommissionPayoutAdjustment = {
      id: makeId(), salonId: actor.salonId, payoutId: payout.id, invoiceId: invoice.id,
      sourceType: source.type, sourceId: source.id,
      direction: delta > 0 ? 'decrease' : 'increase', amountVnd: Math.abs(delta),
      reason: delta > 0
        ? 'Điều chỉnh giảm hoa hồng do hoàn tiền sau kỳ chi trả'
        : 'Điều chỉnh tăng hoa hồng do thu thêm tiền sau kỳ chi trả',
      createdAt: at, updatedAt: at, revision: 1, createdBy: actor.actorId,
      updatedBy: actor.actorId, deviceId: actor.deviceId,
    }
    await salonDb.commissionPayoutAdjustments.add(adjustment)
    await salonDb.auditEvents.add({
      id: makeId(), salonId: actor.salonId, entityType: 'commission', entityId: payout.id,
      action: delta > 0 ? 'refunded' : 'paid', occurredAt: at,
      actorId: actor.actorId, deviceId: actor.deviceId,
      summary: adjustment.reason + ': ' + Math.abs(delta).toLocaleString('vi-VN') + ' ₫',
    })
    created.push(adjustment)
  }
  return created
}

export async function listCommissionPayoutAdjustments(actor: ActorContext) {
  if (!actor.salonId.trim() || !actor.actorId.trim() || !actor.deviceId.trim()) {
    throw new Error('Thiếu ngữ cảnh salon/người thao tác/thiết bị.')
  }
  return salonDb.commissionPayoutAdjustments.where('salonId').equals(actor.salonId).sortBy('createdAt')
}
