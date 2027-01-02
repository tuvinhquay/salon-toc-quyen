import { firebaseAuth } from '../lib/firebase'

const firebaseProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || ''
const getWorkerUrl = () => (import.meta.env.VITE_ENA_WORKER_URL || '').trim().replace(/\/$/, '')
const MODEL = 'gemini-3.5-flash-lite'
const CONNECTION_TIMEOUT_MS = 60_000
const CHAT_TIMEOUT_MS = 60_000
const ADVISER_TIMEOUT_MS = 60_000

async function withTimeout<T>(request: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

type GeminiProxyResponse = { text?: string; error?: string }

async function requestGemini(prompt: string, timeoutMs: number, temperature: number, maxOutputTokens: number): Promise<string> {
  const workerUrl = getWorkerUrl()
  if (!workerUrl) throw new Error('ENA_WORKER_URL_MISSING')
  const currentUser = firebaseAuth?.currentUser
  if (!currentUser) throw new Error('ENA_AUTH_REQUIRED')
  const makeRequest = (idToken: string) => withTimeout(fetch(workerUrl + '/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + idToken,
    },
    cache: 'no-store',
    body: JSON.stringify({ prompt, temperature, maxOutputTokens }),
  }), timeoutMs)

  let response = await makeRequest(await currentUser.getIdToken())
  let payload = await response.json().catch(() => ({})) as GeminiProxyResponse
  // Refresh a cached Firebase ID token once if the Worker explicitly rejects it.
  if (response.status === 401 && payload.error === 'ENA_AUTH_INVALID') {
    response = await makeRequest(await currentUser.getIdToken(true))
    payload = await response.json().catch(() => ({})) as GeminiProxyResponse
  }
  if (!response.ok) throw new Error(payload.error || 'GEMINI_WORKER_HTTP_' + response.status)
  const answer = payload.text?.trim()
  if (!answer) throw new Error('GEMINI_EMPTY_RESPONSE')
  return answer
}

export async function getEnaServerTime(): Promise<Date | null> {
  const workerUrl = getWorkerUrl()
  if (!workerUrl) return null
  try {
    const response = await withTimeout(fetch(workerUrl + '/api/time', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    }), 2_500)
    if (!response.ok) return null
    const payload = await response.json() as { iso?: unknown; epochMs?: unknown }
    const timestamp = typeof payload.epochMs === 'number'
      ? payload.epochMs
      : typeof payload.iso === 'string' ? Date.parse(payload.iso) : NaN
    return Number.isFinite(timestamp) ? new Date(timestamp) : null
  } catch {
    return null
  }
}

export function isGeminiAssistantReady() {
  return Boolean(getWorkerUrl() && firebaseAuth?.currentUser)
}

export function getGeminiConfigurationStatus() {
  const workerConfigured = Boolean(getWorkerUrl())
  return {
    provider: 'Gemini Developer API qua Cloudflare Worker',
    keyStorage: 'GEMINI_API_KEY được giữ dưới dạng Secret trên Cloudflare Worker',
    runtimeMode: workerConfigured ? 'Cloudflare Worker · đã cấu hình URL' : 'Chưa cấu hình VITE_ENA_WORKER_URL',
    workerConfigured,
    model: MODEL,
    expectedProject: firebaseProjectId === 'salonquyen-f21fa',
    firebaseProjectId,
  }
}

export function getGeminiErrorDetails(error: unknown): string {
  if (!(error instanceof Error)) return String(error || 'Unknown error').slice(0, 240)
  const code = 'code' in error ? String((error as Error & { code?: unknown }).code ?? '') : ''
  const message = error.message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[API KEY REDACTED]')
    .replace(/(key|api_key|token)=([^&\s]+)/gi, '$1=[REDACTED]')
    .replace(/https?:\/\/[^\s]+/g, '[URL REDACTED]')
    .slice(0, 240)
  return [code, message].filter(Boolean).join(': ')
}

export async function testGeminiConnection(): Promise<void> {
  const answer = await requestGemini('Trả lời đúng một từ: Xin chào', CONNECTION_TIMEOUT_MS, 0, 1024)
  if (!answer) throw new Error('GEMINI_EMPTY_RESPONSE')
}

export async function askGeminiAdviser(question: string, safeContext: string, memorySummary: string, recentQuestions = ''): Promise<string> {
  const prompt = [
    'Bạn là người trợ lý đồng hành thân thiện của salon TÓC QUYỀN. Trò chuyện tự nhiên bằng tiếng Việt, xưng em và gọi người dùng anh/chị; đừng mở đầu máy móc hoặc lặp lại câu hỏi.',
    'Trả lời như đang trò chuyện với chủ tiệm: ưu tiên đoạn văn ngắn, chỉ dùng gạch đầu dòng khi thật sự giúp dễ đọc. Nêu ý chính trước, giải thích bằng từ đời thường; tránh giọng báo cáo, thuật ngữ kỹ thuật và lời khuyên chung chung.',
    'Nếu câu hỏi còn thiếu chi tiết quan trọng, hỏi lại đúng một câu ngắn. Nếu có thể trả lời hữu ích ngay, hãy trả lời trước rồi nêu giả định rõ ràng. Không tự tạo số liệu, không tính lại tiền do hệ thống đã tính và không nói rằng đã làm thao tác khi chưa thực hiện.',
    'Bạn là bộ não ngôn ngữ của ENA. ENA có thể thực hiện thao tác salon thông qua bộ xử lý nghiệp vụ và repository của ứng dụng; riêng bạn không được truy cập DB trực tiếp. Không trả lời chung chung rằng ENA không có quyền ghi và không hướng người dùng tự nhập thủ công. Nếu yêu cầu là thao tác dữ liệu mà ứng dụng chưa chuyển đến bộ xử lý hoặc chưa cung cấp bản xem trước, hãy nói ENA chưa nhận diện/chuẩn bị được thao tác, không khẳng định đã ghi; các kết quả do ứng dụng cung cấp vẫn là nguồn sự thật.',
    'Nếu thiếu thông tin, nói cụ thể khoản nào chưa được nhập và điều đó ảnh hưởng ra sao. Không suy đoán doanh thu theo nhân viên khi chưa có dữ liệu gắn người thực hiện.',
    'Không yêu cầu tên, số điện thoại, email, mật khẩu, khóa API hoặc dữ liệu riêng tư.',
    'Các câu hỏi gần đây của người dùng (đã lọc thông tin nhận diện, chỉ để hiểu ngữ cảnh): ' + (recentQuestions || 'Chưa có câu hỏi trước đó.'),
    'Thói quen tổng hợp của chủ tiệm: ' + memorySummary,
    'Số liệu tổng hợp đã được tính tại thiết bị:\n' + safeContext,
    'Câu hỏi cần tư vấn: ' + question,
  ].join('\n\n')
  return requestGemini(prompt, ADVISER_TIMEOUT_MS, 0.35, 2048)
}

