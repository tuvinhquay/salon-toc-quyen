import type { ActorContext, AppointmentStatus } from '../db/types'
import type { AppointmentInput, EmployeeInput, ExpenseInput, ShiftInput, InvoiceInput, PaymentInput, RefundInput, CashSessionOpenInput, CashSessionCloseInput, SupplierInput, PurchaseOrderInput, ReceivePurchaseOrderInput, TaxPolicyInput, CommissionPolicyInput } from '../db/schema'
import { createCommissionPayout, listCommissionPayouts, type CommissionPayoutInput } from '../db/commission-payouts'
import { adjustInventoryToPhysicalCount } from '../db/inventory-adjustments'
import { addPayment, changeAppointmentStatus, closeCashSession, createExpense, createInvoice, createPurchaseOrder, listCashSessions, listCustomers, listEmployees, listAppointments, listInvoices, listPayments, listRefunds, listServices, listShifts, listProducts, listInventoryLots, listSuppliers, listPurchaseOrders, listTaxPolicies, listCommissionPolicies, openCashSession, receivePurchaseOrder, refundPayment, saveAppointment, saveEmployee, saveShift, saveSupplier, saveTaxPolicy, saveCommissionPolicy, cancelPurchaseOrder, archiveSupplier } from '../db/repositories'

export type EnaBusinessDraft =
  | { kind: 'employee'; input: EmployeeInput; preview: string; key?: string }
  | { kind: 'appointment'; input: AppointmentInput; preview: string }
  | { kind: 'appointment-reschedule'; appointmentId: string; input: AppointmentInput; preview: string }
  | { kind: 'appointment-status'; appointmentId: string; nextStatus: AppointmentStatus; preview: string }
  | { kind: 'shift'; input: ShiftInput; preview: string; key?: string }
  | { kind: 'invoice'; input: InvoiceInput; preview: string }
  | { kind: 'payment'; input: PaymentInput; preview: string }
  | { kind: 'refund'; input: RefundInput; preview: string }
  | { kind: 'cash-open'; input: CashSessionOpenInput; preview: string }
  | { kind: 'cash-close'; input: CashSessionCloseInput; preview: string }
  | { kind: 'expense'; input: ExpenseInput; preview: string }
  | { kind: 'supplier'; input: SupplierInput; preview: string; key?: string }
  | { kind: 'supplier-archive'; supplierId: string; supplierName: string; preview: string }
  | { kind: 'purchase-order'; input: PurchaseOrderInput; preview: string }
  | { kind: 'receive-order'; input: ReceivePurchaseOrderInput; preview: string }
  | { kind: 'cancel-purchase-order'; purchaseOrderId: string; orderNumber: string; receivedQuantity: number; preview: string }
  | { kind: 'tax-policy'; input: TaxPolicyInput; preview: string; key?: string }
  | { kind: 'commission-policy'; input: CommissionPolicyInput; preview: string; key?: string }
  | { kind: 'commission-payout'; input: CommissionPayoutInput; preview: string }
  | { kind: 'inventory-count'; productId: string; productName: string; countedQuantity: number; reason: string; unitCostVnd?: number; preview: string }

const normalize = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim()
const vnd = (value: number) => value.toLocaleString('vi-VN') + ' ₫'
const iso = (date: Date) => date.toISOString()

function parseVietnamDateTime(prompt: string, now: Date, timeText: string): string | null {
  const normalized = normalize(prompt)
  const [hour, minute] = timeText.split(':').map(Number)
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) return null
  const localNow = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  let year = localNow.getUTCFullYear(), month = localNow.getUTCMonth(), day = localNow.getUTCDate()
  const dateMatch = prompt.match(/(?:ngày|ngay)\s*(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?/i)
  if (/ngay mai|hom sau/.test(normalized)) day += 1
  if (/ngay kia/.test(normalized)) day += 2
  if (dateMatch) {
    day = Number(dateMatch[1])
    month = Number(dateMatch[2]) - 1
    if (dateMatch[3]) year = Number(dateMatch[3])
  } else if (!/(hom nay|ngay mai|hom sau|ngay kia)/.test(normalized)) return null
  const utc = new Date(Date.UTC(year, month, day, hour - 7, minute))
  if (!dateMatch && utc.getTime() < now.getTime() - 60_000) return null
  return iso(utc)
}

function parseMoney(prompt: string): number | null {
  const match = prompt.match(/(?:số tiền|so tien|giá trị|gia tri|khoản chi|khoan chi|chi phí|chi phi)\s*[:=]?\s*([\d.,]+)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd)?/i)
    ?? prompt.match(/([\d][\d.,]*)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd)\b/i)
  if (!match) return null
  const raw = Number(match[1].replace(/[.,\s]/g, ''))
  const unit = normalize(match[2] ?? '')
  const multiplier = unit === 'trieu' ? 1_000_000 : ['nghin', 'ngan', 'k'].includes(unit) ? 1000 : 1
  const amount = Math.round(raw * multiplier)
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 10_000_000_000 ? amount : null
}

