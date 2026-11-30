import { useEffect, useState } from 'react'
import { CheckCircle2, Circle, Server, Wifi, WifiOff } from 'lucide-react'
import { checkTermuxServer, normalizeTermuxServerUrl, TERMUX_SERVER_URL_KEY, type TermuxHealth } from '../lib/termux-server'

type PairCreated = { code: string; token: string; expiresAt: string }
type PairMessage = { id: string; from: 'owner' | 'employee'; message: string; createdAt: string }

export function TermuxServerConnection() {
  const [url, setUrl] = useState(() => {
    try { return localStorage.getItem(TERMUX_SERVER_URL_KEY) ?? '' } catch { return '' }
  })
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<TermuxHealth | null>(null)
  const [error, setError] = useState('')
  const [pair, setPair] = useState<PairCreated | null>(null)
  const [inbox, setInbox] = useState<PairMessage[]>([])
  const [replyBusy, setReplyBusy] = useState(false)

  async function testConnection() {
    setBusy(true)
    setError('')
    setHealth(null)
    setPair(null)
    setInbox([])
    try {
      const normalized = normalizeTermuxServerUrl(url)
      localStorage.setItem(TERMUX_SERVER_URL_KEY, normalized)
      setUrl(normalized)
      setHealth(await checkTermuxServer(normalized))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể kiểm tra máy chủ.')
    } finally { setBusy(false) }
  }

  async function createPair() {
    if (!health) return
    setBusy(true)
    setError('')
    setInbox([])
    try {
      const response = await fetch(url + '/api/pair/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const data = await response.json() as { ok?: boolean; code?: string; token?: string; expiresAt?: string; error?: string }
      if (!response.ok || !data.ok || !data.code || !data.token || !data.expiresAt) throw new Error(data.error || 'Không tạo được mã ghép cặp.')
      setPair({ code: data.code, token: data.token, expiresAt: data.expiresAt })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tạo được mã ghép cặp.')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    const token = pair?.token
    if (!token) return
    let cancelled = false
    async function poll() {
      try {
        const response = await fetch(url + '/api/pair/messages', { headers: { Authorization: 'Bearer ' + token } })
        if (!response.ok) return
        const data = await response.json() as { messages?: PairMessage[] }
        if (!cancelled && data.messages?.length) setInbox(previous => [...previous, ...data.messages!].slice(-20))
      } catch { /* temporary LAN loss; retry on next poll */ }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 1500)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [pair?.token, url])

  async function sendOwnerAck() {
    const token = pair?.token
    if (!token) return
    setReplyBusy(true)
    setError('')
    try {
      const response = await fetch(url + '/api/pair/message', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ message: 'OWNER_ACK' }) })
      if (!response.ok) throw new Error('Chưa gửi được phản hồi tới Employee.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không gửi được phản hồi.')
    } finally { setReplyBusy(false) }
  }

  return (
    <details className="termux-connection-panel">
      <summary><Server size={16}/><span>Máy chủ Termux</span>{health ? <CheckCircle2 className="termux-status-ok" size={15}/> : <Circle size={14}/>}</summary>
      <div className="termux-connection-body">
        <label htmlFor="owner-termux-url">Địa chỉ LAN của điện thoại chạy Termux</label>
        <input id="owner-termux-url" value={url} onChange={event => { setUrl(event.target.value); setHealth(null); setPair(null); setError('') }} placeholder="http://192.168.1.20:8787" inputMode="url" autoComplete="url"/>
        <button type="button" onClick={() => void testConnection()} disabled={busy}>{busy ? <Wifi size={15}/> : <WifiOff size={15}/>} {busy ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}</button>
        {health && <p className="termux-connection-result success"><CheckCircle2 size={15}/> Đã kết nối Termux · v{health.protocolVersion}. Ghép cặp chỉ truyền tín hiệu kiểm tra.</p>}
        {health && !pair && <button type="button" onClick={() => void createPair()} disabled={busy}>Tạo mã ghép cặp thử nghiệm</button>}
        {pair && <div className="termux-pair-box"><b>Mã ghép cặp Employee nhập</b><strong>{pair.code}</strong><small>Hết hạn: {new Date(pair.expiresAt).toLocaleTimeString('vi-VN')}</small><small>Giữ mã này riêng trong mạng thử nghiệm. Không dùng để cấp quyền salon.</small></div>}
        {inbox.map(message => <p className="termux-connection-result" key={message.id}><CheckCircle2 size={15}/> Employee gửi: {message.message}</p>)}
        {pair && inbox.some(message => message.from === 'employee') && <button type="button" onClick={() => void sendOwnerAck()} disabled={replyBusy}>{replyBusy ? 'Đang gửi…' : 'Gửi tín hiệu phản hồi Employee'}</button>}
        {pair && <small className="termux-pair-note">Phiên ghép cặp tạm thời, lưu trong RAM máy chủ tối đa 15 phút. Không gửi dữ liệu salon.</small>}
        {error && <p className="termux-connection-result error" role="alert">{error}</p>}
      </div>
    </details>
  )
}
