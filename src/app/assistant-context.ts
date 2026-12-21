import { salonDb } from '../db/database'

/**
 * Build a privacy-minimized, read-only snapshot for the salon assistant.
 * Never send customer/staff names, phone numbers, emails, notes, formulas, full invoice lines or payment references.
 * Product names and aggregated stock/material usage are included only after Owner consent.
 */
export async function buildOwnerAssistantContext(salonId: string, now = new Date()): Promise<string> {
  if (!salonId.trim()) throw new Error('Không xác định được salon hiện tại.')

  const [
    customers, employees, services, appointments, products, lots,
    invoices, payments, refunds, expenses, stockMovements,
  ] = await Promise.all([
    salonDb.customers.where('salonId').equals(salonId).toArray(),
    salonDb.employees.where('salonId').equals(salonId).toArray(),
    salonDb.services.where('salonId').equals(salonId).toArray(),
    salonDb.appointments.where('salonId').equals(salonId).toArray(),
    salonDb.products.where('salonId').equals(salonId).toArray(),
    salonDb.inventoryLots.where('salonId').equals(salonId).toArray(),
    salonDb.invoices.where('salonId').equals(salonId).toArray(),
    salonDb.payments.where('salonId').equals(salonId).toArray(),
    salonDb.refunds.where('salonId').equals(salonId).toArray(),
    salonDb.expenses.where('salonId').equals(salonId).toArray(),
    salonDb.stockMovements.where('salonId').equals(salonId).toArray(),
  ])

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const weekEnd = new Date(today)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const inRange = (value: string, start: Date, end: Date) => {
    const time = Date.parse(value)
    return Number.isFinite(time) && time >= start.getTime() && time < end.getTime()
  }

  const todayAppointments = appointments.filter(item => inRange(item.startAt, today, tomorrow))
  const nextSevenDays = appointments.filter(item => inRange(item.startAt, today, weekEnd))
  const activeEmployees = employees.filter(item => item.status === 'active')
  const activeProducts = products.filter(item => item.active)
  const availableLots = lots.filter(item =>
    item.status === 'active' && item.quantityRemaining > 0 &&
    (!item.expiresAt || Date.parse(item.expiresAt) >= now.getTime()),
  )
  const lowStock = activeProducts.map(product => ({
    minimum: product.minimumStock,
    available: availableLots.filter(lot => lot.productId === product.id)
      .reduce((sum, lot) => sum + lot.quantityRemaining, 0),
  })).filter(item => item.available <= item.minimum)

  const monthInvoices = invoices.filter(item => item.status !== 'void' && inRange(item.issuedAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)))
  const monthPayments = payments.filter(item => inRange(item.paidAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)) && item.status !== 'void')
  const monthRefunds = refunds.filter(item => inRange(item.refundedAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)))
  const monthExpenses = expenses.filter(item => inRange(item.paidAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)))
  const productStock = activeProducts.map(product => ({
    name: product.name,
    category: product.category,
    unit: product.unit,
    minimum: product.minimumStock,
    available: lots.filter(lot => lot.productId === product.id && lot.status === 'active' && lot.quantityRemaining > 0 && (!lot.expiresAt || Date.parse(lot.expiresAt) >= now.getTime()))
      .reduce((sum, lot) => sum + lot.quantityRemaining, 0),
  }))
  const materialUsage = new Map<string, { name: string; quantity: number; unit: string; services: Set<string> }>()
  for (const invoice of invoices.filter(item => item.status !== 'void' && inRange(item.issuedAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)))) {
    for (const line of invoice.lines) {
      if (line.lineType !== 'service') continue
      for (const consumption of line.consumptions ?? []) {
        const key = consumption.productId
        const product = products.find(item => item.id === key)
        const name = consumption.productNameSnapshot || product?.name || 'Vật tư không còn trong danh mục'
        const unit = product?.unit ?? ''
        const previous = materialUsage.get(key) ?? { name, quantity: 0, unit, services: new Set<string>() }
        previous.quantity += consumption.quantity
        const serviceName = services.find(service => service.id === line.referenceId)?.name ?? 'Dịch vụ không còn trong danh mục'
        previous.services.add(serviceName)
        materialUsage.set(key, previous)
      }
    }
  }

  for (const movement of stockMovements.filter(item => item.movementType === 'service_consumption' && !item.sourceId && inRange(item.occurredAt, monthStart, new Date(now.getFullYear(), now.getMonth() + 1, 1)))) {
    const product = products.find(item => item.id === movement.productId)
    const key = movement.productId
    const name = product?.name ?? 'Vật tư không còn trong danh mục'
    const previous = materialUsage.get(key) ?? { name, quantity: 0, unit: product?.unit ?? '', services: new Set<string>() }
    previous.quantity += movement.quantity
    const service = movement.notes.replace(/^ENA ghi nhận vật tư tiêu hao cho dịch vụ /, '').replace(/ \(xuất kho độc lập.*$/, '') || 'Xuất kho vật tư riêng'
    previous.services.add(service)
    materialUsage.set(key, previous)
  }

  const sum = <T,>(items: T[], getValue: (item: T) => number) =>
    items.reduce((total, item) => total + getValue(item), 0)
  const currency = (value: number) => Math.round(value).toLocaleString('vi-VN') + ' VND'
  const statusCounts = todayAppointments.reduce<Record<string, number>>((result, item) => {
    result[item.status] = (result[item.status] ?? 0) + 1
    return result
  }, {})

  return [
    'DỮ LIỆU TÓM TẮT SALON – CHỈ ĐỌC, KHÔNG CÓ THÔNG TIN ĐỊNH DANH CÁ NHÂN.',
    'Thời điểm tạo: ' + now.toLocaleString('vi-VN'),
    'Phạm vi: salon hiện tại trên thiết bị này (IndexedDB); không đại diện dữ liệu thiết bị khác.',
    '',
    'Thời gian thực hiện: ' + new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'full', timeStyle: 'medium' }).format(now),
    '',
    'SẢN PHẨM VÀ VẬT TƯ TRONG KHO (tên hàng là dữ liệu vận hành, không gồm thông tin khách hàng):',
    ...(productStock.length ? productStock.slice(0, 60).map(item => '- ' + item.name + ' · ' + item.category + ' · còn ' + item.available + ' ' + item.unit + ' · mức tối thiểu ' + item.minimum) : ['- Chưa có sản phẩm/vật tư được ghi nhận.']),
    '',
    'VẬT TƯ ĐÃ TIÊU HAO CHO DỊCH VỤ TRONG THÁNG HIỆN TẠI:',
    ...(materialUsage.size ? [...materialUsage.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 30).map(item => '- ' + item.name + ': ' + item.quantity + (item.unit ? ' ' + item.unit : '') + ' · dùng cho ' + [...item.services].slice(0, 4).join(', ')) : ['- Chưa có hóa đơn dịch vụ ghi nhận vật tư tiêu hao trong tháng này.']),
    '',
    'TỔNG QUAN:',
    '- Khách hàng: ' + customers.length,
    '- Nhân viên: ' + activeEmployees.length + ' đang hoạt động / ' + employees.length + ' tổng số',
    '- Dịch vụ đang hoạt động: ' + services.filter(item => item.active).length,
    '- Sản phẩm đang hoạt động: ' + activeProducts.length,
    '',
    'LỊCH HẸN:',
    '- Hôm nay: ' + todayAppointments.length,
    '- 7 ngày tới: ' + nextSevenDays.length,
    '- Trạng thái lịch hôm nay: ' + (Object.entries(statusCounts).map(([key, value]) => key + '=' + value).join(', ') || 'không có'),
    '',
    'KHO:',
    '- Lô tồn còn khả dụng: ' + availableLots.length,
    '- Mặt hàng bằng hoặc dưới ngưỡng tồn tối thiểu: ' + lowStock.length,
    '- Tên/mã sản phẩm và thông tin nhà cung cấp không được gửi.',
    '',
    'TÀI CHÍNH THÁNG HIỆN TẠI:',
    '- Hóa đơn phát hành: ' + monthInvoices.length,
    '- Giá trị hóa đơn: ' + currency(sum(monthInvoices, item => item.totalVnd)),
    '- Tiền đã thu: ' + currency(sum(monthPayments, item => item.amountVnd)),
    '- Tiền hoàn: ' + currency(sum(monthRefunds, item => item.amountVnd)),
    '- Chi phí đã ghi nhận: ' + currency(sum(monthExpenses, item => item.amountVnd)),
    '',
    'QUY TẮC: Đây là số liệu tổng hợp cục bộ. Nếu dữ liệu trống hoặc thiếu, hãy nêu rõ; không suy đoán. Không yêu cầu hoặc tiết lộ tên, điện thoại, email, công thức tóc, ghi chú riêng, mã thanh toán hay thông tin nhạy cảm.',
  ].join('\n')
}