/** Parse only complete, explicit employee, appointment and expense requests. */
export async function parseEnaBusinessDraft(prompt: string, actor: ActorContext, now = new Date()): Promise<EnaBusinessDraft | null> {
  const q = normalize(prompt)

  if (/(kiem ke|kiem dem|dieu chinh ton kho)/.test(q)) {
    const countMatch = prompt.match(/(?:kiểm kê|kiểm đếm|điều chỉnh tồn kho)\s+(?:kho|sản phẩm|mặt hàng|vật tư)?\s*(.+?)\s+(?:còn|thực tế|đếm được)\s*([\d.,]+)/i)
    if (!countMatch) return null
    const productName = countMatch[1].trim()
    const countedQuantity = Number(countMatch[2].replace(',', '.'))
    if (!Number.isFinite(countedQuantity) || countedQuantity < 0 || countedQuantity > 1_000_000) return null
    const products = await listProducts(actor)
    const matches = products.filter(row => row.active && normalize(row.name) === normalize(productName))
    if (matches.length !== 1) return null
    const reasonMatch = prompt.match(/(?:lý do|ly do)\s+(.+)$/i)
    const reason = reasonMatch?.[1].trim() || 'Chủ salon xác nhận kiểm kê thực tế'
    const costMatch = prompt.match(/(?:giá vốn|gia von)\s*[:=]?\s*([\d.,]+)/i)
    const unitCostVnd = costMatch ? Number(costMatch[1].replace(/[.,]/g, '')) : undefined
    const product = matches[0]
    const lots = await listInventoryLots(actor, product.id)
    const current = lots.reduce((sum, lot) => sum + lot.quantityRemaining, 0)
    return { kind: 'inventory-count', productId: product.id, productName: product.name, countedQuantity, reason, unitCostVnd,
      preview: 'Kiểm kê ' + product.name + ': tồn hệ thống ' + current + ' ' + product.unit + ' → số đếm thực tế ' + countedQuantity + ' ' + product.unit + '. Lý do: ' + reason }
  }

  if (/(chot|chi|thanh toan) hoa hong/.test(q) && /nhan vien/.test(q)) {
    const employeeMatch = prompt.match(/nhân viên\s+(.+?)(?=\s+(?:từ|tu)\s*(?:ngày|ngay)?\s*\d)/i)
    const dates = [...prompt.matchAll(/(?:từ|tu|đến|den)\s*(?:ngày|ngay)?\s*(\d{1,2}[/.]\d{1,2}[/.]\d{4})/gi)]
    if (!employeeMatch || dates.length !== 2) return null
    const parseBound = (raw: string, end: boolean) => {
      const [day, month, year] = raw.split(/[/.]/).map(Number)
      const calendarDate = new Date(Date.UTC(year, month - 1, day))
      if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) return null
      return new Date(Date.UTC(year, month - 1, day, end ? 16 : -7, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0))
    }
    const start = parseBound(dates[0][1], false), end = parseBound(dates[1][1], true)
    if (!start || !end || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) return null
    const employees = await listEmployees(actor)
    const matches = employees.filter(row => row.status === 'active' && normalize(row.fullName) === normalize(employeeMatch[1]))
    if (matches.length !== 1) return null
    const method = /chuyển khoản|chuyen khoan|bank/i.test(prompt) ? 'bank_transfer'
      : /thẻ|the|card/i.test(prompt) ? 'card'
      : /khác|khac/i.test(prompt) ? 'other'
      : /tiền mặt|tien mat|cash/i.test(prompt) ? 'cash' : null
    if (!method) return null
    const referenceMatch = prompt.match(/(?:mã tham chiếu|ma tham chieu|ghi chú|ghi chu)\s*[:=]?\s*(.+)$/i)
    const input: CommissionPayoutInput = { employeeId: matches[0].id, periodStart: iso(start), periodEnd: iso(end), method,
      paidAt: iso(now), reference: referenceMatch?.[1].trim() ?? '' }
    return { kind: 'commission-payout', input, preview: 'Ghi sổ chi trả hoa hồng cho ' + matches[0].fullName + ' từ ' + dates[0][1] + ' đến ' + dates[1][1] + '. Chỉ hóa đơn đã thu đủ mới được tính.' }
  }
  if (/(them|tao|tuyen|cap nhat|sua|ngung) nhan vien/.test(q)) {
    const nameMatch = prompt.match(/(?:thêm|tạo|tuyển|cập nhật|sửa|ngừng)\s+(?:mới\s+)?nhân viên\s+(.+?)(?=,?\s*(?:vai trò|chức vụ|sđt|số điện thoại|email)(?:\s|[:,=]|$)|$)/i)
    if (!nameMatch || nameMatch[1].trim().length < 2) return null
    const existingEmployees = await listEmployees(actor)
    const existingMatches = existingEmployees.filter(row => normalize(row.fullName) === normalize(nameMatch[1]))
    const updating = /(cap nhat|sua|ngung)/.test(q)
    if ((updating && existingMatches.length !== 1) || (!updating && existingMatches.length > 0)) return null
    const old = existingMatches[0]
    const role = /thợ chính|stylist/i.test(prompt) ? 'stylist' : /thợ phụ|phụ tá|assistant/i.test(prompt) ? 'assistant' : /thu ngân|cashier/i.test(prompt) ? 'cashier' : /quản lý|manager/i.test(prompt) ? 'manager' : null
    const nextRole = role ?? old?.role ?? null
    if (!nextRole) return null
    const phoneMatch = prompt.match(/(?:sđt|số điện thoại)\s*[:=]?\s*([+()\d .-]{8,})/i)
    const phone = phoneMatch?.[1].trim() ?? old?.phone ?? ''
    if (phoneMatch && phone.replace(/\D/g, '').length < 9) return null
    const emailMatch = prompt.match(/email\s*[:=]?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)
    const email = emailMatch?.[1] ?? old?.email ?? ''
    if (phone) {
      const digits = phone.replace(/\D/g, '')
      if (existingEmployees.some(row => row.id !== old?.id && digits.length >= 9 && (row.phone ?? '').replace(/\D/g, '') === digits)) return null
    }
    const status = /ngung|nghi viec|tam nghi/.test(q) ? 'inactive' : /kich hoat|hoat dong lai/.test(q) ? 'active' : old?.status ?? 'active'
    const input: EmployeeInput = { fullName: old?.fullName ?? nameMatch[1].trim(), phone, email, role: nextRole, status, joinedAt: old?.joinedAt ?? iso(now), notes: old?.notes ?? '' }
    return { kind: 'employee', input, key: old?.id, preview: (old ? 'Cập nhật' : 'Thêm') + ' nhân viên ' + input.fullName + ' · vai trò ' + input.role + (status === 'inactive' ? ' · ngừng hoạt động' : '') + (phone ? ' · ' + phone : '') }
  }

  if (/(doi|cap nhat|chuyen) ca lam/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho|của|cua) nhân viên\s+(.+?)(?=\s+(?:ngày|ngay))/i)
    const rangeMatches = [...prompt.matchAll(/(?:từ|tu)\s*(\d{1,2}:\d{2})\s*(?:đến|den)\s*(\d{1,2}:\d{2})/gi)]
    if (!employeeMatch || rangeMatches.length !== 2) return null
    const employees = await listEmployees(actor)
    const employeeMatches = employees.filter(row => normalize(row.fullName) === normalize(employeeMatch[1]))
    if (employeeMatches.length !== 1) return null
    const oldStart = parseVietnamDateTime(prompt, now, rangeMatches[0][1])
    const oldEnd = parseVietnamDateTime(prompt, now, rangeMatches[0][2])
    const newStart = parseVietnamDateTime(prompt, now, rangeMatches[1][1])
    const newEnd = parseVietnamDateTime(prompt, now, rangeMatches[1][2])
    if (!oldStart || !oldEnd || !newStart || !newEnd || Date.parse(oldEnd) <= Date.parse(oldStart) || Date.parse(newEnd) <= Date.parse(newStart)) return null
    const shifts = await listShifts(actor)
    const matches = shifts.filter(row => row.employeeId === employeeMatches[0].id && row.startAt === oldStart && row.endAt === oldEnd && row.status === 'scheduled')
    if (matches.length !== 1) return null
    const shift = matches[0]
    const input: ShiftInput = { employeeId: shift.employeeId, startAt: newStart, endAt: newEnd, status: 'scheduled', notes: shift.notes }
    return { kind: 'shift', key: shift.id, input, preview: 'Đổi ca làm của ' + employeeMatches[0].fullName + ' từ ' + new Date(oldStart).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' sang ' + new Date(newStart).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' đến ' + new Date(newEnd).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) }
  }

  if (/(huy|huy bo) ca lam/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho|của|cua) nhân viên\s+(.+?)(?=\s+(?:ngày|ngay))/i)
    const rangeMatch = prompt.match(/(?:từ|tu)\s*(\d{1,2}:\d{2})\s*(?:đến|den)\s*(\d{1,2}:\d{2})/i)
    if (!employeeMatch || !rangeMatch) return null
    const startAt = parseVietnamDateTime(prompt, now, rangeMatch[1])
    const endAt = parseVietnamDateTime(prompt, now, rangeMatch[2])
    if (!startAt || !endAt || Date.parse(endAt) <= Date.parse(startAt)) return null
    const employees = await listEmployees(actor)
    const employeeMatches = employees.filter(row => normalize(row.fullName) === normalize(employeeMatch[1]))
    if (employeeMatches.length !== 1) return null
    const shifts = await listShifts(actor)
    const matches = shifts.filter(row => row.employeeId === employeeMatches[0].id && row.startAt === startAt && row.endAt === endAt && row.status === 'scheduled')
    if (matches.length !== 1) return null
    const shift = matches[0]
    const input: ShiftInput = { employeeId: shift.employeeId, startAt: shift.startAt, endAt: shift.endAt, status: 'cancelled', notes: shift.notes }
    return { kind: 'shift', key: shift.id, input, preview: 'Hủy ca làm của ' + employeeMatches[0].fullName + ' ngày ' + new Date(startAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' · ' + new Date(startAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) + '–' + new Date(endAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) }
  }

  if (/(xep|tao|phan) ca/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho nhân viên|cho nhan vien)\s+(.+?)(?=\s+(?:từ|tu)\s+\d{1,2}:\d{2})/i)
    const rangeMatch = prompt.match(/(?:từ|tu)\s*(\d{1,2}:\d{2})\s*(?:đến|den)\s*(\d{1,2}:\d{2})/i)
    if (!employeeMatch || !rangeMatch) return null
    const employees = await listEmployees(actor)
    const employeeKey = normalize(employeeMatch[1])
    const matches = employees.filter(row => row.status === 'active' && normalize(row.fullName) === employeeKey)
    if (matches.length !== 1) return null
    const startAt = parseVietnamDateTime(prompt, now, rangeMatch[1])
    const endAt = parseVietnamDateTime(prompt, now, rangeMatch[2])
    if (!startAt || !endAt || Date.parse(endAt) <= Date.parse(startAt)) return null
    const input: ShiftInput = { employeeId: matches[0].id, startAt, endAt, status: 'scheduled', notes: '' }
    return { kind: 'shift', input, preview: 'Xếp ca cho ' + matches[0].fullName + ' · ' + new Date(startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' đến ' + new Date(endAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) }
  }

  if (/(lap|tao) hoa don/.test(q)) {
    const customerMatch = prompt.match(/(?:cho khách|cho khach|khách hàng|khach hang)\s+(.+?)(?=\s*(?:;|(?:dịch vụ|dich vu|sản phẩm|san pham)\s+))/i)
    if (!customerMatch || customerMatch.index === undefined) return null
    const customers = await listCustomers(actor)
    const customerMatches = customers.filter(row => !row.archivedAt && normalize(row.fullName) === normalize(customerMatch[1]))
    if (customerMatches.length !== 1) return null
    const tail = prompt.slice(customerMatch.index + customerMatch[0].length).replace(/^[\s;,:-]+/, '')
    const segments = tail.split(';').map(value => value.trim()).filter(Boolean)
    if (!segments.length || segments.length > 200) return null
    const linePattern = /^(dịch vụ|dich vu|sản phẩm|san pham)\s+(.+?)(?:\s+(?:số lượng|so luong)\s*[:=]?\s*(\d+(?:[.,]\d+)?))?(?:\s+(?:nhân viên|nhan vien)\s+(.+?))?(?:\s+(?:chiết khấu|chiet khau|giảm giá|giam gia)\s*[:=]?\s*([\d.,]+)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd))?(?:\s+(?:vật tư|vat tu)\s+(.+?)\s+(?:số lượng|so luong)\s*[:=]?\s*(\d+(?:[.,]\d+)?))?$/i
    const parsedLines = segments.map(segment => segment.match(linePattern))
    if (parsedLines.some(line => !line)) return null
    const services = await listServices(actor)
    const employees = await listEmployees(actor)
    const products = await listProducts(actor)
    const lines: InvoiceInput['lines'] = []
    const references = new Set<string>()
    for (const match of parsedLines) {
      if (!match) return null
      const isService = /^(dịch vụ|dich vu)$/i.test(match[1])
      const quantity = match[3] ? Number(match[3].replace(',', '.')) : isService ? 1 : NaN
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) return null
      const discountMultiplier = /^(triệu|trieu)$/i.test(match[6] ?? '') ? 1_000_000 : /^(nghìn|nghin|ngàn|ngan|k)$/i.test(match[6] ?? '') ? 1000 : 1
      const discountVnd = match[5] ? Math.round(Number(match[5].replace(/[.,]/g, '')) * discountMultiplier) : 0
      if (!Number.isSafeInteger(discountVnd) || discountVnd < 0) return null
      let employeeId: string | null = null
      let consumptions: NonNullable<InvoiceInput['lines'][number]['consumptions']> = []
      if (match[4]) {
        if (!isService) return null
        const employeeMatches = employees.filter(row => row.status === 'active' && normalize(row.fullName) === normalize(match[4]))
        if (employeeMatches.length !== 1) return null
        employeeId = employeeMatches[0].id
      }
      if (match[7] || match[8]) {
        if (!isService || !match[7] || !match[8]) return null
        const materialMatches = products.filter(row => row.active && normalize(row.name) === normalize(match[7]))
        const materialQuantity = Number(match[8].replace(',', '.'))
        if (materialMatches.length !== 1 || !Number.isFinite(materialQuantity) || materialQuantity <= 0 || materialQuantity > 1_000_000) return null
        const materialLots = await listInventoryLots(actor, materialMatches[0].id)
        const materialAvailable = materialLots.filter(lot => lot.status === 'active' && (!lot.expiresAt || Date.parse(lot.expiresAt) > now.getTime())).reduce((sum, lot) => sum + lot.quantityRemaining, 0)
        if (materialAvailable < materialQuantity) return null
        consumptions = [{ productId: materialMatches[0].id, quantity: materialQuantity }]
      }
      if (isService) {
        const matches = services.filter(row => row.active && normalize(row.name) === normalize(match[2]))
        if (matches.length !== 1 || references.has('service:' + matches[0].id)) return null
        const gross = Math.round(quantity * matches[0].priceVnd)
        if (discountVnd > gross) return null
        references.add('service:' + matches[0].id)
        lines.push({ lineType: 'service', referenceId: matches[0].id, description: matches[0].name, quantity, unitPriceVnd: matches[0].priceVnd, discountVnd, employeeId, consumptions })
      } else {
        if (employeeId || consumptions.length) return null
        const matches = products.filter(row => row.active && normalize(row.name) === normalize(match[2]))
        if (matches.length !== 1 || matches[0].salePriceVnd === undefined || references.has('product:' + matches[0].id)) return null
        const gross = Math.round(quantity * matches[0].salePriceVnd)
        if (discountVnd > gross) return null
        const lots = await listInventoryLots(actor, matches[0].id)
        const available = lots.filter(lot => lot.status === 'active' && (!lot.expiresAt || Date.parse(lot.expiresAt) > now.getTime())).reduce((sum, lot) => sum + lot.quantityRemaining, 0)
        if (available < quantity) return null
        references.add('product:' + matches[0].id)
        lines.push({ lineType: 'product', referenceId: matches[0].id, description: matches[0].name, quantity, unitPriceVnd: matches[0].salePriceVnd, discountVnd, employeeId: null, consumptions: [] })
      }
    }
    const issuedAt = iso(now)
    const policies = await listTaxPolicies(actor)
    const policy = policies.filter(row => row.active && Date.parse(row.effectiveFrom) <= now.getTime() && (!row.effectiveTo || Date.parse(row.effectiveTo) > now.getTime())).sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))[0]
    const rate = policy?.ratePercent ?? 0
    const inclusive = policy?.inclusive ?? false
    const subtotal = lines.reduce((sum, line) => sum + Math.round(line.quantity * line.unitPriceVnd), 0)
    const discount = lines.reduce((sum, line) => sum + line.discountVnd, 0)
    const tax = lines.reduce((sum, line) => {
      const net = Math.round(line.quantity * line.unitPriceVnd) - line.discountVnd
      return sum + Math.round(inclusive ? net * rate / (100 + rate) : net * rate / 100)
    }, 0)
    const total = subtotal - discount + (inclusive ? 0 : tax)
    if (!Number.isSafeInteger(total)) return null
    const customer = customerMatches[0]
    const invoiceNumber = 'ENA-' + now.getTime().toString(36).toUpperCase()
    const input: InvoiceInput = { invoiceNumber, customerId: customer.id, customerNameSnapshot: customer.fullName, customerPhoneSnapshot: customer.phone, issuedAt, notes: 'Tạo bởi ENA sau khi chủ tiệm xác nhận', lines }
    const previewLines = lines.map(line => {
      const employee = line.employeeId ? employees.find(row => row.id === line.employeeId)?.fullName : null
      const material = line.consumptions?.map(item => products.find(row => row.id === item.productId)?.name + ' × ' + item.quantity).join(', ')
      return line.description + ' · ' + line.quantity + ' × ' + vnd(line.unitPriceVnd) + (line.discountVnd ? ' · giảm ' + vnd(line.discountVnd) : '') + (employee ? ' · nhân viên ' + employee : '') + (material ? ' · vật tư ' + material : '')
    })
    return { kind: 'invoice', input, preview: 'Lập hóa đơn ' + invoiceNumber + ' cho ' + customer.fullName + '\n' + previewLines.join('\n') + '\nTạm tính: ' + vnd(subtotal) + ' · giảm giá: ' + vnd(discount) + ' · thuế: ' + vnd(tax) + ' · tổng: ' + vnd(total) }
  }

  if (/(ghi nhan|nhan|thu) thanh toan/.test(q) && /hoa don/.test(q)) {
    const invoiceMatch = prompt.match(/hóa đơn\s+([a-z0-9-]+)/i)
    const amountVnd = parseMoney(prompt)
    const method = /tiền mặt|tien mat|cash/i.test(prompt) ? 'cash' : /chuyển khoản|chuyen khoan|bank/i.test(prompt) ? 'bank_transfer' : /thẻ|the|card/i.test(prompt) ? 'card' : null
    if (!invoiceMatch || !amountVnd || !method) return null
    const invoices = await listInvoices(actor)
    const invoice = invoices.find(row => row.invoiceNumber.toLocaleLowerCase('vi') === invoiceMatch[1].toLocaleLowerCase('vi'))
    if (!invoice || !['issued', 'partially_paid'].includes(invoice.status) || amountVnd > invoice.totalVnd - invoice.amountPaidVnd) return null
    const input: PaymentInput = { invoiceId: invoice.id, method, amountVnd, paidAt: iso(now), reference: '' }
    return { kind: 'payment', input, preview: 'Ghi nhận thanh toán hóa đơn ' + invoice.invoiceNumber + ' · ' + vnd(amountVnd) + ' · ' + (method === 'cash' ? 'tiền mặt' : method === 'bank_transfer' ? 'chuyển khoản' : 'thẻ') }
  }

  if (/(mo ca thu ngan|bat dau ca thu ngan)/.test(q)) {
    const openingFloatVnd = parseMoney(prompt)
    if (openingFloatVnd === null) return null
    const input: CashSessionOpenInput = { openingFloatVnd, openedAt: iso(now), notes: 'Mở ca thu ngân theo yêu cầu đã xác nhận qua ENA' }
    return { kind: 'cash-open', input, preview: 'Mở ca thu ngân với tiền đầu ca ' + vnd(openingFloatVnd) }
  }

  if (/(dong ca thu ngan|ket ca thu ngan)/.test(q)) {
    const countedCashVnd = parseMoney(prompt)
    if (countedCashVnd === null) return null
    const sessions = await listCashSessions(actor)
    const open = sessions.filter(row => row.status === 'open')
    if (open.length !== 1) return null
    const input: CashSessionCloseInput = { cashSessionId: open[0].id, countedCashVnd, closedAt: iso(now), notes: 'Đóng ca thu ngân theo yêu cầu đã xác nhận qua ENA' }
    return { kind: 'cash-close', input, preview: 'Đóng ca thu ngân · tiền mặt kiểm đếm ' + vnd(countedCashVnd) }
  }

  if (/(hoan tien|tra lai tien)/.test(q) && /hoa don/.test(q)) {
    const invoiceMatch = prompt.match(/hóa đơn\s+([a-z0-9-]+)/i)
    const amountVnd = parseMoney(prompt)
    const reasonMatch = prompt.match(/(?:lý do|ly do)\s+(.+?)(?=\s+(?:bằng tiền mặt|bang tien mat|chuyển khoản|chuyen khoan|bằng thẻ|bang the)|$)/i)
    const method = /tiền mặt|tien mat|cash/i.test(prompt) ? 'cash' : /chuyển khoản|chuyen khoan|bank/i.test(prompt) ? 'bank_transfer' : /thẻ|the|card/i.test(prompt) ? 'card' : null
    if (!invoiceMatch || !amountVnd || !reasonMatch || !method) return null
    const invoices = await listInvoices(actor)
    const invoice = invoices.find(row => row.invoiceNumber.toLocaleLowerCase('vi') === invoiceMatch[1].toLocaleLowerCase('vi'))
    if (!invoice) return null
    const payments = (await listPayments(actor)).filter(row => row.invoiceId === invoice.id && row.status !== 'void')
    const refunds = await listRefunds(actor)
    const refundable = payments.map(payment => ({ payment, remaining: payment.amountVnd - refunds.filter(refund => refund.paymentId === payment.id).reduce((sum, refund) => sum + refund.amountVnd, 0) })).filter(row => row.remaining > 0)
    if (refundable.length !== 1 || amountVnd > refundable[0].remaining) return null
    const input: RefundInput = { paymentId: refundable[0].payment.id, amountVnd, method, reason: reasonMatch[1].trim(), refundedAt: iso(now) }
    return { kind: 'refund', input, preview: 'Hoàn ' + vnd(amountVnd) + ' cho hóa đơn ' + invoice.invoiceNumber + ' · lý do: ' + input.reason }
  }

  if (/luu tru nha cung cap/.test(q)) {
    const nameMatch = prompt.match(/lưu trữ nhà cung cấp\s+(.+)$/i)
    if (!nameMatch) return null
    const suppliers = await listSuppliers(actor)
    const matches = suppliers.filter(row => normalize(row.name) === normalize(nameMatch[1]))
    if (matches.length !== 1) return null
    const orders = await listPurchaseOrders(actor)
    const openOrders = orders.filter(row => row.supplierId === matches[0].id && ['submitted', 'partially_received'].includes(row.status))
    if (openOrders.length) return null
    return { kind: 'supplier-archive', supplierId: matches[0].id, supplierName: matches[0].name, preview: 'Lưu trữ nhà cung cấp ' + matches[0].name + ' · các đơn mua hàng và lịch sử nhập kho cũ vẫn được giữ nguyên' }
  }

  if (/(cap nhat|sua) nha cung cap/.test(q)) {
    const nameMatch = prompt.match(/(?:cập nhật|sửa) nhà cung cấp\s+(.+?)(?=,?\s*(?:sđt|số điện thoại|email|địa chỉ|ghi chú|xóa số điện thoại|xoa so dien thoai|xóa email|xoa email|xóa địa chỉ|xoa dia chi)(?:\s|[:,=]|$)|$)/i)
    if (!nameMatch) return null
    const suppliers = await listSuppliers(actor)
    const matches = suppliers.filter(row => normalize(row.name) === normalize(nameMatch[1]))
    if (matches.length !== 1) return null
    const old = matches[0]
    const phoneMatch = prompt.match(/(?:sđt|số điện thoại)\s*[:=]?\s*([+()\d .-]{8,})/i)
    const emailMatch = prompt.match(/email\s*[:=]?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)
    const addressMatch = prompt.match(/địa chỉ\s*[:=]?\s*(.+?)(?=\s+(?:ghi chú|ghi chu)|$)/i)
    const clearPhone = /(?:xóa|xoa|bỏ|bo)\s+(?:sđt|số điện thoại)/i.test(prompt)
    const clearEmail = /(?:xóa|xoa|bỏ|bo)\s+email/i.test(prompt)
    const clearAddress = /(?:xóa|xoa|bỏ|bo)\s+địa chỉ/i.test(prompt)
    if (!phoneMatch && !emailMatch && !addressMatch && !clearPhone && !clearEmail && !clearAddress) return null
    const phone = phoneMatch?.[1].trim() ?? (clearPhone ? '' : old.phone ?? '')
    if (phoneMatch && phone.replace(/\D/g, '').length < 9) return null
    const email = emailMatch?.[1] ?? (clearEmail ? '' : old.email ?? '')
    const address = addressMatch?.[1].trim() ?? (clearAddress ? '' : old.address)
    const input: SupplierInput = { name: old.name, phone, email, address, notes: old.notes }
    return { kind: 'supplier', key: old.id, input, preview: 'Cập nhật nhà cung cấp ' + old.name + (phoneMatch ? ' · số điện thoại mới ' + phone : clearPhone ? ' · xóa số điện thoại' : '') + (emailMatch ? ' · email mới ' + email : clearEmail ? ' · xóa email' : '') + (addressMatch ? ' · địa chỉ mới ' + address : clearAddress ? ' · xóa địa chỉ' : '') }
  }

  if (/(them|tao|luu) nha cung cap/.test(q)) {
    const nameMatch = prompt.match(/(?:thêm|tạo|lưu) nhà cung cấp\s+(.+?)(?=,?\s*(?:sđt|số điện thoại|email|địa chỉ|ghi chú)(?:\s|[:=]|$)|$)/i)
    if (!nameMatch || nameMatch[1].trim().length < 2) return null
    const name = nameMatch[1].replace(/[,;:]+$/, '').trim()
    const phone = prompt.match(/(?:sđt|số điện thoại)\s*[:=]?\s*([+()\d .-]{8,})/i)?.[1]?.trim() ?? ''
    if (phone && phone.replace(/\D/g, '').length < 9) return null
    const email = prompt.match(/email\s*[:=]?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)?.[1] ?? ''
    const address = prompt.match(/địa chỉ\s*[:=]?\s*(.+?)(?=\s+(?:ghi chú|ghi chu)|$)/i)?.[1]?.trim() ?? ''
    const suppliers = await listSuppliers(actor)
    const phoneDigits = phone.replace(/\D/g, '')
    if (suppliers.some(row => normalize(row.name) === normalize(name) || (phoneDigits.length >= 9 && (row.phone ?? '').replace(/\D/g, '') === phoneDigits))) return null
    const input: SupplierInput = { name, phone, email, address, notes: '' }
    return { kind: 'supplier', input, preview: 'Thêm nhà cung cấp ' + name + (phone ? ' · ' + phone : '') + (address ? ' · ' + address : '') }
  }

  if (/(dat|tao|lap) don mua hang/.test(q)) {
    const supplierMatch = prompt.match(/(?:từ nhà cung cấp|tu nha cung cap|nhà cung cấp|nha cung cap)\s+(.+?)(?=\s+(?:mã đơn|ma don|số đơn|so don)|$)/i)
    const orderMatch = prompt.match(/(?:mã đơn|ma don|số đơn|so don)\s*[:=]?\s*([a-z0-9-]+)/i)
    if (!supplierMatch || !orderMatch || orderMatch.index === undefined) return null
    const tail = prompt.slice(orderMatch.index + orderMatch[0].length).replace(/^[\s:,-]+/, '')
    const segments = tail.split(';').map(value => value.trim()).filter(Boolean)
    if (!segments.length || segments.length > 200) return null
    const linePattern = /(?:sản phẩm|san pham|mặt hàng|mat hang)\s+(.+?)\s+(?:số lượng|so luong)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s+(?:giá nhập|gia nhap|đơn giá|don gia|giá vốn|gia von)\s*[:=]?\s*([\d.,]+)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd)/i
    const parsedLines = segments.map(segment => segment.match(linePattern))
    if (parsedLines.some(line => !line)) return null
    const suppliers = await listSuppliers(actor)
    const supplierMatches = suppliers.filter(row => normalize(row.name) === normalize(supplierMatch[1]))
    if (supplierMatches.length !== 1) return null
    const products = await listProducts(actor)
    const lines: PurchaseOrderInput['lines'] = []
    const productIds = new Set<string>()
    for (const match of parsedLines) {
      if (!match) return null
      const productMatches = products.filter(row => row.active && normalize(row.name) === normalize(match[1]))
      const quantity = Number(match[2].replace(',', '.'))
      const unitCostVnd = parseMoney('giá nhập ' + match[3] + ' ' + match[4])
      if (productMatches.length !== 1 || !Number.isFinite(quantity) || quantity <= 0 || unitCostVnd === null || productIds.has(productMatches[0].id)) return null
      productIds.add(productMatches[0].id)
      lines.push({ productId: productMatches[0].id, quantity, unitCostVnd })
    }
    const total = lines.reduce((sum, line) => sum + line.quantity * line.unitCostVnd, 0)
    if (!Number.isSafeInteger(Math.round(total))) return null
    const orderNumber = orderMatch[1].trim()
    if ((await listPurchaseOrders(actor)).some(row => row.orderNumber.toLocaleLowerCase('vi') === orderNumber.toLocaleLowerCase('vi'))) return null
    const input: PurchaseOrderInput = { supplierId: supplierMatches[0].id, orderNumber, orderedAt: iso(now), expectedAt: null, notes: 'Tạo bởi ENA sau khi chủ tiệm xác nhận', lines }
    const previewLines = lines.map(line => {
      const product = products.find(row => row.id === line.productId)!
      return product.name + ' · ' + line.quantity + ' ' + product.unit + ' × ' + vnd(line.unitCostVnd)
    })
    return { kind: 'purchase-order', input, preview: 'Tạo đơn mua hàng ' + orderNumber + ' · ' + supplierMatches[0].name + '\n' + previewLines.join('\n') + '\nTổng tiền: ' + vnd(Math.round(total)) }
  }

  if (/(huy|huy bo|ngung) don mua hang/.test(q)) {
    const orderMatch = prompt.match(/(?:đơn mua hàng|don mua hang)\s+([a-z0-9-]+)/i)
    if (!orderMatch) return null
    const orders = await listPurchaseOrders(actor)
    const matches = orders.filter(row => row.orderNumber.toLocaleLowerCase('vi') === orderMatch[1].toLocaleLowerCase('vi'))
    if (matches.length !== 1 || !['submitted', 'partially_received'].includes(matches[0].status)) return null
    const order = matches[0]
    const receivedQuantity = order.lines.reduce((sum, line) => sum + line.receivedQuantity, 0)
    return { kind: 'cancel-purchase-order', purchaseOrderId: order.id, orderNumber: order.orderNumber, receivedQuantity, preview: 'Hủy đơn mua hàng ' + order.orderNumber + (receivedQuantity > 0 ? ' · giữ nguyên ' + receivedQuantity + ' đơn vị hàng đã nhận, chỉ hủy phần còn lại' : ' · đơn chưa nhận hàng') }
  }

  if (/(nhan hang|nhap hang|ghi nhan nhap kho)/.test(q) && /don/.test(q)) {
    const orderMatch = prompt.match(/(?:đơn|don)\s+([a-z0-9-]+)/i)
    if (!orderMatch || orderMatch.index === undefined) return null
    const tail = prompt.slice(orderMatch.index + orderMatch[0].length).replace(/^[\s:,-]+/, '')
    const segments = tail.split(';').map(value => value.trim()).filter(Boolean)
    if (!segments.length || segments.length > 200) return null
    const linePattern = /(?:sản phẩm|san pham|mặt hàng|mat hang)\s+(.+?)\s+(?:số lượng|so luong)\s*[:=]?\s*(\d+(?:[.,]\d+)?)(?:\s+(?:mã lô|ma lo)\s*[:=]?\s*([a-z0-9-]+))?/i
    const parsedLines = segments.map(segment => segment.match(linePattern))
    if (parsedLines.some(line => !line)) return null
    const orders = await listPurchaseOrders(actor)
    const order = orders.find(row => row.orderNumber.toLocaleLowerCase('vi') === orderMatch[1].toLocaleLowerCase('vi'))
    if (!order || !['submitted', 'partially_received'].includes(order.status)) return null
    const products = await listProducts(actor)
    const lines: ReceivePurchaseOrderInput['lines'] = []
    const productIds = new Set<string>()
    for (const match of parsedLines) {
      if (!match) return null
      const line = order.lines.find(row => normalize(row.productNameSnapshot) === normalize(match[1]))
      if (!line || productIds.has(line.productId)) return null
      const quantity = Number(match[2].replace(',', '.'))
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > line.quantity - line.receivedQuantity) return null
      const product = products.find(row => row.id === line.productId && row.active)
      const lotCode = match[3] ?? ''
      if (!product || (product.trackingMode === 'lot' && !lotCode)) return null
      productIds.add(line.productId)
      lines.push({ productId: line.productId, quantity, lotCode, expiresAt: null })
    }
    const previewLines = lines.map(line => {
      const product = products.find(row => row.id === line.productId)!
      return product.name + ' · nhận ' + line.quantity + ' ' + product.unit + (line.lotCode ? ' · mã lô ' + line.lotCode : '')
    })
    return { kind: 'receive-order', input: { purchaseOrderId: order.id, lines }, preview: 'Nhận hàng đơn ' + order.orderNumber + '\n' + previewLines.join('\n') }
  }

  if (/ngung chinh sach thue/.test(q)) {
    const nameMatch = prompt.match(/ngừng chính sách thuế\s+(.+)$/i)
    if (!nameMatch) return null
    const policies = await listTaxPolicies(actor)
    const matches = policies.filter(row => row.active && normalize(row.name) === normalize(nameMatch[1]))
    if (matches.length !== 1) return null
    const policy = matches[0]
    const input: TaxPolicyInput = { name: policy.name, ratePercent: policy.ratePercent, inclusive: policy.inclusive, effectiveFrom: policy.effectiveFrom, effectiveTo: policy.effectiveTo, active: false }
    return { kind: 'tax-policy', key: policy.id, input, preview: 'Ngừng áp dụng chính sách thuế ' + policy.name + ' · các hóa đơn đã lập vẫn giữ nguyên số thuế snapshot' }
  }

  if (/(thiet lap|tao|cap nhat) chinh sach thue/.test(q)) {
    const nameMatch = prompt.match(/(?:chính sách thuế|chinh sach thue)\s+(.+?)(?=\s+(?:thuế suất|thue suat|mức thuế|muc thue|bao gồm|bao gom|chưa gồm|chua gom))/i)
    const rateMatch = prompt.match(/(?:thuế suất|thue suat|mức thuế|muc thue)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*%/i)
    const inclusive = /(?:chưa gồm|chua gom|chưa bao gồm|chua bao gom)/i.test(prompt) ? false : /(?:đã gồm|da gom|bao gồm thuế|bao gom thue)/i.test(prompt) ? true : null
    if (!nameMatch || !rateMatch || inclusive === null) return null
    const ratePercent = Number(rateMatch[1].replace(',', '.'))
    if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) return null
    const name = nameMatch[1].replace(/[,;:]+$/, '').trim()
    const existing = await listTaxPolicies(actor)
    const matches = existing.filter(row => row.active && normalize(row.name) === normalize(name) && !row.effectiveTo)
    if (matches.length > 1) return null
    const input: TaxPolicyInput = { name, ratePercent, inclusive, effectiveFrom: iso(now), effectiveTo: null, active: true }
    return { kind: 'tax-policy', input, key: matches[0]?.id, preview: (matches.length ? 'Cập nhật' : 'Thiết lập') + ' chính sách thuế ' + name + ' · ' + ratePercent + '% · ' + (inclusive ? 'giá đã bao gồm thuế' : 'giá chưa bao gồm thuế') + ' · hiệu lực từ hiện tại' }
  }

  if (/ngung chinh sach hoa hong/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho nhân viên|cho nhan vien)\s+(.+)$/i)
    const serviceMatch = prompt.match(/(?:cho dịch vụ|cho dich vu)\s+(.+)$/i)
    const globalScope = /toàn salon|toan salon|toàn bộ nhân viên|toan bo nhan vien|tất cả nhân viên|tat ca nhan vien/i.test(prompt)
    if ((!employeeMatch && !serviceMatch && !globalScope) || (globalScope && (employeeMatch || serviceMatch))) return null
    const employees = employeeMatch ? await listEmployees(actor) : []
    const services = serviceMatch ? await listServices(actor) : []
    const employeeMatches = employeeMatch ? employees.filter(row => normalize(row.fullName) === normalize(employeeMatch[1])) : []
    const serviceMatches = serviceMatch ? services.filter(row => normalize(row.name) === normalize(serviceMatch[1])) : []
    if ((employeeMatch && employeeMatches.length !== 1) || (serviceMatch && serviceMatches.length !== 1)) return null
    const employee = employeeMatches[0], service = serviceMatches[0]
    const policies = await listCommissionPolicies(actor)
    const matches = policies.filter(row => row.active && row.employeeId === (employee?.id ?? null) && row.serviceId === (service?.id ?? null))
    if (matches.length !== 1) return null
    const policy = matches[0]
    const input: CommissionPolicyInput = { employeeId: policy.employeeId, serviceId: policy.serviceId, mode: policy.mode, value: policy.value, commissionBasis: policy.commissionBasis ?? 'service_net_ex_tax', effectiveFrom: policy.effectiveFrom, effectiveTo: policy.effectiveTo, active: false }
    const target = [employee ? 'nhân viên ' + employee.fullName : '', service ? 'dịch vụ ' + service.name : ''].filter(Boolean).join(' · ') || 'toàn salon'
    return { kind: 'commission-policy', key: policy.id, input, preview: 'Ngừng áp dụng chính sách hoa hồng ' + target }
  }

  if (/(thiet lap|tao|cap nhat) chinh sach hoa hong/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho nhân viên|cho nhan vien)\s+(.+?)(?=\s+(?:cho dịch vụ|cho dich vu|hoa hồng|hoa hong))/i)
    const serviceMatch = prompt.match(/(?:cho dịch vụ|cho dich vu)\s+(.+?)(?=\s+(?:hoa hồng|hoa hong))/i)
    const percentMatch = prompt.match(/(?:hoa hồng|hoa hong)\s*(?:là|la|mức|muc)?\s*(\d+(?:[.,]\d+)?)\s*%/i)
    const globalScope = /toàn salon|toan salon|toàn bộ nhân viên|toan bo nhan vien|tất cả nhân viên|tat ca nhan vien/i.test(prompt)
    const fixedMatch = prompt.match(/(?:hoa hồng|hoa hong)\s*(?:cố định|co dinh)\s*([\d.,]+)\s*(?:đồng|dong|vnd)?/i)
    if ((!employeeMatch && !serviceMatch && !globalScope) || (globalScope && (employeeMatch || serviceMatch))) return null
    const employees = employeeMatch ? await listEmployees(actor) : []
    const services = serviceMatch ? await listServices(actor) : []
    const employeeMatches = employeeMatch ? employees.filter(row => row.status === 'active' && normalize(row.fullName) === normalize(employeeMatch[1])) : []
    const serviceMatches = serviceMatch ? services.filter(row => row.active && normalize(row.name) === normalize(serviceMatch[1])) : []
    if ((employeeMatch && employeeMatches.length !== 1) || (serviceMatch && serviceMatches.length !== 1)) return null
    const mode = percentMatch ? 'percent' : fixedMatch ? 'fixed_vnd' : null
    const commissionBasis = /bao gồm thuế|bao gom thue|gồm thuế|gom thue|cả thuế|ca thue|đã gồm thuế|da gom thue/i.test(prompt) ? 'paid_total_inc_tax' : 'service_net_ex_tax'
    const value = percentMatch ? Number(percentMatch[1].replace(',', '.')) : fixedMatch ? Number(fixedMatch[1].replace(/[.,]/g, '')) : NaN
    if (!mode || !Number.isFinite(value) || value < 0 || (mode === 'percent' && value > 100) || (mode === 'fixed_vnd' && !Number.isInteger(value))) return null
    const employee = employeeMatches[0]
    const service = serviceMatches[0]
    const input: CommissionPolicyInput = { employeeId: employee?.id ?? null, serviceId: service?.id ?? null, mode, value, commissionBasis, effectiveFrom: iso(now), effectiveTo: null, active: true }
    const existing = await listCommissionPolicies(actor)
    const matches = existing.filter(row => row.active && row.employeeId === input.employeeId && row.serviceId === input.serviceId && !row.effectiveTo)
    if (matches.length > 1) return null
    const target = [employee ? 'nhân viên ' + employee.fullName : '', service ? 'dịch vụ ' + service.name : ''].filter(Boolean).join(' · ') || 'toàn salon'
    return { kind: 'commission-policy', input, key: matches[0]?.id, preview: (matches.length ? 'Cập nhật' : 'Thiết lập') + ' hoa hồng ' + target + ' · ' + (mode === 'percent' ? value + '%' : vnd(value)) + ' · hiệu lực từ hiện tại' }
  }

  if (/(ghi|tao|them|nhap) (khoan chi|chi phi)/.test(q)) {
    const amountVnd = parseMoney(prompt)
    const categoryMatch = prompt.match(/(?:khoản chi|khoan chi|chi phí|chi phi)\s+(.+?)(?=\s+(?:số tiền|so tien|giá trị|gia tri|\d[\d.,]*\s*(?:đồng|dong|vnd|k|nghìn|ngàn|triệu)))/i)
    const method = /tiền mặt|tien mat|cash/i.test(prompt) ? 'cash' : /chuyển khoản|chuyen khoan|bank/i.test(prompt) ? 'bank_transfer' : /thẻ|the|card/i.test(prompt) ? 'card' : null
    if (!amountVnd || !categoryMatch || !method) return null
    const category = categoryMatch[1].replace(/[,;]+$/, '').trim()
    if (category.length < 2 || category.length > 120) return null
    const input: ExpenseInput = { category, amountVnd, method, paidAt: iso(now), notes: '' }
    return { kind: 'expense', input, preview: 'Ghi khoản chi ' + category + ' · ' + vnd(amountVnd) + ' · ' + (method === 'cash' ? 'tiền mặt' : method === 'bank_transfer' ? 'chuyển khoản' : 'thẻ') }
  }

  if (/(doi|chuyen|cap nhat) lich hen/.test(q)) {
    const customerMatch = prompt.match(/(?:của khách|cua khach|cho khách|cho khach|khách hàng|khach hang)\s+(.+?)(?=\s+(?:ngày|ngay))/i)
    const oldTimeMatch = prompt.match(/(?:lúc|luc|vào lúc|vao luc)\s*(\d{1,2}:\d{2})/i)
    const targetTimeMatch = prompt.match(/sang\s+(?:ngày\s*\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{4})?\s+)?(?:lúc|luc)\s*(\d{1,2}:\d{2})/i)
    const oldDateMatch = prompt.match(/(?:ngày|ngay)\s*(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{4})?)/i)
    const targetDateMatch = prompt.match(/sang\s+(?:ngày|ngay)\s*(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{4})?)/i)
    if (!customerMatch || !oldTimeMatch || !targetTimeMatch || !oldDateMatch) return null
    const oldStart = parseVietnamDateTime(prompt, now, oldTimeMatch[1])
    const targetDateText = targetDateMatch ? 'ngày ' + targetDateMatch[1] : 'ngày ' + oldDateMatch[1]
    const newStart = parseVietnamDateTime(targetDateText, now, targetTimeMatch[1])
    if (!oldStart || !newStart) return null
    const appointments = await listAppointments(actor)
    const matches = appointments.filter(row => normalize(row.customerNameSnapshot) === normalize(customerMatch[1]) && row.startAt === oldStart && !['cancelled', 'no_show'].includes(row.status))
    if (matches.length !== 1) return null
    const appointment = matches[0]
    const duration = Date.parse(appointment.endAt) - Date.parse(appointment.startAt)
    if (duration <= 0) return null
    const newEnd = iso(new Date(Date.parse(newStart) + duration))
    const customer = (await listCustomers(actor)).find(row => row.id === appointment.customerId)
    if (appointment.customerId && !customer) return null
    const input: AppointmentInput = { customerId: appointment.customerId, customerNameSnapshot: appointment.customerNameSnapshot, customerPhoneSnapshot: appointment.customerPhoneSnapshot, startAt: newStart, endAt: newEnd, serviceIds: appointment.serviceIds, depositAmount: appointment.depositAmount, notes: appointment.notes }
    return { kind: 'appointment-reschedule', appointmentId: appointment.id, input, preview: 'Đổi lịch hẹn của ' + appointment.customerNameSnapshot + ' từ ' + new Date(oldStart).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' sang ' + new Date(newStart).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) }
  }

  if (/lich hen/.test(q)) {
    const nextStatus: AppointmentStatus | null = /huy|huy bo/.test(q) ? 'cancelled'
      : /khong den|vang mat/.test(q) ? 'no_show'
      : /hoan thanh|ket thuc/.test(q) ? 'completed'
      : /bat dau|vao lam|dang lam/.test(q) ? 'in_service'
      : /da den|check in|xac nhan/.test(q) ? (/da den|check in/.test(q) ? 'checked_in' : 'confirmed')
      : null
    if (nextStatus) {
      const customerMatch = prompt.match(/(?:cho khách|cho khach|của khách|cua khach|khách hàng|khach hang)\s+(.+?)(?=\s+(?:ngày|ngay))/i)
      const timeMatch = prompt.match(/(?:lúc|luc|vào lúc|vao luc)\s*(\d{1,2}:\d{2})/i)
      if (!customerMatch || !timeMatch) return null
      const startAt = parseVietnamDateTime(prompt, now, timeMatch[1])
      if (!startAt) return null
      const appointments = await listAppointments(actor)
      const matches = appointments.filter(row => normalize(row.customerNameSnapshot) === normalize(customerMatch[1]) && row.startAt === startAt)
      if (matches.length !== 1) return null
      const appointment = matches[0]
      const labels: Record<AppointmentStatus, string> = { scheduled: 'đã đặt', confirmed: 'đã xác nhận', checked_in: 'đã đến', in_service: 'đang thực hiện', completed: 'hoàn thành', cancelled: 'đã hủy', no_show: 'không đến' }
      return { kind: 'appointment-status', appointmentId: appointment.id, nextStatus, preview: 'Chuyển lịch hẹn của ' + appointment.customerNameSnapshot + ' lúc ' + new Date(appointment.startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' từ trạng thái ' + labels[appointment.status] + ' sang ' + labels[nextStatus] }
    }
  }

  if (/(tao|dat|them) lich hen/.test(q)) {
    const customerMatch = prompt.match(/(?:cho khách|cho khach|khách hàng|khach hang)\s+(.+?)(?=\s+(?:lúc|luc|vào lúc|vao luc|ngày|ngay))/i)
    const timeMatch = prompt.match(/(?:lúc|luc|vào lúc|vao luc)\s*(\d{1,2}:\d{2})/i)
    const serviceMatch = prompt.match(/(?:dịch vụ|dich vu)\s+(.+?)(?=\s+(?:ghi chú|ghi chu)|$)/i)
    if (!customerMatch || !timeMatch || !serviceMatch) return null
    const startAt = parseVietnamDateTime(prompt, now, timeMatch[1])
    if (!startAt) return null
    const customers = await listCustomers(actor)
    const customerKey = normalize(customerMatch[1])
    const customerMatches = customers.filter(row => !row.archivedAt && normalize(row.fullName) === customerKey)
    if (customerMatches.length !== 1) return null
    const services = await listServices(actor)
    const serviceKey = normalize(serviceMatch[1])
    const serviceMatches = services.filter(row => row.active && normalize(row.name) === serviceKey)
    if (serviceMatches.length !== 1) return null
    const service = serviceMatches[0]
    const endAt = iso(new Date(Date.parse(startAt) + service.durationMinutes * 60_000))
    const customer = customerMatches[0]
    const overlaps = (await listAppointments(actor)).some(row => row.customerId === customer.id && row.status !== 'cancelled' && row.status !== 'no_show' && Date.parse(startAt) < Date.parse(row.endAt) && Date.parse(endAt) > Date.parse(row.startAt))
    if (overlaps) return null
    const input: AppointmentInput = { customerId: customer.id, customerNameSnapshot: customer.fullName, customerPhoneSnapshot: customer.phone, startAt, endAt, serviceIds: [service.id], depositAmount: 0, notes: '' }
    return { kind: 'appointment', input, preview: 'Tạo lịch hẹn cho ' + customer.fullName + ' · ' + service.name + ' · ' + new Date(startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) }
  }
  return null
}

