import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, CalendarDays, Check, ChevronRight, CircleHelp, Clock3, Fingerprint, LockKeyhole, Mail, Scissors, ShieldCheck, Sparkles, UserRound, Users, WalletCards, X } from 'lucide-react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { firebaseAuth, firebaseConfigured } from './firebase'
import { EmployeeTermuxConnection } from './EmployeeTermuxConnection'
import { EmployeePinGate } from './EmployeePinGate'
const benefits = [
  { icon: CalendarDays, title: 'Lịch làm việc', text: 'Ca làm, lịch hẹn và công việc được phân công.' },
  { icon: Users, title: 'Khách hàng', text: 'Thông tin cần thiết để phục vụ khách đúng quyền hạn.' },
  { icon: WalletCards, title: 'Thu nhập cá nhân', text: 'Theo dõi kết quả và hiệu suất của chính bạn.' },
]

export function EmployeeApp() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [salonCode, setSalonCode] = useState('')
  const [draftLoadedFor, setDraftLoadedFor] = useState<string | null>(null)
  const userId = user?.uid ?? null
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!userId) {
      setSalonCode('')
      setDraftLoadedFor(null)
      return
    }
    try {
      const savedDraft = localStorage.getItem(`salon.employee.join-code-draft.v1:${userId}`)
      setSalonCode(savedDraft ?? '')
    } catch {
      setError('Không thể đọc bản nháp mã salon đã lưu trên thiết bị.')
    }
    setDraftLoadedFor(userId)
  }, [userId])

  useEffect(() => {
    if (!userId || draftLoadedFor !== userId) return
    try {
      const key = `salon.employee.join-code-draft.v1:${userId}`
      if (salonCode.trim()) localStorage.setItem(key, salonCode)
      else localStorage.removeItem(key)
    } catch {
      setError('Không thể tự động lưu bản nháp mã salon trên thiết bị.')
    }
  }, [userId, draftLoadedFor, salonCode])

  useEffect(() => {
    if (!firebaseAuth) { setAuthLoading(false); return }
    return onAuthStateChanged(firebaseAuth, next => {
      setUser(next)
      setAuthLoading(false)
    }, () => {
      setUser(null)
      setAuthLoading(false)
      setError('Không thể xác minh phiên đăng nhập. Vui lòng tải lại trang.')
    })
  }, [])

  async function handleGoogleSignIn() {
    if (!firebaseAuth) { setError('Chưa tìm thấy cấu hình Firebase trong .env.local.'); return }
    setSigningIn(true)
    setError('')
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      await signInWithPopup(firebaseAuth, provider)
    } catch (cause) {
      const code = cause instanceof Error && 'code' in cause ? String(cause.code) : ''
      if (code === 'auth/unauthorized-domain') setError('Tên miền localhost chưa được cho phép trong Firebase Authentication.')
      else if (code === 'auth/popup-blocked') setError('Trình duyệt đã chặn cửa sổ Google. Hãy cho phép cửa sổ bật lên rồi thử lại.')
      else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setError('Đăng nhập Google chưa thành công. Vui lòng thử lại.')
    } finally { setSigningIn(false) }
  }

  async function handleSignOut() {
    if (!firebaseAuth) return
    await signOut(firebaseAuth)
    setSalonCode('')
    setNotice('')
    setError('')
  }

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('Mã salon đã được nhập trên thiết bị này. Chức năng gửi yêu cầu và chờ Owner duyệt sẽ được triển khai ở Phase 54; hiện tại chưa gửi dữ liệu lên máy chủ.')
  }

  return (
    <EmployeePinGate userId={user?.uid ?? null} onForgotPin={handleSignOut}>
    <main className="employee-app">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className="employee-header">
        <a className="brand-lockup" href="/" aria-label="TÓC QUYỀN Employee"><span className="brand-emblem"><Scissors size={22} /></span><span className="brand-words"><strong>TÓC QUYỀN</strong><small>EMPLOYEE EXPERIENCE</small></span></a>
        <div className="header-right"><span className="secure-chip"><ShieldCheck size={15} /> Kết nối bảo mật</span>{user && <button className="text-button" onClick={() => void handleSignOut()}>Đăng xuất</button>}</div>
      </header>
      <section className="hero-layout">
        <div className="hero-copy">
          <div className="eyebrow"><span /> SALON TEAM · WORKSPACE</div>
          <h1>Mỗi ngày làm việc<br /><em>là một dấu ấn.</em></h1>
          <p className="hero-description">Không gian riêng dành cho đội ngũ TÓC QUYỀN — nơi lịch làm, khách hàng và công việc được sắp xếp rõ ràng, nhẹ nhàng và an toàn.</p>
          <div className="trust-row"><span><ShieldCheck size={16} /> Quyền truy cập được kiểm soát</span><span><Fingerprint size={16} /> Tài khoản cá nhân</span></div>
          <div className="benefit-list">{benefits.map(({ icon: Icon, title, text }) => <article className="benefit" key={title}><span className="benefit-icon"><Icon size={19} /></span><span><strong>{title}</strong><small>{text}</small></span><ChevronRight size={16} className="benefit-arrow" /></article>)}</div>
        </div>
        <section className="auth-card" aria-label="Đăng nhập và tham gia salon">
          <div className="card-orbit orbit-a" /><div className="card-orbit orbit-b" />
          <div className="card-content"><div className="card-kicker">WELCOME TO YOUR TEAM</div>
            {!user ? <>
              <div className="card-symbol"><UserRound size={25} /></div><h2>Chào mừng<br />bạn trở lại</h2>
              <p className="card-description">Đăng nhập bằng Google để bắt đầu kết nối với salon của bạn.</p>
              <button className="google-button" onClick={() => void handleGoogleSignIn()} disabled={signingIn || authLoading}><GoogleMark /><span>{signingIn ? 'Đang kết nối Google…' : authLoading ? 'Đang kiểm tra phiên…' : 'Tiếp tục với Google'}</span><ArrowRight size={17} /></button>
              <div className="or-divider"><span /><small>ĐĂNG NHẬP AN TOÀN</small><span /></div>
              <div className="security-note"><LockKeyhole size={16} /><span>Tài khoản Google được xác thực qua Firebase Authentication.</span></div>
              {!firebaseConfigured && <div className="inline-warning">Chưa cấu hình Firebase cho Employee App. Nút đăng nhập sẽ báo lỗi cấu hình.</div>}
            </> : <>
              <div className="signed-in-avatar">{user.photoURL ? <img src={user.photoURL} alt="" /> : <UserRound size={25} />}</div>
              <h2>Xin chào,<br /><em>{user.displayName || 'thành viên'}</em></h2>
              <p className="card-description">Bạn đã đăng nhập bằng Google. Hãy nhập mã salon do chủ tiệm cung cấp để bắt đầu quy trình tham gia.</p>
              <div className="account-pill"><Mail size={15} /><span>{user.email}</span><Check size={15} /></div>
              <form className="join-form" onSubmit={handleJoinSubmit}><label htmlFor="salon-code">MÃ THAM GIA SALON</label><input id="salon-code" value={salonCode} onChange={event => { setSalonCode(event.target.value.toUpperCase()); setNotice('') }} placeholder="Ví dụ: TQ-8K29" autoComplete="off" /><button className="google-button join-button" type="submit" disabled={!salonCode.trim()}><span>Tiếp tục tham gia salon</span><ArrowRight size={17} /></button></form>
              {notice && <div className="inline-notice"><Clock3 size={16} /><span>{notice}</span></div>}
              <button className="text-button change-account" onClick={() => void handleSignOut()}>Đổi tài khoản Google</button>
            </>}
            {error && <div className="inline-error" role="alert"><X size={15} />{error}</div>}
            <div className="card-foot"><ShieldCheck size={14} /> Dữ liệu chỉ mở sau khi được chủ salon cấp quyền</div>
          </div>
        </section>
      </section>
      <EmployeeTermuxConnection />
      <section className="bottom-strip">
        <div><span className="strip-icon"><Sparkles size={18} /></span><span><strong>Đơn giản trong từng thao tác</strong><small>Thiết kế dành cho nhân viên trên điện thoại và máy tính.</small></span></div>
        <div><span className="strip-icon"><CircleHelp size={18} /></span><span><strong>Chưa có mã salon?</strong><small>Liên hệ chủ tiệm để nhận mã tham gia.</small></span></div>
        <div><span className="strip-icon"><ShieldCheck size={18} /></span><span><strong>Riêng tư & phân quyền</strong><small>Đăng nhập không đồng nghĩa được cấp quyền truy cập.</small></span></div>
      </section>
      <footer className="employee-footer"><span>© TÓC QUYỀN · EMPLOYEE APP</span><span>MADE FOR SALON PROFESSIONALS</span></footer>
    </main>
    </EmployeePinGate>
  )
}

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="google-mark"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.72 7.18l7.27 5.64c4.25-3.92 6.7-9.71 6.7-17.29z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.96 23.96 0 0 0 0 21.56l7.98-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.27-5.64c-2.02 1.35-4.6 2.15-8.64 2.15-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
}
