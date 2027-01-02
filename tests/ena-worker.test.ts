import { afterEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from '../workers/ena-gemini/src/index'

afterEach(() => vi.unstubAllGlobals())

function firebaseToken(uid = 'owner-uid') {
  const claims = {
    aud: 'salonquyen-f21fa',
    iss: 'https://securetoken.google.com/salonquyen-f21fa',
    sub: uid,
    exp: Math.floor(Date.now() / 1000) + 3600,
  }
  const payload = btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
  return 'header.' + payload + '.signature'
}

const env: Env = {
  FIREBASE_PROJECT_ID: 'salonquyen-f21fa',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  GEMINI_API_KEY: 'test-only-secret',
  ALLOWED_ORIGINS: 'https://salon-toc-quyen.pages.dev',
}

function ownerMembership(role = 'owner') {
  return new Response(JSON.stringify({
    fields: {
      uid: { stringValue: 'owner-uid' },
      salonId: { stringValue: 'salon-123' },
      role: { stringValue: role },
      status: { stringValue: 'active' },
    },
  }), { status: 200 })
}

describe('ENA Cloudflare Worker', () => {
  it('rejects unapproved browser origins', async () => {
    const response = await worker.fetch(new Request('https://worker.example/api/gemini/status', {
      headers: { Origin: 'https://attacker.example' },
    }), env)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'CORS_ORIGIN_NOT_ALLOWED' })
  })

  it('handles CORS preflight for an approved app origin', async () => {
    const response = await worker.fetch(new Request('https://worker.example/api/gemini', {
      method: 'OPTIONS',
      headers: { Origin: 'https://salon-toc-quyen.pages.dev' },
    }), env)
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization')
  })

  it('provides an uncached server timestamp to approved app origins', async () => {
    const response = await worker.fetch(new Request('https://worker.example/api/time', {
      headers: { Origin: 'https://salon-toc-quyen.pages.dev' },
    }), env)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const payload = await response.json() as { iso: string; epochMs: number; timeZone: string }
    expect(Number.isFinite(Date.parse(payload.iso))).toBe(true)
    expect(Math.abs(Date.parse(payload.iso) - payload.epochMs)).toBeLessThan(1000)
    expect(payload.timeZone).toBe('UTC')
  })

  it('requires a Firebase ID token before querying Firestore or Gemini', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const response = await worker.fetch(new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: { Origin: 'https://salon-toc-quyen.pages.dev', 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Xin chào' }),
    }), env)
    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('allows an active Owner membership and returns Gemini text without storing it', async () => {
    const token = firebaseToken()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ownerMembership())
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Xin chào anh.' }] } }],
      }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const response = await worker.fetch(new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: {
        Origin: 'https://salon-toc-quyen.pages.dev',
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Xin chào', temperature: 0.2, maxOutputTokens: 512 }),
    }), env)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ text: 'Xin chào anh.' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer ' + token)
    expect(String(fetchMock.mock.calls[1][0])).toContain('generativelanguage.googleapis.com')
    expect(String(fetchMock.mock.calls[1][0])).toContain('test-only-secret')
  })

  it('rejects Employee memberships before contacting Gemini', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ownerMembership('employee'))
    vi.stubGlobal('fetch', fetchMock)
    const response = await worker.fetch(new Request('https://worker.example/api/gemini', {
      method: 'POST',
      headers: {
        Origin: 'https://salon-toc-quyen.pages.dev',
        Authorization: 'Bearer ' + firebaseToken(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Đọc dữ liệu salon' }),
    }), env)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'ENA_OWNER_REQUIRED' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