export async function executeEnaBusinessDraft(actor: ActorContext, draft: EnaBusinessDraft) {
  if (draft.kind === 'inventory-count') {
    const saved = await adjustInventoryToPhysicalCount(actor, { productId: draft.productId, countedQuantity: draft.countedQuantity, reason: draft.reason, unitCostVnd: draft.unitCostVnd })
    const verifiedLots = await listInventoryLots(actor, draft.productId)
    const verifiedQuantity = verifiedLots.reduce((sum, lot) => sum + lot.quantityRemaining, 0)
    if (verifiedQuantity !== draft.countedQuantity || saved.countedQuantity !== verifiedQuantity) throw new Error('Đã gửi kiểm kê nhưng số tồn đọc lại chưa khớp.')
    return 'Đã ghi nhận kiểm kê ' + draft.productName + '. Tồn kho mới: ' + verifiedQuantity + '. Nhật ký điều chỉnh đã được giữ lại và đọc lại để xác minh.'
  }
  if (draft.kind === 'commission-payout') {
    const saved = await createCommissionPayout(actor, draft.input)
    const verified = (await listCommissionPayouts(actor)).find(row => row.id === saved.id)
    if (!verified || verified.amountVnd !== saved.amountVnd || verified.calculationSnapshot.length !== saved.calculationSnapshot.length) throw new Error('Đã gửi chi trả nhưng chưa xác minh lại được sổ hoa hồng.')
    return 'Đã ghi sổ chi trả hoa hồng ' + vnd(verified.amountVnd) + '. Mã ghi nhận: ' + verified.id + '. Đã đọc lại sổ để xác minh.'
  }
  if (draft.kind === 'employee') {
    const saved = await saveEmployee(actor, draft.input, draft.key)
    const verified = (await (await import('../db/repositories')).listEmployees(actor)).find(row => row.id === saved.id)
    if (!verified || verified.fullName !== draft.input.fullName) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được hồ sơ nhân viên.')
    return (draft.key ? 'Đã cập nhật nhân viên ' : 'Đã thêm nhân viên ') + verified.fullName + ' vào danh sách. Vai trò: ' + verified.role + '. Trạng thái: ' + verified.status + '. Đã đọc lại hồ sơ để xác minh.'
  }
  if (draft.kind === 'appointment-reschedule') {
    const saved = await saveAppointment(actor, draft.input, draft.appointmentId)
    const verified = (await listAppointments(actor)).find(row => row.id === saved.id)
    if (!verified || verified.startAt !== draft.input.startAt || verified.endAt !== draft.input.endAt) throw new Error('Đã gửi đổi lịch nhưng chưa xác minh lại được thời gian mới.')
    return 'Đã đổi lịch hẹn của ' + verified.customerNameSnapshot + ' sang ' + new Date(verified.startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '. Đã đọc lại lịch để xác minh.'
  }
  if (draft.kind === 'appointment-status') {
    const saved = await changeAppointmentStatus(actor, draft.appointmentId, draft.nextStatus)
    const verified = (await listAppointments(actor)).find(row => row.id === saved.id)
    if (!verified || verified.status !== draft.nextStatus) throw new Error('Đã gửi cập nhật lịch hẹn nhưng chưa xác minh lại được trạng thái.')
    return 'Đã cập nhật lịch hẹn của ' + verified.customerNameSnapshot + '. Trạng thái mới: ' + verified.status + '. Đã đọc lại lịch để xác minh.'
  }
  if (draft.kind === 'appointment') {
    const saved = await saveAppointment(actor, draft.input)
    const verified = (await (await import('../db/repositories')).listAppointments(actor)).find(row => row.id === saved.id)
    if (!verified || verified.startAt !== draft.input.startAt) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được lịch hẹn.')
    return 'Đã tạo lịch hẹn cho ' + verified.customerNameSnapshot + ' lúc ' + new Date(verified.startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '. Đã đọc lại lịch để xác minh.'
  }
  if (draft.kind === 'shift') {
    const saved = await saveShift(actor, draft.input, draft.key)
    const verified = (await listShifts(actor)).find(row => row.id === saved.id)
    if (!verified || verified.startAt !== draft.input.startAt || verified.endAt !== draft.input.endAt) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được ca làm.')
    const employee = (await listEmployees(actor)).find(row => row.id === verified.employeeId)
    return (draft.key ? (draft.input.status === 'cancelled' ? 'Đã hủy ca làm của ' : 'Đã cập nhật ca làm của ') : 'Đã xếp ca cho ') + (employee?.fullName ?? 'nhân viên') + '. Trạng thái ca: ' + verified.status + '. Đã đọc lại để xác minh.'
  }
  if (draft.kind === 'invoice') {
    const saved = await createInvoice(actor, draft.input)
    const verified = (await listInvoices(actor)).find(row => row.id === saved.id)
    if (!verified || verified.totalVnd !== saved.totalVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được hóa đơn.')
    return 'Đã lập hóa đơn ' + verified.invoiceNumber + ' · tổng cộng ' + vnd(verified.totalVnd) + '. Hóa đơn chưa được xem là đã thanh toán.'
  }
  if (draft.kind === 'payment') {
    const saved = await addPayment(actor, draft.input)
    const verified = (await listPayments(actor)).find(row => row.id === saved.id)
    if (!verified || verified.amountVnd !== draft.input.amountVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được thanh toán.')
    return 'Đã ghi nhận thanh toán ' + vnd(verified.amountVnd) + ' cho hóa đơn. Giao dịch đã được đọc lại để xác minh.'
  }
  if (draft.kind === 'refund') {
    const saved = await refundPayment(actor, draft.input)
    const verified = (await listRefunds(actor)).find(row => row.id === saved.id)
    if (!verified || verified.amountVnd !== draft.input.amountVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được khoản hoàn tiền.')
    return 'Đã ghi nhận hoàn tiền ' + vnd(verified.amountVnd) + '. Giao dịch hoàn tiền đã được đọc lại để xác minh.'
  }
  if (draft.kind === 'cash-open') {
    const saved = await openCashSession(actor, draft.input)
    const verified = (await listCashSessions(actor)).find(row => row.id === saved.id)
    if (!verified || verified.status !== 'open') throw new Error('Đã gửi mở ca nhưng chưa xác minh lại được ca thu ngân.')
    return 'Đã mở ca thu ngân với tiền đầu ca ' + vnd(verified.openingFloatVnd) + '. Ca đã được đọc lại để xác minh.'
  }
  if (draft.kind === 'cash-close') {
    const saved = await closeCashSession(actor, draft.input)
    const verified = (await listCashSessions(actor)).find(row => row.id === saved.id)
    if (!verified || verified.status !== 'closed') throw new Error('Đã gửi đóng ca nhưng chưa xác minh lại được ca thu ngân.')
    return 'Đã đóng ca thu ngân. Tiền dự kiến: ' + vnd(verified.expectedCashVnd ?? 0) + ' · tiền kiểm đếm: ' + vnd(verified.countedCashVnd ?? 0) + ' · chênh lệch: ' + vnd(verified.differenceVnd ?? 0) + '.'
  }
  if (draft.kind === 'supplier-archive') {
    const saved = await archiveSupplier(actor, draft.supplierId)
    const stillActive = (await listSuppliers(actor)).some(row => row.id === saved.id)
    if (!saved.archivedAt || stillActive) throw new Error('Đã gửi lưu trữ nhưng chưa xác minh lại được trạng thái nhà cung cấp.')
    return 'Đã lưu trữ nhà cung cấp ' + draft.supplierName + '. Lịch sử đơn mua hàng và nhập kho cũ vẫn được giữ nguyên.'
  }
  if (draft.kind === 'supplier') {
    const saved = await saveSupplier(actor, draft.input, draft.key)
    const verified = (await listSuppliers(actor)).find(row => row.id === saved.id)
    if (!verified || verified.name !== draft.input.name) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được nhà cung cấp.')
    return (draft.key ? 'Đã cập nhật nhà cung cấp ' : 'Đã thêm nhà cung cấp ') + verified.name + '. Hồ sơ đã được đọc lại để xác minh.'
  }
  if (draft.kind === 'purchase-order') {
    const saved = await createPurchaseOrder(actor, draft.input)
    const verified = (await listPurchaseOrders(actor)).find(row => row.id === saved.id)
    if (!verified || verified.totalAmountVnd !== saved.totalAmountVnd || verified.lines.length !== draft.input.lines.length) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được đơn mua hàng.')
    return 'Đã tạo đơn mua hàng ' + verified.orderNumber + ' · ' + vnd(verified.totalAmountVnd) + '. Đơn chưa được xem là hàng đã nhập kho.'
  }
  if (draft.kind === 'cancel-purchase-order') {
    const saved = await cancelPurchaseOrder(actor, draft.purchaseOrderId)
    const verified = (await listPurchaseOrders(actor)).find(row => row.id === saved.id)
    if (!verified || verified.status !== 'cancelled') throw new Error('Đã gửi hủy đơn nhưng chưa xác minh lại được trạng thái.')
    return 'Đã hủy đơn mua hàng ' + verified.orderNumber + '. Số hàng đã nhận trước đó vẫn được giữ nguyên trong kho.'
  }
  if (draft.kind === 'receive-order') {
    const saved = await receivePurchaseOrder(actor, draft.input)
    const verified = (await listPurchaseOrders(actor)).find(row => row.id === saved?.id)
    const received = draft.input.lines.every(receivedLine => {
      const savedLine = saved?.lines.find(line => line.productId === receivedLine.productId)
      const verifiedLine = verified?.lines.find(line => line.productId === receivedLine.productId)
      return Boolean(savedLine && verifiedLine && verifiedLine.receivedQuantity === savedLine.receivedQuantity)
    })
    if (!verified || !saved || !received) throw new Error('Đã gửi nhận hàng nhưng chưa xác minh lại được số lượng tồn.')
    return 'Đã nhận hàng cho đơn ' + verified.orderNumber + '. Tồn kho và lô hàng đã được cập nhật, đơn hiện ở trạng thái ' + verified.status + '.'
  }
  if (draft.kind === 'tax-policy') {
    const saved = await saveTaxPolicy(actor, draft.input, draft.key)
    const verified = (await listTaxPolicies(actor)).find(row => row.id === saved.id)
    if (!verified || verified.ratePercent !== draft.input.ratePercent || verified.inclusive !== draft.input.inclusive) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được chính sách thuế.')
    return 'Đã lưu chính sách thuế ' + verified.name + ' · ' + verified.ratePercent + '%. Chính sách đã được đọc lại để xác minh.'
  }
  if (draft.kind === 'commission-policy') {
    const saved = await saveCommissionPolicy(actor, draft.input, draft.key)
    const verified = (await listCommissionPolicies(actor)).find(row => row.id === saved.id)
    if (!verified || verified.value !== draft.input.value || verified.mode !== draft.input.mode) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được chính sách hoa hồng.')
    return 'Đã lưu chính sách hoa hồng ' + (verified.mode === 'percent' ? verified.value + '%' : vnd(verified.value)) + '. Chính sách đã được đọc lại để xác minh.'
  }
  const saved = await createExpense(actor, draft.input)
  const verified = (await (await import('../db/repositories')).listExpenses(actor)).find(row => row.id === saved.id)
  if (!verified || verified.amountVnd !== draft.input.amountVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được khoản chi.')
  return 'Đã ghi khoản chi ' + verified.category + ' · ' + vnd(verified.amountVnd) + '. Đã đọc lại sổ chi để xác minh.'
}
