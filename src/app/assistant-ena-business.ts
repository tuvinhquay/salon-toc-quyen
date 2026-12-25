import type { ActorContext } from '../db/types'
import type { AppointmentInput, EmployeeInput, ExpenseInput, ShiftInput, InvoiceInput, PaymentInput, RefundInput, CashSessionOpenInput, CashSessionCloseInput } from '../db/schema'
import { addPayment, closeCashSession, createExpense, createInvoice, listCashSessions, listCustomers, listEmployees, listAppointments, listInvoices, listPayments, listRefunds, listServices, listShifts, openCashSession, refundPayment, saveAppointment, saveEmployee, saveShift } from '../db/repositories'

export type EnaBusinessDraft =
  | { kind: 'employee'; input: EmployeeInput; preview: string }
  | { kind: 'appointment'; input: AppointmentInput; preview: string }
  | { kind: 'shift'; input: ShiftInput; preview: string }
  | { kind: 'invoice'; input: InvoiceInput; preview: string }
  | { kind: 'payment'; input: PaymentInput; preview: string }
  | { kind: 'refund'; input: RefundInput; preview: string }
  | { kind: 'cash-open'; input: CashSessionOpenInput; preview: string }
  | { kind: 'cash-close'; input: CashSessionCloseInput; preview: string }
  | { kind: 'expense'; input: ExpenseInput; preview: string }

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
  if (/(them|tao|tuyen|cap nhat) nhan vien/.test(q)) {
    const nameMatch = prompt.match(/(?:thêm|tạo|tuyển|cập nhật)\s+(?:mới\s+)?nhân viên\s+(.+?)(?=,?\s*(?:vai trò|chức vụ|sđt|số điện thoại|email)(?:\s|[:=]|$)|$)/i)
    const role = /thợ chính|stylist/i.test(prompt) ? 'stylist' : /thợ phụ|phụ tá|assistant/i.test(prompt) ? 'assistant' : /thu ngân|cashier/i.test(prompt) ? 'cashier' : /quản lý|manager/i.test(prompt) ? 'manager' : null
    if (!nameMatch || nameMatch[1].trim().length < 2 || !role) return null
    const phone = prompt.match(/(?:sđt|số điện thoại)\s*[:=]?\s*([+()\d .-]{8,})/i)?.[1]?.trim() ?? ''
    if (phone && phone.replace(/\D/g, '').length < 9) return null
    const email = prompt.match(/email\s*[:=]?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)?.[1] ?? ''
    const existingEmployees = await listEmployees(actor)
    if (existingEmployees.some(row => normalize(row.fullName) === normalize(nameMatch[1]) || (phone && (row.phone ?? '').replace(/\D/g, '') === phone.replace(/\D/g, '')))) return null
    const input: EmployeeInput = { fullName: nameMatch[1].trim(), phone, email, role, status: 'active', joinedAt: iso(now), notes: '' }
    return { kind: 'employee', input, preview: 'Thêm nhân viên ' + input.fullName + ' · vai trò ' + input.role + (phone ? ' · ' + phone : '') }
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
    const customerMatch = prompt.match(/(?:cho khách|cho khach|khách hàng|khach hang)\s+(.+?)\s+(?:dịch vụ|dich vu)\s+(.+)$/i)
    if (!customerMatch) return null
    const customers = await listCustomers(actor)
    const customerKey = normalize(customerMatch[1])
    const customerMatches = customers.filter(row => !row.archivedAt && normalize(row.fullName) === customerKey)
    const services = await listServices(actor)
    const serviceKey = normalize(customerMatch[2])
    const serviceMatches = services.filter(row => row.active && normalize(row.name) === serviceKey)
    if (customerMatches.length !== 1 || serviceMatches.length !== 1) return null
    const customer = customerMatches[0], service = serviceMatches[0]
    const invoiceNumber = 'ENA-' + now.getTime().toString(36).toUpperCase()
    const input: InvoiceInput = {
      invoiceNumber, customerId: customer.id, customerNameSnapshot: customer.fullName,
      customerPhoneSnapshot: customer.phone, issuedAt: iso(now), notes: 'Tạo bởi ENA sau khi chủ tiệm xác nhận',
      lines: [{ lineType: 'service', referenceId: service.id, description: service.name, quantity: 1, unitPriceVnd: service.priceVnd, discountVnd: 0, employeeId: null, consumptions: [] }],
    }
    return { kind: 'invoice', input, preview: 'Lập hóa đơn ' + invoiceNumber + ' cho ' + customer.fullName + ' · ' + service.name + ' · ' + vnd(service.priceVnd) + ' (chưa ghi nhận thanh toán)' }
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
  if (draft.kind === 'employee') {
    const saved = await saveEmployee(actor, draft.input)
    const verified = (await (await import('../db/repositories')).listEmployees(actor)).find(row => row.id === saved.id)
    if (!verified || verified.fullName !== draft.input.fullName) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được hồ sơ nhân viên.')
    return 'Đã thêm nhân viên ' + verified.fullName + ' vào danh sách. Vai trò: ' + verified.role + '. Đã đọc lại hồ sơ để xác minh.'
  }
  if (draft.kind === 'appointment') {
    const saved = await saveAppointment(actor, draft.input)
    const verified = (await (await import('../db/repositories')).listAppointments(actor)).find(row => row.id === saved.id)
    if (!verified || verified.startAt !== draft.input.startAt) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được lịch hẹn.')
    return 'Đã tạo lịch hẹn cho ' + verified.customerNameSnapshot + ' lúc ' + new Date(verified.startAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '. Đã đọc lại lịch để xác minh.'
  }
  if (draft.kind === 'shift') {
    const saved = await saveShift(actor, draft.input)
    const verified = (await listShifts(actor)).find(row => row.id === saved.id)
    if (!verified || verified.startAt !== draft.input.startAt || verified.endAt !== draft.input.endAt) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được ca làm.')
    const employee = (await listEmployees(actor)).find(row => row.id === verified.employeeId)
    return 'Đã xếp ca cho ' + (employee?.fullName ?? 'nhân viên') + '. Ca làm đã được đọc lại để xác minh.'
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
  const saved = await createExpense(actor, draft.input)
  const verified = (await (await import('../db/repositories')).listExpenses(actor)).find(row => row.id === saved.id)
  if (!verified || verified.amountVnd !== draft.input.amountVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được khoản chi.')
  return 'Đã ghi khoản chi ' + verified.category + ' · ' + vnd(verified.amountVnd) + '. Đã đọc lại sổ chi để xác minh.'
}
