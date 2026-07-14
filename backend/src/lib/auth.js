import jwt from 'jsonwebtoken'
import { query } from '../db/pool.js'

const jwtSecret = process.env.JWT_SECRET
const jwtOptions = { issuer: 'bautrack-api', audience: 'bautrack-client' }

if (!jwtSecret) {
  throw new Error('JWT_SECRET environment variable is required.')
}

export function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      type: 'user',
    },
    jwtSecret,
    { ...jwtOptions, expiresIn: '8h' },
  )
}

export function signWorkerToken(session) {
  return jwt.sign(
    {
      sub: session.id,
      workId: session.work_id,
      type: 'worker',
    },
    jwtSecret,
    { ...jwtOptions, expiresIn: '12h' },
  )
}

export async function requireUser(req, res, next) {
  const token = getBearerToken(req)

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' })
  }

  try {
    const payload = jwt.verify(token, jwtSecret, jwtOptions)

    if (payload.type !== 'user') {
      return res.status(403).json({ error: 'User token required.' })
    }

    const result = await query('SELECT id, role FROM users WHERE id = $1', [payload.sub])
    const user = result.rows[0]

    if (!user) {
      return res.status(401).json({ error: 'User session is no longer valid.' })
    }

    req.user = user
    return next()
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' })
  }
}

export async function requireWorker(req, res, next) {
  const token = getBearerToken(req)

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' })
  }

  try {
    const payload = jwt.verify(token, jwtSecret, jwtOptions)

    if (payload.type !== 'worker') {
      return res.status(403).json({ error: 'Worker token required.' })
    }

    const result = await query(
      `SELECT worker_sessions.id, crew_access_codes.work_id
       FROM worker_sessions
       JOIN crew_access_codes ON crew_access_codes.id = worker_sessions.access_code_id
       WHERE worker_sessions.id = $1
         AND crew_access_codes.work_id = $2
         AND crew_access_codes.revoked_at IS NULL
         AND crew_access_codes.expires_at > now()`,
      [payload.sub, payload.workId],
    )

    if (!result.rows[0]) {
      return res.status(401).json({ error: 'Worker session is no longer valid.' })
    }

    req.worker = { id: result.rows[0].id, workId: result.rows[0].work_id }
    return next()
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' })
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permission.' })
    }

    return next()
  }
}

function getBearerToken(req) {
  const header = req.headers.authorization || ''

  if (!header.startsWith('Bearer ')) {
    return null
  }

  return header.slice('Bearer '.length)
}
