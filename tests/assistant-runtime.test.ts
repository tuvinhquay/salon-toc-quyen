import { describe, expect, it } from 'vitest'
import { detectAssistantRuntimeIntent } from '../src/app/assistant-runtime'

describe('ENA runtime question routing', () => {
  it('recognizes natural questions about where salon data is stored', () => {
    expect(detectAssistantRuntimeIntent('Em lưu trữ dữ liệu như thế nào có thể giải thích cho anh được không')).toBe('storage')
    expect(detectAssistantRuntimeIntent('Firebase có lưu toàn bộ dữ liệu salon không?')).toBe('storage')
  })
  it('recognizes a request to check local salon records', () => {
    expect(detectAssistantRuntimeIntent('Kiểm tra dữ liệu salon hiện có trên điện thoại có còn nguyên không')).toBe('local_data_status')
  })
  it('answers date and current-time questions locally', () => {
    expect(detectAssistantRuntimeIntent('Hôm nay ngày mấy, bây giờ mấy giờ?')).toBe('date_time')
    expect(detectAssistantRuntimeIntent('Hôm nay thứ mấy?')).toBe('date_time')
    expect(detectAssistantRuntimeIntent('Ngày giờ hiện tại theo thời gian thực là bao nhiêu?')).toBe('date_time')
  })
  it('recognizes membership and device-security questions', () => {
    expect(detectAssistantRuntimeIntent('Thiết bị nào được phép truy cập ENA?')).toBe('device_access')
  })
  it('does not hijack ordinary salon inventory questions', () => {
    expect(detectAssistantRuntimeIntent('Kho có mặt hàng nào sắp hết không?')).toBeNull()
  })
})
