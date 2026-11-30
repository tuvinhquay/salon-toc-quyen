export const EMPLOYEE_TERMUX_URL_KEY = 'salon.employee.termux-server-url.v1'
const EXPECTED_SERVICE = 'salon-toc-quyen-termux-server'

export type EmployeeTermuxHealth = {
  ok: boolean
  service: string
  protocolVersion: number
  capabilities: string[]
  message: string
  timestamp: string
}

export function normalizeEmployeeServerUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) throw new Error('Nhập địa chỉ máy chủ Termux.')
  let url: URL
  try { url = new URL(trimmed) } catch { throw new Error('Địa chỉ không hợp lệ. Ví dụ: http://192.168.1.20:8787') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('Chỉ nhập địa chỉ http(s) của máy chủ, không nhập đường dẫn hoặc tài khoản.')
  }
  return url.origin
}

export async function checkEmployeeTermuxServer(value: string): Promise<EmployeeTermuxHealth> {
  const base = normalizeEmployeeServerUrl(value)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`${base}/health`, { method: 'GET', cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error(`Máy chủ phản hồi HTTP ${response.status}.`)
    const data = await response.json() as Partial<EmployeeTermuxHealth>
    if (data.ok !== true || data.service !== EXPECTED_SERVICE || data.protocolVersion !== 1) {
      throw new Error('Địa chỉ không phải máy chủ Termux TÓC QUYỀN tương thích.')
    }
    return data as EmployeeTermuxHealth
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Máy chủ không phản hồi trong 5 giây.')
    if (error instanceof TypeError) throw new Error('Không kết nối được. Kiểm tra IP, cùng Wi-Fi và Termux đang chạy.')
    throw error
  } finally { clearTimeout(timeout) }
}
