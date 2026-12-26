import { describe, expect, it } from 'vitest'
import { calculateInvoiceCommission } from '../src/db/commission-calculation'
import type { CommissionPolicy, Invoice, Payment, Refund } from '../src/db/types'

const invoice: Invoice = {
  id: 'inv-1', salonId: 'salon-1', invoiceNumber: 'HD001', customerId: null,
  customerNameSnapshot: 'Khách lẻ', customerPhoneSnapshot: null, status: 'partially_paid',
  issuedAt: '2026-12-01T09:00:00+07:00', subtotalVnd: 1_000_000, discountVnd: 100_000,
  taxVnd: 90_000, totalVnd: 990_000, amountPaidVnd: 495_000,
  lines: [{ id: 'line-1', lineType: 'service', referenceId: 'svc-1', description: 'Nhuộm tóc',
    quantity: 1, unitPriceVnd: 1_000_000, discountVnd: 100_000, taxRatePercent: 10,
    taxVnd: 90_000, totalVnd: 990_000, employeeId: 'emp-1', employeeNameSnapshot: 'Nhân viên A' }],
  notes: '', voidedAt: null, createdAt: '2026-12-01T09:00:00+07:00',
  updatedAt: '2026-12-01T09:00:00+07:00', revision: 1, createdBy: 'owner',
  updatedBy: 'owner', deviceId: 'device-1',
}
const payment: Payment = {
  id: 'pay-1', salonId: 'salon-1', invoiceId: 'inv-1', cashSessionId: null,
  method: 'cash', amountVnd: 495_000, paidAt: '2026-12-01T10:00:00+07:00',
  reference: '', status: 'completed', createdAt: '2026-12-01T10:00:00+07:00',
  updatedAt: '2026-12-01T10:00:00+07:00', revision: 1, createdBy: 'owner',
  updatedBy: 'owner', deviceId: 'device-1',
}
const policy = (commissionBasis: CommissionPolicy['commissionBasis']): CommissionPolicy => ({
  id: 'policy-1', salonId: 'salon-1', employeeId: null, serviceId: null,
  mode: 'percent', value: 30, commissionBasis, effectiveFrom: '2026-01-01T00:00:00+07:00',
  effectiveTo: null, active: true, createdAt: '2026-01-01T00:00:00+07:00',
  updatedAt: '2026-01-01T00:00:00+07:00', revision: 1, createdBy: 'owner',
  updatedBy: 'owner', deviceId: 'device-1',
})

describe('basis-aware collected commission', () => {
  it('calculates discounted service value excluding tax and prorates partial collection', () => {
    const result = calculateInvoiceCommission(invoice, [payment], [], [policy('service_net_ex_tax')])
    expect(result[0]?.commissionBaseVnd).toBe(450_000)
    expect(result[0]?.commissionVnd).toBe(135_000)
  })

  it('supports the alternative paid-total basis including tax', () => {
    const result = calculateInvoiceCommission(invoice, [payment], [], [policy('paid_total_inc_tax')])
    expect(result[0]?.commissionBaseVnd).toBe(495_000)
    expect(result[0]?.commissionVnd).toBe(148_500)
  })

  it('reduces the commission base after a refund', () => {
    const refund: Refund = {
      id: 'refund-1', salonId: 'salon-1', invoiceId: 'inv-1', paymentId: 'pay-1',
      cashSessionId: null, method: 'cash', amountVnd: 99_000, reason: 'Điều chỉnh',
      refundedAt: '2026-12-02T10:00:00+07:00', createdAt: '2026-12-02T10:00:00+07:00',
      updatedAt: '2026-12-02T10:00:00+07:00', revision: 1, createdBy: 'owner',
      updatedBy: 'owner', deviceId: 'device-1',
    }
    const result = calculateInvoiceCommission(invoice, [payment], [refund], [policy('paid_total_inc_tax')])
    expect(result[0]?.commissionBaseVnd).toBe(396_000)
    expect(result[0]?.commissionVnd).toBe(118_800)
  })

  it('does not accrue commission for a service line without an assigned employee', () => {
    const unassigned = { ...invoice, lines: invoice.lines.map((line) => ({ ...line, employeeId: null })) }
    expect(calculateInvoiceCommission(unassigned, [payment], [], [policy('service_net_ex_tax')])).toEqual([])
  })
})
