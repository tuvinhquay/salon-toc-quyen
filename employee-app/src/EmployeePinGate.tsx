import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { LockKeyhole, ShieldCheck } from 'lucide-react'

const PIN_LENGTH = 6
const PBKDF2_ITERATIONS = 310_000
const IDLE_LOCK_MS = 5 * 60 * 1000

type PinRecord = {
  version: 1
  salt: string
  hash: string
  iterations: number
}

type GateMode = 'loading' | 'setup' | 'locked' | 'open' | 'unsupported'

function storageKey(userId: string) {
  return `salon.employee.pin.v1:${userId}`
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256)
  return new Uint8Array(bits)
}

function readPinRecord(userId: string): PinRecord | null {
  const raw = localStorage.getItem(storageKey(userId))
  if (!raw) return null
  const value = JSON.parse(raw) as Partial<PinRecord>
  if (value.version !== 1 || typeof value.salt !== 'string' || typeof value.hash !== 'string' || typeof value.iterations !== 'number') {
    throw new Error('Dữ liệu khóa PIN trên thiết bị không hợp lệ.')
  }
  return value as PinRecord
}

async function savePin(userId: string, pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derivePinHash(pin, salt, PBKDF2_ITERATIONS)
  const record: PinRecord = { version: 1, salt: toBase64(salt), hash: toBase64(hash), iterations: PBKDF2_ITERATIONS }
  localStorage.setItem(storageKey(userId), JSON.stringify(record))
}

async function verifyPin(userId: string, pin: string): Promise<boolean> {
  const record = readPinRecord(userId)
  if (!record) return false
  const actual = await derivePinHash(pin, fromBase64(record.salt), record.iterations)
  const expected = fromBase64(record.hash)
  if (actual.length !== expected.length) return false
  let difference = 0
  for (let index = 0; index < actual.length; index += 1) difference |= actual[index] ^ expected[index]
  return difference === 0
}

type EmployeePinGateProps = {
  userId: string | null
  onForgotPin: () => Promise<void>
  children: ReactNode
}

export function EmployeePinGate({ userId, onForgotPin, children }: EmployeePinGateProps) {
  const [mode, setMode] = useState<GateMode>('loading')
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setCheckedUserId(userId)
    if (!userId) {
      setMode('open')
      return
    }
    try {
      if (!window.isSecureContext || !window.crypto?.subtle) {
        setMode('unsupported')
        return
      }
      setMode(readPinRecord(userId) ? 'locked' : 'setup')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể đọc cài đặt PIN trên thiết bị.')
      setMode('unsupported')
    }
  }, [userId])

  useEffect(() => {
    if (!userId || mode !== 'open') return
    let timer = 0
    const lock = () => setMode('locked')
    const resetIdleTimer = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(lock, IDLE_LOCK_MS)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') lock()
      else resetIdleTimer()
    }
    resetIdleTimer()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', lock)
    window.addEventListener('pointerdown', resetIdleTimer)
    window.addEventListener('keydown', resetIdleTimer)
    window.addEventListener('touchstart', resetIdleTimer, { passive: true })
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', lock)
      window.removeEventListener('pointerdown', resetIdleTimer)
      window.removeEventListener('keydown', resetIdleTimer)
      window.removeEventListener('touchstart', resetIdleTimer)
    }
  }, [userId, mode])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!userId) return
    if (!/^\d{6}$/.test(pin)) {
      setError('Mã PIN phải gồm đúng 6 chữ số.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'setup') {
        if (pin !== confirmation) {
          setError('Hai lần nhập PIN chưa trùng khớp.')
          return
        }
        await savePin(userId, pin)
        setMode('open')
      } else if (mode === 'locked') {
        if (await verifyPin(userId, pin)) setMode('open')
        else setError('Mã PIN chưa đúng. Vui lòng thử lại.')
      }
      setPin('')
      setConfirmation('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu hoặc xác minh PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handleForgotPin() {
    if (!userId) return
    setBusy(true)
    setError('')
    try {
      localStorage.removeItem(storageKey(userId))
      await onForgotPin()
    } catch {
      setError('Không thể đăng xuất để đặt lại PIN. Vui lòng thử lại.')
      setBusy(false)
    }
  }

  if (!userId) return <>{children}</>
  if (checkedUserId !== userId) return <div className="employee-pin-screen"><section className="employee-pin-card"><div className="employee-pin-kicker"><ShieldCheck size={14} /> TÓC QUYỀN · BẢO MẬT THIẾT BỊ</div><h1>Đang kiểm tra bảo mật</h1><p>Vui lòng chờ trong giây lát.</p></section></div>
  if (mode === 'open') return <>{children}</>

  return (
    <div className="employee-pin-screen" role="dialog" aria-modal="true" aria-labelledby="employee-pin-title">
      <section className="employee-pin-card">
        <div className="employee-pin-icon"><LockKeyhole size={25} /></div>
        <div className="employee-pin-kicker"><ShieldCheck size={14} /> TÓC QUYỀN · BẢO MẬT THIẾT BỊ</div>
        <h1 id="employee-pin-title">{mode === 'setup' ? 'Tạo mã PIN bảo vệ' : mode === 'locked' ? 'Ứng dụng đang khóa' : 'Không thể mở khóa an toàn'}</h1>
        <p>{mode === 'setup'
          ? 'Tạo mã PIN 6 chữ số. Mã này sẽ được yêu cầu khi mở lại ứng dụng hoặc quay lại sau thời gian không sử dụng.'
          : mode === 'locked'
            ? 'Nhập mã PIN để tiếp tục sử dụng tài khoản nhân viên trên thiết bị này.'
            : 'Thiết bị hoặc dữ liệu PIN không đáp ứng yêu cầu bảo mật. Hãy đăng xuất và xác minh lại tài khoản Google.'}</p>
        {(mode === 'setup' || mode === 'locked') && (
          <form className="employee-pin-form" onSubmit={event => void handleSubmit(event)}>
            <label htmlFor="employee-pin">{mode === 'setup' ? 'MÃ PIN MỚI (6 SỐ)' : 'NHẬP MÃ PIN'}</label>
            <input id="employee-pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))} placeholder="••••••" autoFocus />
            {mode === 'setup' && <>
              <label htmlFor="employee-pin-confirm">NHẬP LẠI MÃ PIN</label>
              <input id="employee-pin-confirm" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={confirmation} onChange={event => setConfirmation(event.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))} placeholder="••••••" />
            </>}
            <button type="submit" disabled={busy || pin.length !== PIN_LENGTH || (mode === 'setup' && confirmation.length !== PIN_LENGTH)}>{busy ? 'Đang xác minh…' : mode === 'setup' ? 'Lưu mã PIN' : 'Mở khóa ứng dụng'}</button>
          </form>
        )}
        {error && <div className="employee-pin-error" role="alert">{error}</div>}
        <button className="employee-pin-reset" type="button" onClick={() => void handleForgotPin()} disabled={busy}>Quên PIN? Đăng xuất và xác minh lại Google</button>
        <small>PIN được băm bằng PBKDF2 và lưu trên thiết bị này; không lưu mã PIN gốc.</small>
      </section>
    </div>
  )
}
