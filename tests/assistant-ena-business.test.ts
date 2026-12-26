import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/db/repositories', () => ({
  listEmployees: vi.fn(async () => [{ id: 'employee-minh', fullName: 'Trần Minh', status: 'active', role: 'stylist', phone: '0901111111', email: null, joinedAt: '2026-01-01T00:00:00.000Z', notes: '' }]),
  listCustomers: vi.fn(async () => [{ id: 'customer-1', fullName: 'Nguyễn Văn A', phone: '0901234567', archivedAt: null }]),
  listServices: vi.fn(async () => [{ id: 'service-cut', name: 'Cắt tóc', active: true, priceVnd: 150000, durationMinutes: 30 }]),
  listAppointments: vi.fn(async () => [{ id: 'appointment-1', customerId: 'customer-1', customerNameSnapshot: 'Nguyễn Văn A', startAt: '2026-12-26T03:00:00.000Z', endAt: '2026-12-26T03:30:00.000Z', status: 'scheduled' }]),
  listCashSessions: vi.fn(async () => []),
  listInvoices: vi.fn(async () => []),
  listPayments: vi.fn(async () => []),
  listRefunds: vi.fn(async () => []),
  listShifts: vi.fn(async () => [{ id: 'shift-minh', employeeId: 'employee-minh', startAt: '2026-12-26T03:00:00.000Z', endAt: '2026-12-26T11:00:00.000Z', status: 'scheduled', notes: '' }]),
  listProducts: vi.fn(async () => [
    { id: 'product-shampoo', name: 'Dầu gội', unit: 'chai', active: true, trackingMode: 'simple', salePriceVnd: 120000 },
    { id: 'product-dye', name: 'Thuốc nhuộm', unit: 'tuýp', active: true, trackingMode: 'simple' },
    { id: 'product-lot', name: 'Thuốc uốn', unit: 'hộp', active: true, trackingMode: 'lot' },
  ]),
  listSuppliers: vi.fn(async () => [
    { id: 'supplier-abc', name: 'Nhà phân phối ABC', phone: null, archivedAt: null },
    { id: 'supplier-xyz', name: 'Nhà phân phối XYZ', phone: null, archivedAt: null },
  ]),
  listInventoryLots: vi.fn(async () => [{ id: 'lot-shampoo', status: 'active', expiresAt: null, quantityRemaining: 10 }]),
  listPurchaseOrders: vi.fn(async () => [{ id: 'purchase-001', supplierId: 'supplier-abc', orderNumber: 'PO-RECV-01', status: 'partially_received', lines: [
    { productId: 'product-shampoo', productNameSnapshot: 'Dầu gội', quantity: 10, receivedQuantity: 2, unitCostVnd: 50000 },
    { productId: 'product-dye', productNameSnapshot: 'Thuốc nhuộm', quantity: 5, receivedQuantity: 0, unitCostVnd: 100000 },
    { productId: 'product-lot', productNameSnapshot: 'Thuốc uốn', quantity: 2, receivedQuantity: 0, unitCostVnd: 200000 },
  ] }]),
  listTaxPolicies: vi.fn(async () => [{ id: 'tax-vat', name: 'VAT', ratePercent: 8, inclusive: false, active: true, effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveTo: null }]),
  listCommissionPolicies: vi.fn(async () => [
    { id: 'commission-minh', employeeId: 'employee-minh', serviceId: null, mode: 'percent', value: 10, effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveTo: null, active: true },
    { id: 'commission-global', employeeId: null, serviceId: null, mode: 'percent', value: 5, effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveTo: null, active: true },
  ]),
}))
import { parseEnaBusinessDraft } from '../src/app/assistant-ena-business'

const actor = { salonId: 'salon-test', actorId: 'owner-test', deviceId: 'device-test' }
const now = new Date('2026-12-25T03:00:00.000Z')

