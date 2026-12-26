import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeEnaSystemControl } from '../src/app/assistant-system-control'

const values = new Map<string, string>()
const fakeStyle = { id: '', textContent: '' }
const fakeDocument = {
  getElementById: () => null,
  createElement: () => ({ ...fakeStyle }),
  head: { appendChild: vi.fn() },
}
const fakeWindow = { dispatchEvent: vi.fn() }

afterEach(() => {
  values.clear()
  vi.unstubAllGlobals()
})

describe('ENA system appearance control', () => {
  it('understands the background video sharpness request and stores appearance only', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('Em giúp anh tăng độ rõ nét video phía sâu nha mờ quá')
    expect(answer).toContain('độ nét video nền')
    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').sharpness).toBe(5)
    expect(values.size).toBe(1)
  })

  it('applies the requested gold-red-purple palette', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('ENA đổi giao diện sang vàng đỏ tím')
    expect(answer).toContain('Vàng · Đỏ · Tím')
    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').preset).toBe('jewel')
  })

  it('changes the ENA chat border to glossy black from natural Vietnamese wording', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('Màu đen óng viền ô chat của chúng ta')
    expect(answer).toContain('viền khung chat ENA đen óng')
    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').chatBorder).toBe('#171717')
  })

  it('changes the ENA heading label to bright white when asked directly', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('Em đổi màu sáng trắng cho dòng ENA · TRỢ LÝ QUẢN LÝ TIỆM')
    expect(answer).toContain('chữ tiêu đề ENA màu trắng sáng')
    const saved = JSON.parse(values.get('salon-appearance-v1') || '{}')
    expect(saved.text).toBe('#ffffff')
    expect(saved.muted).toBe('#f5f5f5')
  })

  it('sets card text to bright white when asked for readable white text in cards', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('ENA đổi chữ trong thẻ thành màu trắng sáng')
    expect(answer).toContain('chữ trong thẻ')
    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').cardText).toBe('#ffffff')
  })

  it('changes a specific field-label color using a requested hex code', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
    vi.stubGlobal('document', fakeDocument)
    vi.stubGlobal('window', fakeWindow)
    const answer = executeEnaSystemControl('Đổi nhãn trường nhập sang màu #ff0000')
    expect(answer).toContain('nhãn trường nhập')
    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').fieldLabel).toBe('#ff0000')
  })

  it('does not claim source-code changes were completed', () => {
    const answer = executeEnaSystemControl('Đổi tên tính năng quản lý kho và thêm icon 3D')
    expect(answer).toContain('chưa tự sửa')
  })

  it('ignores unrelated questions', () => {
    expect(executeEnaSystemControl('Hôm nay tiệm doanh thu bao nhiêu?')).toBeNull()
  })
})
