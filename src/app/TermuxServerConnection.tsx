import { useState } from 'react'
import { CheckCircle2, Circle, Server, Wifi, WifiOff } from 'lucide-react'
import { checkTermuxServer, normalizeTermuxServerUrl, TERMUX_SERVER_URL_KEY, type TermuxHealth } from '../lib/termux-server'

export function TermuxServerConnection() {
  const [url, setUrl] = useState(() => {
    try { return localStorage.getItem(TERMUX_SERVER_URL_KEY) ?? '' } catch { return '' }
  })
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<TermuxHealth | null>(null)
  const [error, setError] = useState('')

  async function testConnection() {
    setBusy(true)
    setError('')
    setHealth(null)
    try {
      const normalized = normalizeTermuxServerUrl(url)
      localStorage.setItem(TERMUX_SERVER_URL_KEY, normalized)
      setUrl(normalized)
      setHealth(await checkTermuxServer(normalized))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể kiểm tra máy chủ.')
    } finally { setBusy(false) }
  }

  return (
    <details className="termux-connection-panel">
      <summary><Server size={16}/><span>Máy chủ Termux</span>{health ? <CheckCircle2 className="termux-status-ok" size={15}/> : <Circle size={14}/>}</summary>
      <div className="termux-connection-body">
        <label htmlFor="owner-termux-url">Địa chỉ LAN của điện thoại chạy Termux</label>
        <input id="owner-termux-url" value={url} onChange={event => { setUrl(event.target.value); setHealth(null); setError('') }} placeholder="http://192.168.1.20:8787" inputMode="url" autoComplete="url"/>
        <button type="button" onClick={() => void testConnection()} disabled={busy}>{busy ? <Wifi size={15}/> : <WifiOff size={15}/>} {busy ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}</button>
        {health && <p className="termux-connection-result success"><CheckCircle2 size={15}/> Đã kết nối Termux · v{health.protocolVersion}. Chưa bật đồng bộ dữ liệu salon.</p>}
        {error && <p className="termux-connection-result error" role="alert">{error}</p>}
      </div>
    </details>
  )
}