export async function askGeminiConversation(question: string, role: 'owner' | 'employee', recentQuestions = '', salonContext = ''): Promise<string> {
  const trustedRole = role === 'owner' ? 'CHỦ TIỆM (Owner)' : 'NHÂN VIÊN (Employee)'
  const prompt = [
    'Bạn là trợ lý AI đồng hành của salon TÓC QUYỀN. Trả lời tự nhiên, thông minh và hữu ích bằng tiếng Việt; xưng em, gọi người dùng anh/chị; không mở đầu máy móc.',
    'Vai trò đã được ứng dụng xác thực trước khi gọi AI: ' + trustedRole + '. Không tự suy đoán hoặc thay đổi vai trò này.',
    'Có thể trò chuyện, sáng tác thơ, viết nội dung, giải thích kiến thức, lập ý tưởng và tư vấn chung. Khi ứng dụng cung cấp dữ liệu salon bên dưới, hãy dùng dữ liệu đó để trả lời câu hỏi thực tế; không nói ENA không có quyền đọc dữ liệu. Nếu dữ liệu chưa được cung cấp, hãy nói rõ chưa đọc được thay vì bịa số liệu.',
    'Ngữ cảnh giao diện: người dùng đang nói về ứng dụng TÓC QUYỀN thì các cụm “video nền”, “video phía sau”, “nền phía sau”, “màu giao diện”, “chữ”, “viền”, “menu” mặc định nói về giao diện ứng dụng, không tự suy diễn thành camera giám sát. Chỉ hỏi lại nếu ngữ cảnh thực sự mơ hồ.',
    'ENA có bộ điều khiển cài đặt giao diện chạy trong ứng dụng. Các thay đổi giao diện chỉ được xác nhận là đã áp dụng khi bộ điều khiển trả về kết quả thực thi; không tuyên bố đã áp dụng nếu chưa có kết quả.',
    'Quy tắc an toàn dữ liệu bắt buộc: thay đổi màu sắc, font, kích thước chữ, độ sáng video nền và bố cục hiển thị không làm thay đổi dữ liệu salon. Mọi yêu cầu có khả năng sửa/xóa/di chuyển bản ghi, thay đổi cấu trúc bảng, quy tắc lưu trữ, đồng bộ, quyền truy cập hoặc dữ liệu tài chính/khách hàng/nhân viên phải được phân tích tác động, nêu rõ phạm vi và hậu quả, rồi chờ xác nhận riêng của chủ tiệm. Không coi sự đồng ý chung cho ENA toàn quyền là phê duyệt trước cho các thay đổi dữ liệu. Không được vượt qua xác nhận hoặc nói đã thực hiện khi chưa có kết quả từ ứng dụng.',
    'Yêu cầu chỉnh mã nguồn, đổi tên mục menu hoặc tạo icon 3D là công việc phát triển ứng dụng, không phải chỉnh cài đặt trực tiếp. Không giả vờ đã sửa trong phiên đang chạy; hãy nói rõ cần tạo thay đổi mã nguồn, kiểm thử và phát hành phiên bản mới.',
    'Không yêu cầu mật khẩu, khóa API, mã đăng nhập hoặc thông tin cá nhân không cần thiết. Không tuyên bố đã đọc dữ liệu nội bộ, đã thực hiện thao tác hay đã thay đổi dữ liệu.',
    'Một vài câu hỏi gần nhất để giữ mạch hội thoại (đã giới hạn và che email/số điện thoại; không truy cập dữ liệu salon): ' + (recentQuestions || 'Chưa có.'),
    'THỜI GIAN THAM KHẢO TỪ ĐỒNG HỒ THIẾT BỊ (UTC; không phải nguồn chính xác): ' + new Date().toISOString(),
    'Nếu ngữ cảnh salon có thời gian do ứng dụng cung cấp, hãy ưu tiên thời gian đó thay cho đồng hồ thiết bị.',
    'DỮ LIỆU SALON ĐÃ ĐƯỢC ỨNG DỤNG ĐỌC AN TOÀN (chỉ đọc, không gồm thông tin định danh khách/nhân viên):\n' + (salonContext || 'Chưa có dữ liệu salon được cung cấp.'),
    'Câu hỏi hiện tại: ' + question.slice(0, 4000),
  ].join('\n\n')
  return requestGemini(prompt, CHAT_TIMEOUT_MS, 0.65, 2048)
}
