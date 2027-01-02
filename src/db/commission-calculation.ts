import type { CommissionBasis, CommissionPolicy, Invoice, InvoiceLineSnapshot, Payment, Refund } from './types'

export type CommissionLineResult = {
  invoiceId: string
  invoiceNumber: string
  lineId: string
  serviceName: string
  employeeId: string
  commissionBasis: CommissionBasis
  commissionBaseVnd: number
  collectionRatio: number
  commissionVnd: number
  policyId: string
}

/**
 * Commission is calculated only for service lines assigned to an employee.
 * Payments and refunds are allocated pro-rata against the invoice total so
 * partially collected invoices do not accrue commission on unpaid value.
 */
export function calculateInvoiceCommission(
  invoice: Invoice,
  payments: Payment[],
  refunds: Refund[],
  policies: CommissionPolicy[],
): CommissionLineResult[] {
  const collected = payments
    .filter((payment) => payment.invoiceId === invoice.id && payment.status !== 'void')
    .reduce((sum, payment) => sum + payment.amountVnd, 0)
  const returned = refunds
    .filter((refund) => refund.invoiceId === invoice.id)
    .reduce((sum, refund) => sum + refund.amountVnd, 0)
  const collectionRatio = invoice.totalVnd > 0
    ? Math.max(0, Math.min(1, (collected - returned) / invoice.totalVnd))
    : 0

  return invoice.lines.flatMap((line: InvoiceLineSnapshot) => {
    if (line.lineType !== 'service' || !line.employeeId || collectionRatio <= 0) return []
    const eligible = policies
      .filter((policy) =>
        (policy.active || Boolean(policy.effectiveTo)) &&
        (!policy.employeeId || policy.employeeId === line.employeeId) &&
        (!policy.serviceId || policy.serviceId === line.referenceId) &&
        Date.parse(policy.effectiveFrom) <= Date.parse(invoice.issuedAt) &&
        (!policy.effectiveTo || Date.parse(policy.effectiveTo) > Date.parse(invoice.issuedAt)),
      )
      .sort((a, b) => {
        const specificityA = Number(Boolean(a.employeeId)) + Number(Boolean(a.serviceId))
        const specificityB = Number(Boolean(b.employeeId)) + Number(Boolean(b.serviceId))
        return specificityB - specificityA || Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom)
      })
    const policy = eligible[0]
    if (!policy) return []

    // totalVnd is the line total after discount and tax. Subtracting the
    // tax snapshot yields the discounted service value excluding tax.
    const commissionBaseVnd = policy.commissionBasis === 'paid_total_inc_tax'
      ? Math.max(0, line.totalVnd)
      : Math.max(0, line.totalVnd - line.taxVnd)
    const realizedBase = Math.round(commissionBaseVnd * collectionRatio)
    const commissionVnd = policy.mode === 'percent'
      ? Math.round(realizedBase * policy.value / 100)
      : Math.round(line.quantity * policy.value * collectionRatio)

    return [{
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      lineId: line.id,
      serviceName: line.description,
      employeeId: line.employeeId,
      commissionBasis: policy.commissionBasis ?? 'service_net_ex_tax',
      commissionBaseVnd: realizedBase,
      collectionRatio,
      commissionVnd,
      policyId: policy.id,
    }]
  })
}
