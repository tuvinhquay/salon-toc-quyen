import { useEffect, useState } from 'react'
import { CheckCircle2, Server, Wifi, WifiOff } from 'lucide-react'
import { checkEmployeeTermuxServer, EMPLOYEE_TERMUX_URL_KEY, normalizeEmployeeServerUrl, type EmployeeTermuxHealth } from './termux-server'

type PairMessage = { id: string; from: 'owner' | 'employee'; message: string; createdAt: string }

export function EmployeeTermuxConnection() {
  const [url, setUrl] = useState(() => {
    try { return localStorage.getItem(EMPLOYEE_TERMUX_URL_KEY) ?? '' } catch { return '' }
  })
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<EmployeeTermuxHealth | null>(null)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [token, setToken] = useState('')
  const [inbox, setInbox] = useState<PairMessage[]>([])

  async function testConnection() {
    setBusy(true)
    setError('')
    setHealth(null)
    setToken('')
    setInbox([])
    try {
      const normalized = normalizeEmployeeServerUrl(url)
      localStorage.setItem(EMPLOYEE_TERMUX_URL_KEY, normalized)
      setUrl(normalized)
      setHealth(await checkEmployeeTermuxServer(normalized))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể kiểm tra máy chủ.')
    } finally { setBusy(false) }
  }

  async function joinPair() {
    if (!health) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(url + '/api/pair/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.trim().toUpperCase() }) })
      const data = await response.json() as { ok?: boolean; token?: string; error?: string }
      if (!response.ok || !data.ok || !data.token) throw new Error(data.error === 'PAIR_CODE_INVALID_OR_USED' ? 'Mã không đúng, đã dùng hoặc đã hết hạn. Hãy xin Owner tạo mã mới.' : data.error || 'Không ghép cặp được.')
      setToken(data.token)
      setInbox([])
      const ping = await fetch(url + '/api/pair/message', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.token }, body: JSON.stringify({ message: 'EMPLOYEE_PING' }) })
      if (!ping.ok) throw new Error('Ghép cặp được nhưng chưa gửi được tín hiệu tới Owner.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không ghép cặp được.')
    } finally { setBusy(false) }
  }

  useEffect(() => {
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
  }, [token, url])

  const ownerAcknowledged = inbox.some(message => message.from === 'owner' && message.message === 'OWNER_ACK')

  return (
    <section className="lan-connect-card" aria-label="Kết nối máy chủ Termux">
      <div className="lan-connect-heading"><span className="lan-connect-icon"><Server size={18}/></span><div><strong>Kết nối Owner qua máy chủ Termux</strong><small>Kiểm tra tín hiệu hai chiều trong mạng LAN</small></div></div>
      <div className="lan-connect-form"><input aria-label="Địa chỉ máy chủ Termux" value={url} onChange={event => { setUrl(event.target.value); setHealth(null); setToken(''); setError('') }} placeholder="http://192.168.1.20:8787" inputMode="url" autoComplete="url"/><button type="button" onClick={() => void testConnection()} disabled={busy}>{busy ? <Wifi size={15}/> : <WifiOff size={15}/>} {busy ? 'Đang kiểm tra…' : 'Kiểm tra LAN'}</button></div>
      {health && <div className="lan-connect-status success"><CheckCircle2 size={15}/><span>Đã tìm thấy máy chủ. Nhập mã ghép cặp do Owner tạo để kiểm tra giao tiếp.</span></div>}
      {health && !token && <div className="lan-pair-form"><input aria-label="Mã ghép cặp Owner" value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="MÃ OWNER HIỂN THỊ" autoComplete="off"/><button type="button" onClick={() => void joinPair()} disabled={busy || code.trim().length < 8}>{busy ? 'Đang ghép…' : 'Ghép với Owner'}</button></div>}
      {token && <div className={'lan-connect-status ' + (ownerAcknowledged ? 'success' : '')}><CheckCircle2 size={15}/><span>{ownerAcknowledged ? 'Đã nhận phản hồi từ Owner. Hai app đã trao đổi tín hiệu qua Termux.' : 'Đã gửi EMPLOYEE_PING; đang chờ Owner phản hồi…'}</span></div>}
      {inbox.map(message => <div className="lan-connect-status" key={message.id}><span>Owner → Employee: {message.message}</span></div>)}
      {token && <small className="lan-pair-note">Chỉ gửi tín hiệu thử nghiệm, không gửi dữ liệu khách hàng hoặc salon. Phiên tự hết hạn sau 15 phút.</small>}
      {error && <div className="lan-connect-status error" role="alert">{error}</div>}
    </section>
  )
}
