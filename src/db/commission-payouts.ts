import { salonDb } from './database'
import { calculateInvoiceCommission } from './commission-calculation'
import type { ActorContext, CommissionPayout, PaymentMethod } from './types'

const makeId = () => crypto.randomUUID()
const timestamp = () => new Date().toISOString()

export type CommissionPayoutInput = {
  employeeId: string
  periodStart: string
  periodEnd: string
  method: PaymentMethod
  paidAt: string
  reference?: string
}

/**
 * Posts a commission payout against fully settled invoices only. This avoids
 * paying on an unpaid balance and snapshots the exact policy/calculation used.
 * Periods for the same employee cannot overlap, preventing duplicate payouts.
 */
export async function createCommissionPayout(actor: ActorContext, input: CommissionPayoutInput) {
  if (!actor.salonId.trim() || !actor.actorId.trim() || !actor.deviceId.trim()) {
    throw new Error('Thiếu ngữ cảnh salon/người thao tác/thiết bị.')
  }
  if (!input.employeeId.trim() || !Number.isFinite(Date.parse(input.periodStart)) ||
      !Number.isFinite(Date.parse(input.periodEnd)) || Date.parse(input.periodEnd) < Date.parse(input.periodStart) ||
      !Number.isFinite(Date.parse(input.paidAt))) {
    throw new Error('Nhân viên hoặc khoảng thời gian chi trả không hợp lệ.')
  }
  const employee = await salonDb.employees.get(input.employeeId)
  if (!employee || employee.salonId !== actor.salonId) throw new Error('Không tìm thấy nhân viên trong salon.')
  const existing = await salonDb.commissionPayouts.where('salonId').equals(actor.salonId).toArray()
  const start = Date.parse(input.periodStart)
  const end = Date.parse(input.periodEnd)
  if (existing.some((row) => row.employeeId === input.employeeId &&
      start <= Date.parse(row.periodEnd) && end >= Date.parse(row.periodStart))) {
    throw new Error('Khoảng thời gian này đã được chi trả hoặc trùng với kỳ chi trả trước đó.')
  }

  const invoices = await salonDb.invoices.where('salonId').equals(actor.salonId)
    .filter((invoice) => invoice.status !== 'void' &&
      Date.parse(invoice.issuedAt) >= start && Date.parse(invoice.issuedAt) <= end &&
      invoice.lines.some((line) => line.lineType === 'service' && line.employeeId === input.employeeId))
    .toArray()
  const invoiceIds = new Set(invoices.map((invoice) => invoice.id))
  const payments = await salonDb.payments.where('salonId').equals(actor.salonId)
    .filter((payment) => invoiceIds.has(payment.invoiceId)).toArray()
  const refunds = await salonDb.refunds.where('salonId').equals(actor.salonId)
    .filter((refund) => invoiceIds.has(refund.invoiceId)).toArray()
  const policies = await salonDb.commissionPolicies.where('salonId').equals(actor.salonId).toArray()

  const unsettled = invoices.filter((invoice) => invoice.status === 'partially_paid' || invoice.status === 'issued')
  if (unsettled.length) {
    throw new Error('Kỳ này còn hóa đơn chưa thanh toán đủ. Hãy hoàn tất thu tiền trước khi chốt hoa hồng để tránh chi thiếu hoặc chi trùng.')
  }
  const calculationSnapshot = invoices.flatMap((invoice) =>
    calculateInvoiceCommission(invoice, payments, refunds, policies)
      .filter((line) => line.employeeId === input.employeeId)
      .map((line) => ({
        invoiceId: line.invoiceId,
        invoiceNumber: line.invoiceNumber,
        lineId: line.lineId,
        serviceName: line.serviceName,
        quantity: invoice.lines.find((item) => item.id === line.lineId)?.quantity ?? 0,
        commissionBaseVnd: line.commissionBaseVnd,
        collectionRatio: line.collectionRatio,
        policyId: line.policyId,
        policyMode: policies.find((policy) => policy.id === line.policyId)?.mode ?? 'percent',
        policyValue: policies.find((policy) => policy.id === line.policyId)?.value ?? 0,
        commissionVnd: line.commissionVnd,
      })),
  )
  const amountVnd = calculationSnapshot.reduce((sum, line) => sum + line.commissionVnd, 0)
  if (amountVnd <= 0) throw new Error('Không có hoa hồng đủ điều kiện để ghi nhận chi trả trong kỳ này.')

  const at = timestamp()
  const payout: CommissionPayout = {
    id: makeId(), salonId: actor.salonId, employeeId: employee.id,
    periodStart: input.periodStart, periodEnd: input.periodEnd, amountVnd,
    method: input.method, paidAt: input.paidAt, reference: input.reference?.trim().slice(0, 200) ?? '',
    commissionBasis: calculationSnapshot.some((line) =>
      policies.find((policy) => policy.id === line.policyId)?.commissionBasis === 'paid_total_inc_tax')
      ? 'paid_total_inc_tax' : 'service_net_ex_tax',
    status: 'paid', invoiceIds: [...new Set(calculationSnapshot.map((line) => line.invoiceId))],
    calculationSnapshot, createdAt: at, updatedAt: at, revision: 1,
    createdBy: actor.actorId, updatedBy: actor.actorId, deviceId: actor.deviceId,
  }

  await salonDb.transaction('rw', salonDb.commissionPayouts, salonDb.auditEvents, async () => {
    const duplicate = await salonDb.commissionPayouts.where('salonId').equals(actor.salonId)
      .filter((row) => row.employeeId === input.employeeId &&
        start <= Date.parse(row.periodEnd) && end >= Date.parse(row.periodStart)).first()
    if (duplicate) throw new Error('Kỳ chi trả vừa được ghi nhận ở thao tác khác. Không tạo khoản chi trùng.')
    await salonDb.commissionPayouts.add(payout)
    await salonDb.auditEvents.add({
      id: makeId(), salonId: actor.salonId, entityType: 'commission', entityId: payout.id,
      action: 'paid', occurredAt: at, actorId: actor.actorId, deviceId: actor.deviceId,
      summary: 'Đã chi hoa hồng cho ' + employee.fullName + ': ' + amountVnd.toLocaleString('vi-VN') + ' ₫',
    })
  })

  const verified = await salonDb.commissionPayouts.get(payout.id)
  if (!verified || verified.amountVnd !== amountVnd ||
      verified.calculationSnapshot.length !== calculationSnapshot.length) {
    throw new Error('Đã ghi sổ chi trả nhưng không xác minh lại được bản ghi. Cần kiểm tra nhật ký trước khi thao tác lại.')
  }
  return { ...verified, employeeName: employee.fullName }
}

export async function listCommissionPayouts(actor: ActorContext) {
  if (!actor.salonId.trim() || !actor.actorId.trim() || !actor.deviceId.trim()) {
    throw new Error('Thiếu ngữ cảnh salon/người thao tác/thiết bị.')
  }
  return salonDb.commissionPayouts.where('salonId').equals(actor.salonId).sortBy('paidAt')
}
