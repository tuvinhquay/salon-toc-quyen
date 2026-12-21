import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/firebase', () => ({
  firebaseAuth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('test-firebase-id-token') } },
}))

import { askGeminiAdviser, askGeminiConversation, getGeminiConfigurationStatus, getGeminiErrorDetails, testGeminiConnection } from '../src/app/assistant-gemini'

beforeEach(() => vi.stubEnv('VITE_ENA_WORKER_URL', 'https://ena-worker.example.workers.dev'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('ENA Gemini Cloudflare Worker gateway', () => {
  it('sends authenticated requests through the Cloudflare Worker', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: 'Xin chào' }) })
    vi.stubGlobal('fetch', fetchMock)
    await testGeminiConnection()
    expect(fetchMock).toHaveBeenCalledWith('https://ena-worker.example.workers.dev/api/gemini', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer test-firebase-id-token' }),
      cache: 'no-store',
    }))
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(requestBody.prompt).toContain('Xin chào')
    expect(requestBody.maxOutputTokens).toBeGreaterThanOrEqual(1024)
  })

  it('sends verified app facts and no-database-write instructions to Gemini', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: 'Doanh thu đã được ứng dụng xác minh.' }) })
    vi.stubGlobal('fetch', fetchMock)
    await askGeminiAdviser('Tóm tắt tình hình', 'SAFE_CONTEXT: doanh thu thuần 1000000', '', '')
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(requestBody.prompt).toContain('SAFE_CONTEXT: doanh thu thuần 1000000')
    expect(requestBody.prompt).toContain('ENA có thể thực hiện thao tác salon')
    expect(requestBody.prompt).toContain('không được truy cập DB trực tiếp')
    expect(requestBody.prompt).toContain('Không trả lời chung chung rằng ENA không có quyền ghi')
  })

  it('passes approved salon inventory context into ENA conversation prompts', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: 'Trong kho có dầu gội.' }) })
    vi.stubGlobal('fetch', fetchMock)
    await askGeminiConversation('Trong kho còn gì?', 'owner', '', 'SẢN PHẨM: Dầu gội còn 12 chai')
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(requestBody.prompt).toContain('SẢN PHẨM: Dầu gội còn 12 chai')
    expect(requestBody.prompt).toContain('THỜI GIAN THAM KHẢO TỪ ĐỒNG HỒ THIẾT BỊ')
    expect(requestBody.prompt).toContain('không nói ENA không có quyền đọc dữ liệu')
  })

  it('describes the Worker secret without exposing a client-side API key', () => {
    const status = getGeminiConfigurationStatus()
    expect(status.provider).toContain('Gemini Developer API')
    expect(status.provider).toContain('Cloudflare Worker')
    expect(status.keyStorage).toContain('Cloudflare Worker')
    expect(status.keyStorage).not.toContain('VITE_')
    expect(status.model).toBe('gemini-3.5-flash-lite')
    expect(status.workerConfigured).toBe(true)
    expect(typeof status.expectedProject).toBe('boolean')
    expect(typeof status.firebaseProjectId).toBe('string')
  })

  it('redacts key-like values from errors', () => {
    const detail = getGeminiErrorDetails(new Error('request failed token=very-secret-value&retry=1'))
    expect(detail).not.toContain('very-secret-value')
    expect(detail).toContain('token=[REDACTED]')
  })

  it('preserves timeout codes', () => {
    expect(getGeminiErrorDetails(new Error('GEMINI_TIMEOUT'))).toContain('GEMINI_TIMEOUT')
  })
})
