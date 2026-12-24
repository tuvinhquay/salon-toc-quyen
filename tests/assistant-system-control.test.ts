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

  it('applies a Christmas palette from a natural Vietnamese request', () => {\n    vi.stubGlobal('localStorage', {\n      getItem: (key: string) => values.get(key) ?? null,\n      setItem: (key: string, value: string) => values.set(key, value),\n    })\n    vi.stubGlobal('document', fakeDocument)\n    vi.stubGlobal('window', fakeWindow)\n    const answer = executeEnaSystemControl('Thay đổi phông nền thành màu sắc lễ Giáng sinh nhé')\n    const saved = JSON.parse(values.get('salon-appearance-v1') || '{}')\n    expect(answer).toContain('Giáng sinh · Vàng · Đỏ · Trắng')\n    expect(saved.preset).toBe('christmas')\n    expect(saved.accent).toBe('#e7bd62')\n    expect(saved.panel).toBe('#4a202b')\n    expect(saved.text).toBe('#fff8ed')\n    expect(values.size).toBe(1)\n  })\n\n  it('accepts a short follow-up containing the three requested Christmas colors', () => {\n    vi.stubGlobal('localStorage', {\n      getItem: (key: string) => values.get(key) ?? null,\n      setItem: (key: string, value: string) => values.set(key, value),\n    })\n    vi.stubGlobal('document', fakeDocument)\n    vi.stubGlobal('window', fakeWindow)\n    const answer = executeEnaSystemControl('Vàng đỏ trắng')\n    expect(answer).toContain('Giáng sinh · Vàng · Đỏ · Trắng')\n    expect(JSON.parse(values.get('salon-appearance-v1') || '{}').preset).toBe('christmas')\n  })\n\n  it('does not claim source-code changes were completed', () => {
    const answer = executeEnaSystemControl('Đổi tên tính năng quản lý kho và thêm icon 3D')
    expect(answer).toContain('chưa tự sửa')
  })

  it('ignores unrelated questions', () => {
    expect(executeEnaSystemControl('Hôm nay tiệm doanh thu bao nhiêu?')).toBeNull()
  })
})
