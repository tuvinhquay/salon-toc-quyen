import type { ActorContext } from '../db/types'
import type { AppointmentInput, EmployeeInput, ExpenseInput, ShiftInput, InvoiceInput, PaymentInput } from '../db/schema'
import { addPayment, createExpense, createInvoice, listCustomers, listEmployees, listInvoices, listPayments, listServices, listShifts, saveAppointment, saveEmployee, saveShift } from '../db/repositories'

export type EnaBusinessDraft =
  | { kind: 'employee'; input: EmployeeInput; preview: string }
  | { kind: 'appointment'; input: AppointmentInput; preview: string }
  | { kind: 'shift'; input: ShiftInput; preview: string }
  | { kind: 'invoice'; input: InvoiceInput; preview: string }
  | { kind: 'payment'; input: PaymentInput; preview: string }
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
    const input: EmployeeInput = { fullName: nameMatch[1].trim(), phone, email, role, status: 'active', joinedAt: iso(now), notes: '' }
    return { kind: 'employee', input, preview: 'Thêm nhân viên ' + input.fullName + ' · vai trò ' + input.role + (phone ? ' · ' + phone : '') }
  }

  if (/(xep|tao|phan) ca/.test(q)) {
    const employeeMatch = prompt.match(/(?:cho nhân viên|cho nhan vien)\\s+(.+?)(?=\\s+(?:từ|tu)\\s+\\d{1,2}:\\d{2})/i)
    const rangeMatch = prompt.match(/(?:từ|tu)\\s*(\\d{1,2}:\\d{2})\\s*(?:đến|den)\\s*(\\d{1,2}:\\d{2})/i)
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
    const customerMatch = prompt.match(/(?:cho khách|cho khach|khách hàng|khach hang)\\s+(.+?)\\s+(?:dịch vụ|dich vu)\\s+(.+)$/i)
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
    const invoiceMatch = prompt.match(/hóa đơn\\s+([a-z0-9-]+)/i)
    const amountVnd = parseMoney(prompt)
    const method = /tiền mặt|tien mat|cash/i.test(prompt) ? 'cash' : /chuyển khoản|chuyen khoan|bank/i.test(prompt) ? 'bank_transfer' : /thẻ|the|card/i.test(prompt) ? 'card' : null
    if (!invoiceMatch || !amountVnd || !method) return null
    const invoices = await listInvoices(actor)
    const invoice = invoices.find(row => row.invoiceNumber.toLocaleLowerCase('vi') === invoiceMatch[1].toLocaleLowerCase('vi'))
    if (!invoice || !['issued', 'partially_paid'].includes(invoice.status) || amountVnd > invoice.totalVnd - invoice.amountPaidVnd) return null
    const input: PaymentInput = { invoiceId: invoice.id, method, amountVnd, paidAt: iso(now), reference: '' }
    return { kind: 'payment', input, preview: 'Ghi nhận thanh toán hóa đơn ' + invoice.invoiceNumber + ' · ' + vnd(amountVnd) + ' · ' + (method === 'cash' ? 'tiền mặt' : method === 'bank_transfer' ? 'chuyển khoản' : 'thẻ') }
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
  const saved = await createExpense(actor, draft.input)
  const verified = (await (await import('../db/repositories')).listExpenses(actor)).find(row => row.id === saved.id)
  if (!verified || verified.amountVnd !== draft.input.amountVnd) throw new Error('Đã gửi lưu nhưng chưa xác minh lại được khoản chi.')
  return 'Đã ghi khoản chi ' + verified.category + ' · ' + vnd(verified.amountVnd) + '. Đã đọc lại sổ chi để xác minh.'
}
