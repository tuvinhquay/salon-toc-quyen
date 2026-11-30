import { useState } from 'react'
import { CheckCircle2, Server, Wifi, WifiOff } from 'lucide-react'
import { checkEmployeeTermuxServer, EMPLOYEE_TERMUX_URL_KEY, normalizeEmployeeServerUrl, type EmployeeTermuxHealth } from './termux-server'

export function EmployeeTermuxConnection() {
  const [url, setUrl] = useState(() => {
    try { return localStorage.getItem(EMPLOYEE_TERMUX_URL_KEY) ?? '' } catch { return '' }
  })
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<EmployeeTermuxHealth | null>(null)
  const [error, setError] = useState('')

  async function testConnection() {
    setBusy(true)
    setError('')
    setHealth(null)
    try {
      const normalized = normalizeEmployeeServerUrl(url)
      localStorage.setItem(EMPLOYEE_TERMUX_URL_KEY, normalized)
      setUrl(normalized)
      setHealth(await checkEmployeeTermuxServer(normalized))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể kiểm tra máy chủ.')
    } finally { setBusy(false) }
  }

  return (
    <section className="lan-connect-card" aria-label="Kết nối máy chủ Termux">
      <div className="lan-connect-heading"><span className="lan-connect-icon"><Server size={18}/></span><div><strong>Kết nối máy chủ thử nghiệm</strong><small>Nhập IP LAN của điện thoại đang chạy Termux</small></div></div>
      <div className="lan-connect-form"><input aria-label="Địa chỉ máy chủ Termux" value={url} onChange={event => { setUrl(event.target.value); setHealth(null); setError('') }} placeholder="http://192.168.1.20:8787" inputMode="url" autoComplete="url"/><button type="button" onClick={() => void testConnection()} disabled={busy}>{busy ? <Wifi size={15}/> : <WifiOff size={15}/>} {busy ? 'Đang kiểm tra…' : 'Kết nối'}</button></div>
      {health && <div className="lan-connect-status success"><CheckCircle2 size={15}/><span>Đã kết nối máy chủ Termux. Đây mới là kiểm tra mạng; dữ liệu salon chưa đồng bộ.</span></div>}
      {error && <div className="lan-connect-status error" role="alert">{error}</div>}
    </section>
  )
}
