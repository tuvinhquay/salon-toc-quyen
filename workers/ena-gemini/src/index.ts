export interface Env {
  FIREBASE_PROJECT_ID: string
  GEMINI_MODEL?: string
  ALLOWED_ORIGINS?: string
  GEMINI_API_KEY: string
  GEMINI_RELAY_URL?: string
  GEMINI_RELAY_SECRET?: string
}

type FirebaseClaims = { aud?: string; iss?: string; sub?: string; exp?: number }
type GeminiBody = { prompt?: unknown; temperature?: unknown; maxOutputTokens?: unknown }

const requestBuckets = new Map<string, { startedAt: number; count: number }>()
const DEFAULT_ORIGINS = [
  'https://salon-toc-quyen.pages.dev',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
  'https://localhost',
  'http://127.0.0.1',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
]

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  })
}

function allowedOrigin(origin: string | null, env: Env): string | null {
  if (!origin) return null
  const configured = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(',')).split(',').map(value => value.trim()).filter(Boolean)
  return configured.includes(origin) ? origin : null
}

function corsHeaders(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  }
}

function decodeClaims(token: string): FirebaseClaims | null {
  try {
    const segment = token.split('.')[1]
    if (!segment) return null
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(padded), char => char.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes)) as FirebaseClaims
  } catch {
    return null
  }
}

/**
 * The decoded JWT is only used to identify the membership path. Firestore
 * validates the Firebase ID token signature and applies the user's rules.
 * This Worker never trusts client-supplied salon IDs or role fields.
 */
async function verifyOwnerToken(request: Request, env: Env): Promise<{ uid: string } | Response> {
  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token) return json({ error: 'ENA_AUTH_REQUIRED' }, 401)

  const claims = decodeClaims(token)
  const now = Math.floor(Date.now() / 1000)
  if (!claims?.sub || claims.aud !== env.FIREBASE_PROJECT_ID ||
      claims.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID ||
      !claims.exp || claims.exp <= now) {
    return json({ error: 'ENA_AUTH_INVALID' }, 401)
  }

  const membershipUrl = 'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(env.FIREBASE_PROJECT_ID) +
    '/databases/(default)/documents/memberships/' + encodeURIComponent(claims.sub)
  let membershipResponse: Response
  try {
    membershipResponse = await fetch(membershipUrl, {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    })
  } catch {
    return json({ error: 'ENA_MEMBERSHIP_CHECK_UNAVAILABLE' }, 503)
  }
  if (membershipResponse.status === 401) return json({ error: 'ENA_AUTH_INVALID' }, 401)
  if (membershipResponse.status === 403 || membershipResponse.status === 404) return json({ error: 'ENA_OWNER_REQUIRED' }, 403)
  if (!membershipResponse.ok) return json({ error: 'ENA_MEMBERSHIP_CHECK_UNAVAILABLE' }, 503)

  const membership = await membershipResponse.json() as {
    fields?: {
      uid?: { stringValue?: string }
      role?: { stringValue?: string }
      status?: { stringValue?: string }
      salonId?: { stringValue?: string }
    }
  }
  const fields = membership.fields || {}
  if ((fields.uid?.stringValue && fields.uid.stringValue !== claims.sub) ||
      !fields.salonId?.stringValue || fields.role?.stringValue !== 'owner' || fields.status?.stringValue !== 'active') {
    return json({ error: 'ENA_OWNER_REQUIRED' }, 403)
  }
  return { uid: claims.sub }
}

function consumeRateLimit(uid: string): boolean {
  const now = Date.now()
  const bucket = requestBuckets.get(uid)
  if (!bucket || now - bucket.startedAt >= 60_000) {
    requestBuckets.set(uid, { startedAt: now, count: 1 })
    return true
  }
  if (bucket.count >= 30) return false
  bucket.count += 1
  return true
}

