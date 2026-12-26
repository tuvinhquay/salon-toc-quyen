import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'

function json(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

function sameSecret(received, expected) {
  if (!received || !expected) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function classifyGoogleError(status, googleStatus, message = '') {
  const lower = message.toLowerCase()
  if (status === 400 && googleStatus === 'FAILED_PRECONDITION') {
    if (lower.includes('location') && (lower.includes('supported') || lower.includes('country'))) {
      return 'GEMINI_UPSTREAM_ERROR_HTTP_400_FAILED_PRECONDITION_LOCATION_UNSUPPORTED'
    }
    if (lower.includes('billing')) return 'GEMINI_UPSTREAM_ERROR_HTTP_400_FAILED_PRECONDITION_BILLING_REQUIRED'
    if (lower.includes('not enabled') || lower.includes('has not been used')) {
      return 'GEMINI_UPSTREAM_ERROR_HTTP_400_FAILED_PRECONDITION_API_NOT_ENABLED'
    }
    return 'GEMINI_UPSTREAM_ERROR_HTTP_400_FAILED_PRECONDITION'
  }
  if (status === 400) return 'GEMINI_UPSTREAM_ERROR_HTTP_400_' + (googleStatus || 'INVALID_ARGUMENT')
  if (status === 401 || status === 403) return 'GEMINI_API_KEY_REJECTED'
  if (status === 404) return 'GEMINI_MODEL_NOT_FOUND'
  if (status === 429) return 'GEMINI_QUOTA_OR_RATE_LIMIT'
  if (status === 503) return 'GEMINI_SERVICE_UNAVAILABLE'
  return 'GEMINI_UPSTREAM_ERROR_HTTP_' + status
}

export function createHandler(env, fetchImpl = globalThis.fetch) {
  return async (req, res) => {
    const url = new globalThis.URL(req.url || '/', 'http://localhost')
    if (req.method === 'GET' && url.pathname === '/health') {
      return json(res, 200, { ok: true, service: 'ena-gemini-regional-relay' })
    }
    if (req.method !== 'POST' || url.pathname !== '/api/gemini') {
      return json(res, 404, { error: 'NOT_FOUND' })
    }
    if (!sameSecret(req.headers['x-ena-relay-secret'], env.ENA_RELAY_SHARED_SECRET)) {
      return json(res, 401, { error: 'ENA_RELAY_UNAUTHORIZED' })
    }
    if (!env.GEMINI_API_KEY) return json(res, 503, { error: 'GEMINI_RELAY_SECRET_MISSING' })

    let raw = ''
    try {
      for await (const chunk of req) {
        raw += chunk
        if (Buffer.byteLength(raw) > 16_384) return json(res, 413, { error: 'GEMINI_REQUEST_TOO_LARGE' })
      }
    } catch {
      return json(res, 400, { error: 'GEMINI_INVALID_JSON' })
    }

    let body
    try {
      body = JSON.parse(raw)
    } catch {
      return json(res, 400, { error: 'GEMINI_INVALID_JSON' })
    }
    if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 12_000) {
      return json(res, 400, { error: 'GEMINI_INVALID_PROMPT' })
    }

    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const temperature = typeof body.temperature === 'number' ? Math.max(0, Math.min(1, body.temperature)) : 0.4
    const maxOutputTokens = typeof body.maxOutputTokens === 'number'
      ? Math.max(256, Math.min(4096, Math.floor(body.maxOutputTokens))) : 2048
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY)

    let upstream
    try {
      upstream = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: body.prompt }] }],
          generationConfig: { temperature, maxOutputTokens, thinkingConfig: { thinkingLevel: 'LOW' } },
        }),
        signal: globalThis.AbortSignal.timeout(25_000),
      })
    } catch {
      return json(res, 502, { error: 'GEMINI_UPSTREAM_UNAVAILABLE' })
    }

    const payload = await upstream.json().catch(() => null)
    if (!upstream.ok) {
      const diagnostic = classifyGoogleError(
        upstream.status,
        payload?.error?.status,
        payload?.error?.message || '',
      )
      const mappedStatus = upstream.status === 429 ? 429 : upstream.status === 503 ? 503 : 502
      return json(res, mappedStatus, { error: diagnostic })
    }

    const answer = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim()
    if (!answer) {
      const reason = payload?.promptFeedback?.blockReason
      const finish = payload?.candidates?.[0]?.finishReason
      return json(res, 502, { error: reason ? 'GEMINI_PROMPT_BLOCKED:' + reason : 'GEMINI_NO_TEXT:' + (finish || 'UNKNOWN') })
    }
    return json(res, 200, { text: answer })
  }
}