describe('ENA validated business drafts', () => {
  it('creates a cancellation draft only for one exact appointment and date/time', async () => {
    const draft = await parseEnaBusinessDraft('Hủy lịch hẹn cho khách Nguyễn Văn A ngày 26/12 lúc 10:00', actor, now)
    expect(draft?.kind).toBe('appointment-status')
    if (draft?.kind !== 'appointment-status') throw new Error('Expected appointment-status draft')
    expect(draft.appointmentId).toBe('appointment-1')
    expect(draft.nextStatus).toBe('cancelled')
  })

  it('reschedules one exact appointment and preserves its duration', async () => {
    const draft = await parseEnaBusinessDraft('Đổi lịch hẹn của khách Nguyễn Văn A ngày 26/12 lúc 10:00 sang ngày 27/12 lúc 14:00', actor, now)
    expect(draft?.kind).toBe('appointment-reschedule')
    if (draft?.kind !== 'appointment-reschedule') throw new Error('Expected appointment-reschedule draft')
    expect(draft.appointmentId).toBe('appointment-1')
    expect(draft.input.startAt).toBe('2026-12-27T07:00:00.000Z')
    expect(draft.input.endAt).toBe('2026-12-27T07:30:00.000Z')
  })

  it('does not change an appointment when date or time is missing', async () => {
    expect(await parseEnaBusinessDraft('Hủy lịch hẹn cho khách Nguyễn Văn A', actor, now)).toBeNull()
  })

  it('creates a multi-line service and product invoice using catalog prices and available stock', async () => {
    const draft = await parseEnaBusinessDraft('Lập hóa đơn cho khách Nguyễn Văn A; dịch vụ Cắt tóc số lượng 1; sản phẩm Dầu gội số lượng 2', actor, now)
    expect(draft?.kind).toBe('invoice')
    if (draft?.kind !== 'invoice') throw new Error('Expected invoice draft')
    expect(draft.input.lines).toHaveLength(2)
    expect(draft.input.lines.map(line => line.lineType)).toEqual(['service', 'product'])
    expect(draft.input.lines[1].unitPriceVnd).toBe(120000)
    expect(draft.preview).toContain('421.200')
  })

  it('adds an explicit employee, discount and material consumption to a service invoice line', async () => {
    const draft = await parseEnaBusinessDraft('Lập hóa đơn cho khách Nguyễn Văn A; dịch vụ Cắt tóc số lượng 1 nhân viên Trần Minh chiết khấu 20.000 đồng vật tư Dầu gội số lượng 0.5', actor, now)
    expect(draft?.kind).toBe('invoice')
    if (draft?.kind !== 'invoice') throw new Error('Expected invoice draft')
    const line = draft.input.lines[0]
    expect(line.employeeId).toBe('employee-minh')
    expect(line.discountVnd).toBe(20000)
    expect(line.consumptions).toEqual([{ productId: 'product-shampoo', quantity: 0.5 }])
    expect(draft.preview).toContain('giảm 20.000')
    expect(draft.preview).toContain('nhân viên Trần Minh')
    expect(draft.preview).toContain('vật tư Dầu gội')
    expect(draft.preview).toContain('140.400')
  })

  it('applies a product-line discount before calculating tax and rejects discounts above the line value', async () => {
    const draft = await parseEnaBusinessDraft('Lập hóa đơn cho khách Nguyễn Văn A; sản phẩm Dầu gội số lượng 2 chiết khấu 10.000 đồng', actor, now)
    expect(draft?.kind).toBe('invoice')
    if (draft?.kind !== 'invoice') throw new Error('Expected invoice draft')
    expect(draft.input.lines[0].discountVnd).toBe(10000)
    expect(draft.preview).toContain('248.400')
    expect(await parseEnaBusinessDraft('Lập hóa đơn cho khách Nguyễn Văn A; sản phẩm Dầu gội số lượng 1 chiết khấu 200.000 đồng', actor, now)).toBeNull()
  })

  it('does not draft a product invoice when available stock is insufficient', async () => {
    expect(await parseEnaBusinessDraft('Lập hóa đơn cho khách Nguyễn Văn A; sản phẩm Dầu gội số lượng 20', actor, now)).toBeNull()
  })

  it('creates an employee draft only when name and role are explicit', async () => {
    const draft = await parseEnaBusinessDraft('Thêm nhân viên Nguyễn Văn An vai trò thợ chính, số điện thoại 0901234567', actor, now)
    expect(draft?.kind).toBe('employee')
    if (draft?.kind !== 'employee') throw new Error('Expected employee draft')
    expect(draft.input.fullName).toBe('Nguyễn Văn An')
    expect(draft.input.role).toBe('stylist')
    expect(draft.input.phone).toBe('0901234567')
  })

  it('cancels only an exact scheduled shift for the named employee', async () => {
    const draft = await parseEnaBusinessDraft('Hủy ca làm cho nhân viên Trần Minh ngày 26/12 từ 10:00 đến 18:00', actor, now)
    expect(draft?.kind).toBe('shift')
    if (draft?.kind !== 'shift') throw new Error('Expected shift cancellation draft')
    expect(draft.key).toBe('shift-minh')
    expect(draft.input.status).toBe('cancelled')
  })

  it('changes the time of one exact scheduled employee shift', async () => {
    const draft = await parseEnaBusinessDraft('Đổi ca làm cho nhân viên Trần Minh ngày 26/12 từ 10:00 đến 18:00 sang từ 12:00 đến 20:00', actor, now)
    expect(draft?.kind).toBe('shift')
    if (draft?.kind !== 'shift') throw new Error('Expected shift change draft')
    expect(draft.key).toBe('shift-minh')
    expect(draft.input.startAt).toBe('2026-12-26T05:00:00.000Z')
    expect(draft.input.endAt).toBe('2026-12-26T13:00:00.000Z')
    expect(draft.preview).toContain('Đổi ca làm')
  })

  it('updates an exact employee record and preserves its identity', async () => {
    const draft = await parseEnaBusinessDraft('Cập nhật nhân viên Trần Minh vai trò quản lý, số điện thoại 0912345678', actor, now)
    expect(draft?.kind).toBe('employee')
    if (draft?.kind !== 'employee') throw new Error('Expected employee update draft')
    expect(draft.key).toBe('employee-minh')
    expect(draft.input.role).toBe('manager')
    expect(draft.input.phone).toBe('0912345678')
  })

  it('deactivates an exact employee without guessing a replacement role', async () => {
    const draft = await parseEnaBusinessDraft('Ngừng nhân viên Trần Minh', actor, now)
    expect(draft?.kind).toBe('employee')
    if (draft?.kind !== 'employee') throw new Error('Expected employee deactivation draft')
    expect(draft.key).toBe('employee-minh')
    expect(draft.input.status).toBe('inactive')
    expect(draft.input.role).toBe('stylist')
  })

  it('does not guess an employee role', async () => {
    expect(await parseEnaBusinessDraft('Thêm nhân viên Nguyễn Văn An', actor, now)).toBeNull()
  })

  it('creates an expense draft only with amount, category and payment method', async () => {
    const draft = await parseEnaBusinessDraft('Ghi khoản chi tiền điện, số tiền 500.000 đồng, thanh toán bằng chuyển khoản', actor, now)
    expect(draft?.kind).toBe('expense')
    if (draft?.kind !== 'expense') throw new Error('Expected expense draft')
    expect(draft.input.category).toBe('tiền điện')
    expect(draft.input.amountVnd).toBe(500000)
    expect(draft.input.method).toBe('bank_transfer')
  })

  it('does not guess expense payment method or amount', async () => {
    expect(await parseEnaBusinessDraft('Ghi khoản chi tiền điện số tiền 500.000 đồng', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Ghi khoản chi tiền điện bằng tiền mặt', actor, now)).toBeNull()
  })

  it('creates a cash-session draft only with an explicit opening float', async () => {
    const draft = await parseEnaBusinessDraft('Mở ca thu ngân với tiền đầu ca 1 triệu đồng', actor, now)
    expect(draft?.kind).toBe('cash-open')
    if (draft?.kind !== 'cash-open') throw new Error('Expected cash-open draft')
    expect(draft.input.openingFloatVnd).toBe(1000000)
  })

  it('archives a supplier only when it has no open purchase orders', async () => {
    const draft = await parseEnaBusinessDraft('Lưu trữ nhà cung cấp Nhà phân phối XYZ', actor, now)
    expect(draft?.kind).toBe('supplier-archive')
    if (draft?.kind !== 'supplier-archive') throw new Error('Expected supplier archive draft')
    expect(draft.supplierId).toBe('supplier-xyz')
    expect(await parseEnaBusinessDraft('Lưu trữ nhà cung cấp Nhà phân phối ABC', actor, now)).toBeNull()
  })

  it('updates an exact supplier record rather than creating a duplicate', async () => {
    const draft = await parseEnaBusinessDraft('Cập nhật nhà cung cấp Nhà phân phối ABC, số điện thoại 0912345678, địa chỉ 456 Đường B', actor, now)
    expect(draft?.kind).toBe('supplier')
    if (draft?.kind !== 'supplier') throw new Error('Expected supplier update draft')
    expect(draft.key).toBe('supplier-abc')
    expect(draft.input.phone).toBe('0912345678')
  })

  it('clears supplier phone, email and address only when each field is explicitly named', async () => {
    const draft = await parseEnaBusinessDraft('Cập nhật nhà cung cấp Nhà phân phối ABC, xóa số điện thoại, xóa email, xóa địa chỉ', actor, now)
    expect(draft?.kind).toBe('supplier')
    if (draft?.kind !== 'supplier') throw new Error('Expected supplier update draft')
    expect(draft.key).toBe('supplier-abc')
    expect(draft.input.phone).toBe('')
    expect(draft.input.email).toBe('')
    expect(draft.input.address).toBe('')
    expect(draft.preview).toContain('xóa số điện thoại')
    expect(draft.preview).toContain('xóa email')
    expect(draft.preview).toContain('xóa địa chỉ')
  })

  it('creates a supplier draft from an exact name and optional contact details', async () => {
    const draft = await parseEnaBusinessDraft('Thêm nhà cung cấp Công ty ABC, số điện thoại 0901234567, địa chỉ 123 Đường A', actor, now)
    expect(draft?.kind).toBe('supplier')
    if (draft?.kind !== 'supplier') throw new Error('Expected supplier draft')
    expect(draft.input.name).toBe('Công ty ABC')
    expect(draft.input.phone).toBe('0901234567')
  })

  it('creates a tax-policy draft only when rate and tax-inclusion treatment are explicit', async () => {
    const draft = await parseEnaBusinessDraft('Thiết lập chính sách thuế VAT, thuế suất 8%, giá chưa bao gồm thuế', actor, now)
    expect(draft?.kind).toBe('tax-policy')
    if (draft?.kind !== 'tax-policy') throw new Error('Expected tax-policy draft')
    expect(draft.input.name).toBe('VAT')
    expect(draft.input.ratePercent).toBe(8)
    expect(draft.input.inclusive).toBe(false)
    expect(draft.key).toBe('tax-vat')
  })

  it('does not draft a supplier without a name', async () => {
    expect(await parseEnaBusinessDraft('Thêm nhà cung cấp', actor, now)).toBeNull()
  })

  it('creates a purchase-order draft only for one exact supplier and active product', async () => {
    const draft = await parseEnaBusinessDraft('Đặt đơn mua hàng từ nhà cung cấp Nhà phân phối ABC mã đơn PO-2026-01 sản phẩm Dầu gội số lượng 10 giá nhập 50.000 đồng', actor, now)
    expect(draft?.kind).toBe('purchase-order')
    if (draft?.kind !== 'purchase-order') throw new Error('Expected purchase-order draft')
    expect(draft.input.orderNumber).toBe('PO-2026-01')
    expect(draft.input.lines[0].quantity).toBe(10)
    expect(draft.input.lines[0].unitCostVnd).toBe(50000)
  })

  it('creates a multi-product purchase-order draft and calculates its total', async () => {
    const draft = await parseEnaBusinessDraft('Đặt đơn mua hàng từ nhà cung cấp Nhà phân phối ABC mã đơn PO-2026-02; sản phẩm Dầu gội số lượng 10 giá nhập 50.000 đồng; sản phẩm Thuốc nhuộm số lượng 5 giá nhập 100.000 đồng', actor, now)
    expect(draft?.kind).toBe('purchase-order')
    if (draft?.kind !== 'purchase-order') throw new Error('Expected purchase-order draft')
    expect(draft.input.lines).toHaveLength(2)
    expect(draft.input.lines.map(line => line.productId)).toEqual(['product-shampoo', 'product-dye'])
    expect(draft.preview).toContain('1.000.000')
  })

  it('rejects duplicate products in a purchase-order draft instead of silently merging them', async () => {
    expect(await parseEnaBusinessDraft('Đặt đơn mua hàng từ nhà cung cấp Nhà phân phối ABC mã đơn PO-2026-03; sản phẩm Dầu gội số lượng 10 giá nhập 50.000 đồng; sản phẩm Dầu gội số lượng 2 giá nhập 50.000 đồng', actor, now)).toBeNull()
  })

  it('does not draft a purchase order without supplier, product, quantity, cost and order number', async () => {
    expect(await parseEnaBusinessDraft('Đặt đơn mua hàng sản phẩm dầu gội số lượng 10', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Đặt đơn mua hàng từ nhà cung cấp ABC sản phẩm dầu gội số lượng 10 mã đơn PO-01', actor, now)).toBeNull()
  })

  it('previews cancellation of an exact partially received purchase order and preserves received stock', async () => {
    const draft = await parseEnaBusinessDraft('Hủy đơn mua hàng PO-RECV-01', actor, now)
    expect(draft?.kind).toBe('cancel-purchase-order')
    if (draft?.kind !== 'cancel-purchase-order') throw new Error('Expected cancellation draft')
    expect(draft.orderNumber).toBe('PO-RECV-01')
    expect(draft.receivedQuantity).toBe(2)
    expect(draft.preview).toContain('giữ nguyên 2 đơn vị hàng đã nhận')
  })

  it('creates a multi-product receiving draft and requires lot codes for lot-tracked products', async () => {
    const draft = await parseEnaBusinessDraft('Nhận hàng theo đơn PO-RECV-01; sản phẩm Dầu gội số lượng 3; sản phẩm Thuốc nhuộm số lượng 2; sản phẩm Thuốc uốn số lượng 1 mã lô LOT-UV-01', actor, now)
    expect(draft?.kind).toBe('receive-order')
    if (draft?.kind !== 'receive-order') throw new Error('Expected receive-order draft')
    expect(draft.input.lines).toHaveLength(3)
    expect(draft.input.lines[2].lotCode).toBe('LOT-UV-01')
  })

  it('does not receive a lot-tracked product without a lot code', async () => {
    expect(await parseEnaBusinessDraft('Nhận hàng theo đơn PO-RECV-01; sản phẩm Thuốc uốn số lượng 1', actor, now)).toBeNull()
  })

  it('does not draft receiving without a purchase order and exact quantity', async () => {
    expect(await parseEnaBusinessDraft('Nhập hàng theo đơn PO-01 sản phẩm dầu gội', actor, now)).toBeNull()
  })

  it('does not invent tax inclusion treatment or a tax rate', async () => {
    expect(await parseEnaBusinessDraft('Thiết lập chính sách thuế VAT thuế suất 8%', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Thiết lập chính sách thuế VAT đã gồm thuế', actor, now)).toBeNull()
  })

  it('retires an exact active tax policy without changing historical invoice snapshots', async () => {
    const draft = await parseEnaBusinessDraft('Ngừng chính sách thuế VAT', actor, now)
    expect(draft?.kind).toBe('tax-policy')
    if (draft?.kind !== 'tax-policy') throw new Error('Expected tax-policy retirement draft')
    expect(draft.key).toBe('tax-vat')
    expect(draft.input.active).toBe(false)
  })

  it('updates a salon-wide commission policy explicitly', async () => {
    const draft = await parseEnaBusinessDraft('Thiết lập chính sách hoa hồng toàn salon hoa hồng 8%', actor, now)
    expect(draft?.kind).toBe('commission-policy')
    if (draft?.kind !== 'commission-policy') throw new Error('Expected salon-wide commission draft')
    expect(draft.key).toBe('commission-global')
    expect(draft.input.employeeId).toBeNull()
    expect(draft.input.serviceId).toBeNull()
    expect(draft.input.value).toBe(8)
  })

  it('retires the exact salon-wide commission policy', async () => {
    const draft = await parseEnaBusinessDraft('Ngừng chính sách hoa hồng toàn salon', actor, now)
    expect(draft?.kind).toBe('commission-policy')
    if (draft?.kind !== 'commission-policy') throw new Error('Expected salon-wide commission retirement draft')
    expect(draft.key).toBe('commission-global')
    expect(draft.input.active).toBe(false)
  })

  it('retires an exact employee commission policy', async () => {
    const draft = await parseEnaBusinessDraft('Ngừng chính sách hoa hồng cho nhân viên Trần Minh', actor, now)
    expect(draft?.kind).toBe('commission-policy')
    if (draft?.kind !== 'commission-policy') throw new Error('Expected commission retirement draft')
    expect(draft.key).toBe('commission-minh')
    expect(draft.input.active).toBe(false)
  })

  it('updates an existing commission policy for an exact employee', async () => {
    const draft = await parseEnaBusinessDraft('Cập nhật chính sách hoa hồng cho nhân viên Trần Minh hoa hồng 12%', actor, now)
    expect(draft?.kind).toBe('commission-policy')
    if (draft?.kind !== 'commission-policy') throw new Error('Expected commission update draft')
    expect(draft.key).toBe('commission-minh')
    expect(draft.input.value).toBe(12)
  })

  it('does not create commission without an exact employee/service and explicit rate', async () => {
    expect(await parseEnaBusinessDraft('Thiết lập chính sách hoa hồng 10%', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Thiết lập chính sách hoa hồng cho nhân viên An', actor, now)).toBeNull()
  })

  it('drafts an exact physical stock count with a read-back preview', async () => {
    const draft = await parseEnaBusinessDraft('Kiểm kê kho Dầu gội còn 7 chai, lý do kiểm đếm cuối ngày', actor, now)
    expect(draft?.kind).toBe('inventory-count')
    if (draft?.kind !== 'inventory-count') throw new Error('Expected inventory-count draft')
    expect(draft.productId).toBe('product-shampoo')
    expect(draft.countedQuantity).toBe(7)
    expect(draft.preview).toContain('10 chai → số đếm thực tế 7 chai')
  })

  it('does not draft an inventory count when the product is ambiguous or quantity is missing', async () => {
    expect(await parseEnaBusinessDraft('Kiểm kê kho Dầu gội', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Kiểm kê kho sản phẩm lạ còn 7 chai', actor, now)).toBeNull()
  })

  it('drafts a commission payout only for one named employee and an explicit date range', async () => {
    const draft = await parseEnaBusinessDraft('Chốt hoa hồng cho nhân viên Trần Minh từ ngày 01/12/2026 đến ngày 15/12/2026 bằng tiền mặt', actor, now)
    expect(draft?.kind).toBe('commission-payout')
    if (draft?.kind !== 'commission-payout') throw new Error('Expected commission-payout draft')
    expect(draft.input.employeeId).toBe('employee-minh')
    expect(draft.input.periodStart).toBe('2026-11-30T17:00:00.000Z')
    expect(draft.input.periodEnd).toBe('2026-12-15T16:59:59.999Z')
    expect(draft.input.method).toBe('cash')
  })

  it('does not draft commission payout when the employee or date range is ambiguous', async () => {
    expect(await parseEnaBusinessDraft('Chốt hoa hồng cho nhân viên Trần Minh từ ngày 01/12/2026 đến ngày 15/12/2026', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Chốt hoa hồng cho nhân viên Trần Minh', actor, now)).toBeNull()
    expect(await parseEnaBusinessDraft('Chốt hoa hồng cho nhân viên không có từ ngày 01/12/2026 đến ngày 15/12/2026', actor, now)).toBeNull()
  })

  it('does not interpret ordinary discussion as a write action', async () => {
    expect(await parseEnaBusinessDraft('Hôm nay doanh thu và chi phí thế nào?', actor, now)).toBeNull()
  })
})