async function handleGemini(request: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_WORKER_SECRET_MISSING' }, 503)
  const identity = await verifyOwnerToken(request, env)
  if (identity instanceof Response) return identity
  if (!consumeRateLimit(identity.uid)) return json({ error: 'GEMINI_RATE_LIMIT' }, 429)

  let body: GeminiBody
  try {
    const raw = await request.text()
    if (raw.length > 16_384) return json({ error: 'GEMINI_REQUEST_TOO_LARGE' }, 413)
    body = JSON.parse(raw) as GeminiBody
  } catch {
    return json({ error: 'GEMINI_INVALID_JSON' }, 400)
  }
  if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 12_000) {
    return json({ error: 'GEMINI_INVALID_PROMPT' }, 400)
  }

  if (env.GEMINI_RELAY_URL && env.GEMINI_RELAY_SECRET) {
    let relayResponse: Response
    try {
      const relayUrl = new URL('/api/gemini', env.GEMINI_RELAY_URL)
      if (relayUrl.protocol !== 'https:') return json({ error: 'GEMINI_RELAY_HTTPS_REQUIRED' }, 503)
      relayResponse = await fetch(relayUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ENA-Relay-Secret': env.GEMINI_RELAY_SECRET,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      return json({ error: 'GEMINI_RELAY_UNAVAILABLE' }, 502)
    }
    const relayPayload = await relayResponse.json().catch(() => null) as { text?: string; error?: string } | null
    if (!relayResponse.ok) {
      return json({ error: relayPayload?.error || 'GEMINI_RELAY_UPSTREAM_ERROR' }, relayResponse.status)
    }
    if (typeof relayPayload?.text !== 'string' || !relayPayload.text.trim()) {
      return json({ error: 'GEMINI_RELAY_EMPTY_RESPONSE' }, 502)
    }
    return json({ text: relayPayload.text })
  }

  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  const temperature = typeof body.temperature === 'number' ? Math.max(0, Math.min(1, body.temperature)) : 0.4
  const maxOutputTokens = typeof body.maxOutputTokens === 'number'
    ? Math.max(256, Math.min(4096, Math.floor(body.maxOutputTokens))) : 2048
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(env.GEMINI_API_KEY)
  const requestBody = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: body.prompt }] }],
    generationConfig: { temperature, maxOutputTokens, thinkingConfig: { thinkingLevel: 'LOW' } },
  })

  let upstream: Response | undefined
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody,
        signal: AbortSignal.timeout(18_000),
      })
      if (![500, 502, 503, 504].includes(upstream.status) || attempt === 2) break
      await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)))
    }
  } catch {
    return json({ error: 'GEMINI_UPSTREAM_UNAVAILABLE' }, 502)
  }
  if (!upstream) return json({ error: 'GEMINI_UPSTREAM_UNAVAILABLE' }, 502)

  const payload = await upstream.json().catch(() => null) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
    promptFeedback?: { blockReason?: string }
    error?: { status?: string; code?: number; message?: string }
  } | null
  if (!upstream.ok) {
    const status = upstream.status === 429 ? 429 : upstream.status === 503 ? 503 : 502
    const upstreamMessage = (payload?.error?.message || '').toLowerCase()
    const preconditionReason = upstreamMessage.includes('billing')
      ? 'BILLING_REQUIRED'
      : upstreamMessage.includes('location') && (upstreamMessage.includes('supported') || upstreamMessage.includes('country'))
        ? 'LOCATION_UNSUPPORTED'
        : upstreamMessage.includes('not enabled') || upstreamMessage.includes('has not been used')
          ? 'API_NOT_ENABLED'
          : upstreamMessage.includes('allowlist') || upstreamMessage.includes('allow list') || upstreamMessage.includes('not allow')
            ? 'MODEL_ACCESS_RESTRICTED'
            : 'PRECONDITION_UNSPECIFIED'
    const diagnostic = upstream.status === 400
      ? 'GEMINI_UPSTREAM_ERROR_HTTP_400_' + (payload?.error?.status || 'INVALID_ARGUMENT') +
        ((payload?.error?.status || '').toUpperCase() === 'FAILED_PRECONDITION' ? '_' + preconditionReason : '')
      : upstream.status === 401 || upstream.status === 403
        ? 'GEMINI_API_KEY_REJECTED'
        : upstream.status === 404
          ? 'GEMINI_MODEL_NOT_FOUND'
          : upstream.status === 429
            ? 'GEMINI_QUOTA_OR_RATE_LIMIT'
            : upstream.status === 503
              ? 'GEMINI_SERVICE_UNAVAILABLE'
              : 'GEMINI_UPSTREAM_ERROR_HTTP_' + upstream.status + '_' + (payload?.error?.status || 'UNKNOWN')
    return json({ error: diagnostic }, status)
  }

  const text = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim() || ''
  if (!text) {
    const reason = payload?.promptFeedback?.blockReason
    const finish = payload?.candidates?.[0]?.finishReason
    return json({ error: reason ? 'GEMINI_PROMPT_BLOCKED:' + reason : 'GEMINI_NO_TEXT:' + (finish || 'UNKNOWN') }, 502)
  }
  return json({ text })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin')
    const acceptedOrigin = allowedOrigin(origin, env)
    if (!acceptedOrigin) return json({ error: 'CORS_ORIGIN_NOT_ALLOWED' }, 403)
    const headers = corsHeaders(acceptedOrigin)
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (url.pathname === '/api/time' && request.method === 'GET') {
      const now = new Date()
      return json({ iso: now.toISOString(), epochMs: now.getTime(), timeZone: 'UTC' }, 200, headers)
    }
    if (url.pathname === '/api/gemini/status' && request.method === 'GET') {
      return json({ configured: Boolean(env.GEMINI_API_KEY), model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite', provider: env.GEMINI_RELAY_URL && env.GEMINI_RELAY_SECRET ? 'Cloudflare Worker + Regional Relay' : 'Cloudflare Worker' }, 200, headers)
    }
    if (url.pathname !== '/api/gemini') return json({ error: 'NOT_FOUND' }, 404, headers)
    if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405, headers)

    const response = await handleGemini(request, env)
    const responseHeaders = new Headers(response.headers)
    for (const [key, value] of Object.entries(headers)) responseHeaders.set(key, value)
    return new Response(response.body, { status: response.status, headers: responseHeaders })
  },
}
