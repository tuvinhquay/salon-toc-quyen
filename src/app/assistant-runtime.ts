import { salonDb } from '../db/database'

export type AssistantRuntimeIntent = 'storage' | 'date_time' | 'local_data_status' | 'device_access' | null

const normalize = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

export function detectAssistantRuntimeIntent(question: string): AssistantRuntimeIntent {
  const q = normalize(question)
  if (/(du lieu.*(con nguyen|con khong|bi mat|dang luu|luu tren)|kiem tra.*du lieu|du lieu salon.*dien thoai|salon.*du lieu.*dien thoai)/.test(q)) return 'local_data_status'
  if (/(luu tru du lieu|du lieu luu|luu du lieu|luu tru.*salon|firebase.*luu|indexeddb|bo nho.*app|du lieu.*tren may|cach.*luu.*du lieu)/.test(q)) return 'storage'
  if (/(hom nay ngay may|ngay hom nay|hom nay thu may|ngay may|bay gio may gio|may gio roi|gio hien tai|ngay thang hien tai|cap nhat ngay thang|thoi gian hien tai|thoi gian thuc|ngay gio hien tai)/.test(q)) return 'date_time'
  if (/(ai duoc truy cap|ai co quyen|thiet bi.*duoc phep|thiet bi la|may la.*duoc phep|duoc phep truy cap|thanh vien nao|membership|quyen truy cap|bao mat.*ena|bao ve.*ena)/.test(q)) return 'device_access'
  return null
}

async function getTrustedServerTime(): Promise<Date | null> {
  const rawWorkerUrl = String(import.meta.env.VITE_ENA_WORKER_URL || '').trim()
  const workerUrl = rawWorkerUrl.endsWith('/') ? rawWorkerUrl.slice(0, -1) : rawWorkerUrl
  if (!workerUrl) return null
  try {
    const response = await fetch(workerUrl + '/api/time', { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(5_000) })
    if (!response.ok) return null
    const payload = await response.json() as { iso?: unknown; epochMs?: unknown }
    const timestamp = typeof payload.epochMs === 'number' ? payload.epochMs : typeof payload.iso === 'string' ? Date.parse(payload.iso) : NaN
    return Number.isFinite(timestamp) ? new Date(timestamp) : null
  } catch {
    return null
  }
}

function currentVietnamDateTime(now: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

async function getOriginStorageInfo(): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return 'Trình duyệt hiện tại không cung cấp số liệu quota bộ nhớ ứng dụng.'
  }
  try {
    const estimate = await navigator.storage.estimate()
    const usage = typeof estimate.usage === 'number' ? estimate.usage : null
    const quota = typeof estimate.quota === 'number' ? estimate.quota : null
    if (usage === null || quota === null || quota <= 0) return 'Trình duyệt chưa cung cấp đầy đủ số liệu bộ nhớ ứng dụng.'
    const format = (bytes: number) => bytes >= 1024 ** 3
      ? (bytes / 1024 ** 3).toFixed(2) + ' GB'
      : (bytes / 1024 ** 2).toFixed(1) + ' MB'
    const percentage = Math.min(100, Math.round(usage / quota * 100))
    let persistent = ''
    if (navigator.storage.persisted) {
      try { persistent = await navigator.storage.persisted() ? ' Bộ nhớ ứng dụng đã được trình duyệt đánh dấu ưu tiên lưu giữ.' : ' Trình duyệt chưa cấp chế độ ưu tiên lưu giữ cho bộ nhớ ứng dụng.' } catch { /* optional browser capability */ }
    }
    return 'Bộ nhớ của ứng dụng trên trình duyệt này đang dùng khoảng ' + format(usage) + ' / quota ' + format(quota) + ' (' + percentage + '%).' + persistent + ' Đây chỉ là quota của ứng dụng/origin, không phải dung lượng trống toàn bộ điện thoại hoặc máy tính.'
  } catch {
    return 'Em chưa đọc được số liệu quota bộ nhớ ứng dụng trên trình duyệt này.'
  }
}

