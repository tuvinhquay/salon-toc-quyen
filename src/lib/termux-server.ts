export const TERMUX_SERVER_URL_KEY = 'salon.owner.termux-server-url.v1'
export const TERMUX_SERVER_NAME = 'salon-toc-quyen-termux-server'

export type TermuxHealth = {
  ok: boolean
  service: string
  protocolVersion: number
  capabilities: string[]
  message: string
  timestamp: string
}

export function normalizeTermuxServerUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) throw new Error('Nhập địa chỉ máy chủ Termux.')
  let url: URL
  try { url = new URL(trimmed) } catch { throw new Error('Địa chỉ máy chủ không hợp lệ. Ví dụ: http://192.168.1.20:8787') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('Chỉ nhập địa chỉ http(s) của máy chủ, không nhập đường dẫn hoặc tài khoản.')
  }
  return url.origin
}

export async function checkTermuxServer(value: string): Promise<TermuxHealth> {
  const base = normalizeTermuxServerUrl(value)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`${base}/health`, { method: 'GET', cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error(`Máy chủ phản hồi HTTP ${response.status}.`)
    const data = await response.json() as Partial<TermuxHealth>
    if (data.ok !== true || data.service !== TERMUX_SERVER_NAME || data.protocolVersion !== 1) {
      throw new Error('Địa chỉ này không phải máy chủ Termux TÓC QUYỀN tương thích.')
    }
    return data as TermuxHealth
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Máy chủ không phản hồi trong 5 giây.')
    if (error instanceof TypeError) throw new Error('Không kết nối được. Kiểm tra IP, cùng Wi-Fi và quyền mạng của Termux.')
    throw error
  } finally { clearTimeout(timeout) }
}
