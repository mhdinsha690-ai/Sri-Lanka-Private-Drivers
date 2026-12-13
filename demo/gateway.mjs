// DEMO ONLY. A tiny stand-in for Supabase's API on this computer:
//   /rest/v1/*  -> forwarded to a local PostgREST (the same REST layer Supabase uses)
//   /auth/v1/*  -> the few sign-in endpoints the app calls (password login, get/update user,
//                  logout, refresh, and admin create/update/delete user)
// No extra packages: Node's http + crypto only. Listens on localhost only.
import http from 'node:http'
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'

const b64url = (buf) => Buffer.from(buf).toString('base64url')

export function signJwt(payload, secret) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(payload))
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}

export function verifyJwt(token, secret) {
  const parts = String(token ?? '').split('.')
  if (parts.length !== 3) return null
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest()
  const given = Buffer.from(parts[2], 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function hashPassword(password) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 32).toString('base64')}`
}

function checkPassword(password, stored) {
  const [kind, salt, hash] = String(stored ?? '').split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const got = scryptSync(String(password ?? ''), Buffer.from(salt, 'base64'), 32)
  const want = Buffer.from(hash, 'base64')
  return got.length === want.length && timingSafeEqual(got, want)
}

/** The two API keys the app is given: JWTs for the anon and service_role database roles. */
export function demoKeys(secret) {
  const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600
  return {
    anon: signJwt({ role: 'anon', iss: 'demo', exp }, secret),
    service: signJwt({ role: 'service_role', iss: 'demo', exp }, secret),
  }
}

export function startGateway({ port, postgrestUrl, jwtSecret }) {
  const keys = demoKeys(jwtSecret)
  const target = new URL(postgrestUrl)

  async function db(fn, args) {
    const res = await fetch(`${postgrestUrl}/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Profile': 'demo_auth', Authorization: `Bearer ${keys.service}` },
      body: JSON.stringify(args),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(text)
    return text ? JSON.parse(text) : null
  }

  const toUser = (u) => ({
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: u.created_at,
    confirmed_at: u.created_at,
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: u.meta ?? {},
    identities: [],
    created_at: u.created_at,
    updated_at: u.updated_at,
    is_anonymous: false,
  })

  function session(u) {
    const now = Math.floor(Date.now() / 1000)
    const expiresIn = 3600
    const access = signJwt(
      { sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, iat: now, exp: now + expiresIn, session_id: randomUUID(), user_metadata: u.meta ?? {} },
      jwtSecret,
    )
    const refresh = signJwt({ sub: u.id, typ: 'refresh', exp: now + 30 * 24 * 3600, n: randomUUID() }, jwtSecret)
    return { access_token: access, token_type: 'bearer', expires_in: expiresIn, expires_at: now + expiresIn, refresh_token: refresh, user: toUser(u) }
  }

  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  const fail = (res, status, code, msg) => send(res, status, { code: status, error_code: code, msg, message: msg, error: code, error_description: msg })

  const readBody = (req) =>
    new Promise((resolve) => {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString()
        try {
          resolve(raw ? JSON.parse(raw) : {})
        } catch {
          resolve({})
        }
      })
    })

  const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  const isService = (req) => verifyJwt(bearer(req), jwtSecret)?.role === 'service_role'

  async function handleAuth(req, res, url) {
    const path = url.pathname.replace(/^\/auth\/v1/, '')

    if (req.method === 'POST' && path === '/token') {
      const body = await readBody(req)
      const grant = url.searchParams.get('grant_type')
      if (grant === 'password') {
        const u = body.email ? await db('find_user', { p_email: body.email }) : null
        if (!u || !checkPassword(body.password, u.hash)) return fail(res, 400, 'invalid_credentials', 'Invalid login credentials')
        return send(res, 200, session(u))
      }
      if (grant === 'refresh_token') {
        const claims = verifyJwt(body.refresh_token, jwtSecret)
        const u = claims?.typ === 'refresh' ? await db('get_user', { p_id: claims.sub }) : null
        if (!u) return fail(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token')
        return send(res, 200, session(u))
      }
      return fail(res, 400, 'unsupported_grant_type', 'Unsupported grant type')
    }

    if (path === '/user' && (req.method === 'GET' || req.method === 'PUT')) {
      const claims = verifyJwt(bearer(req), jwtSecret)
      if (!claims?.sub || claims.role !== 'authenticated') return fail(res, 401, 'bad_jwt', 'Invalid JWT')
      if (req.method === 'GET') {
        const u = await db('get_user', { p_id: claims.sub })
        return u ? send(res, 200, toUser(u)) : fail(res, 404, 'user_not_found', 'User not found')
      }
      const body = await readBody(req)
      const u = await db('update_user', {
        p_id: claims.sub,
        p_email: body.email ?? null,
        p_hash: body.password ? hashPassword(body.password) : null,
        p_meta: body.data ?? null,
      })
      return send(res, 200, toUser(u))
    }

    if (req.method === 'POST' && path === '/logout') return send(res, 204)

    const adminMatch = path.match(/^\/admin\/users(?:\/([0-9a-f-]{36}))?$/)
    if (adminMatch) {
      if (!isService(req)) return fail(res, 403, 'not_admin', 'User not allowed')
      const id = adminMatch[1]
      if (req.method === 'POST' && !id) {
        const body = await readBody(req)
        if (!body.email) return fail(res, 422, 'validation_failed', 'Email is required')
        if (await db('find_user', { p_email: body.email })) return fail(res, 422, 'email_exists', 'A user with this email address has already been registered')
        const u = await db('create_user', { p_email: body.email, p_hash: body.password ? hashPassword(body.password) : null, p_meta: body.user_metadata ?? {} })
        return send(res, 200, toUser(u))
      }
      if (req.method === 'GET' && id) {
        const u = await db('get_user', { p_id: id })
        return u ? send(res, 200, toUser(u)) : fail(res, 404, 'user_not_found', 'User not found')
      }
      if (req.method === 'PUT' && id) {
        const body = await readBody(req)
        const u = await db('update_user', {
          p_id: id,
          p_email: body.email ?? null,
          p_hash: body.password ? hashPassword(body.password) : null,
          p_meta: body.user_metadata ?? null,
        })
        return u ? send(res, 200, toUser(u)) : fail(res, 404, 'user_not_found', 'User not found')
      }
      if (req.method === 'DELETE' && id) {
        const u = await db('delete_user', { p_id: id })
        return u ? send(res, 200, toUser(u)) : fail(res, 404, 'user_not_found', 'User not found')
      }
    }

    return fail(res, 404, 'not_found', `Not available in the demo: ${req.method} ${path}`)
  }

  function proxyRest(req, res, url) {
    const headers = { ...req.headers }
    delete headers.host
    delete headers.apikey
    delete headers.connection
    if (!headers.authorization && req.headers.apikey) headers.authorization = `Bearer ${req.headers.apikey}`
    const upstream = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        method: req.method,
        path: url.pathname.replace(/^\/rest\/v1/, '') + url.search,
        headers,
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, { ...up.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range, content-location' })
        up.pipe(res)
      },
    )
    upstream.on('error', (e) => fail(res, 502, 'upstream', `Database API not reachable: ${e.message}`))
    req.pipe(upstream)
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
      })
      return res.end()
    }
    try {
      if (url.pathname.startsWith('/rest/v1')) return proxyRest(req, res, url)
      if (url.pathname.startsWith('/auth/v1')) return await handleAuth(req, res, url)
      if (url.pathname.startsWith('/storage/v1') || url.pathname.startsWith('/realtime/v1')) return fail(res, 501, 'not_in_demo', 'Not available in the demo')
      return fail(res, 404, 'not_found', 'Not found')
    } catch (e) {
      console.error('[demo gateway]', e)
      if (!res.headersSent) fail(res, 500, 'server_error', String(e?.message ?? e))
    }
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve({ server, keys }))
  })
}