async function getLocalSalonRecordCounts(salonId: string): Promise<{ summary: string; total: number }> {
  if (!salonId.trim()) throw new Error('Không xác định được salon hiện tại.')
  const labels: Record<string, string> = {
    customers: 'khách hàng',
    appointments: 'lịch hẹn',
    employees: 'nhân viên',
    services: 'dịch vụ',
    products: 'sản phẩm',
    inventoryLots: 'lô tồn kho',
    invoices: 'hóa đơn',
    payments: 'khoản thanh toán',
    refunds: 'khoản hoàn tiền',
    expenses: 'khoản chi',
    workShifts: 'ca làm',
    assistantMemories: 'mục ghi nhớ ENA',
    assistantEpisodes: 'ký ức ENA',
    assistantChatHistory: 'tin nhắn đã lưu',
  }
  const results = await Promise.all(salonDb.tables.map(async table => {
    const hasSalonIndex = table.schema.indexes.some(index => index.name === 'salonId' || index.keyPath === 'salonId')
    if (!hasSalonIndex) return null
    const count = await table.where('salonId').equals(salonId).count()
    return { name: labels[table.name] ?? table.name, count }
  }))
  const available = results.filter((item): item is { name: string; count: number } => item !== null)
  const total = available.reduce((sum, item) => sum + item.count, 0)
  return { summary: available.map(item => item.name + ': ' + item.count).join('; '), total }
}

export async function answerAssistantRuntimeQuestion(salonId: string, question: string, now = new Date()): Promise<string | null> {
  const intent = detectAssistantRuntimeIntent(question)
  if (!intent) return null
  if (intent === 'date_time') {
    const serverNow = await getTrustedServerTime()
    const effectiveNow = serverNow ?? now
    const source = serverNow ? 'đồng hồ máy chủ Cloudflare, không phụ thuộc giờ cài trên điện thoại' : 'đồng hồ của thiết bị vì hiện chưa kết nối được máy chủ thời gian'
    return 'Dạ, thời gian hiện tại theo múi giờ Việt Nam là **' + currentVietnamDateTime(effectiveNow) + '**. Em lấy thời gian từ ' + source + '.'
  }
  if (intent === 'device_access') {
    return 'ENA chỉ được mở trong phiên ứng dụng đã đăng nhập và được AuthGate xác minh membership Owner đang hoạt động, đúng salon. Firebase Rules mặc định từ chối các đường dẫn chưa được cho phép. Tài khoản không có membership hợp lệ sẽ bị chặn. Tuy nhiên, phê duyệt/thu hồi từng thiết bị bằng danh sách thiết bị đáng tin cậy chưa được thực thi đầy đủ ở phía máy chủ; đăng nhập bằng cùng tài khoản Owner trên thiết bị mới hiện chưa đồng nghĩa thiết bị đó đã được duyệt riêng. Em không thể tuyên bố thiết bị lạ đã bị chặn hoàn toàn cho đến khi cơ chế đó được triển khai và kiểm thử.'
  }
  if (intent === 'storage') {
    const storage = await getOriginStorageInfo()
    return 'Dạ, hiện ứng dụng TÓC QUYỀN lưu dữ liệu nghiệp vụ chính trong **IndexedDB của trình duyệt trên từng thiết bị**. Ví dụ, Android có bộ dữ liệu riêng; laptop hoặc iPhone cũng có bộ dữ liệu riêng. Firebase dùng để đăng nhập và xác minh membership/quyền, không phải nơi lưu chính toàn bộ dữ liệu salon.\n\n**Tình trạng hiện tại:** kênh đồng bộ tự động giữa các thiết bị chưa hoàn thiện, nên dữ liệu trên máy này chưa tự động được đảm bảo có trên máy khác.\n\n' + storage + '\n\nEm không thể đọc chính xác dung lượng trống vật lý toàn bộ thiết bị; chỉ có thể báo quota mà trình duyệt cung cấp. Hãy sao lưu trước khi xóa dữ liệu trình duyệt hoặc gỡ app.'
  }
  const [counts, storage] = await Promise.all([getLocalSalonRecordCounts(salonId), getOriginStorageInfo()])
  return 'Dạ, em vừa kiểm tra các bảng dữ liệu có thể đếm theo salon trong IndexedDB của **thiết bị đang mở**. Tổng cộng có **' + counts.total + ' bản ghi**. Chi tiết: ' + (counts.summary || 'không có bảng salon nào được đếm') + '.\n\n' + storage + '\n\nKết quả này xác nhận có các bản ghi cục bộ hiện đọc được, nhưng không phải kiểm tra toàn vẹn từng bản ghi, không xác nhận đã sao lưu và không chứng minh dữ liệu đã đồng bộ sang thiết bị khác. Em không tự xóa dữ liệu để kiểm tra.'
}
