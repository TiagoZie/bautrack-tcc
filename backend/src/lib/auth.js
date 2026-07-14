import jwt from 'jsonwebtoken'

const jwtSecret = process.env.JWT_SECRET 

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
    { expiresIn: '8h' },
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
    { expiresIn: '12h' },
  )
}

export function requireUser(req, res, next) {
  const token = getBearerToken(req)

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' })
  }

  try {
    const payload = jwt.verify(token, jwtSecret)

    if (payload.type !== 'user') {
      return res.status(403).json({ error: 'User token required.' })
    }

    req.user = {
      id: payload.sub,
      role: payload.role,
    }
    return next()
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' })
  }
}

export function requireWorker(req, res, next) {
  const token = getBearerToken(req)

  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' })
  }

  try {
    const payload = jwt.verify(token, jwtSecret)

    if (payload.type !== 'worker') {
      return res.status(403).json({ error: 'Worker token required.' })
    }

    req.worker = {
      id: payload.sub,
      workId: payload.workId,
    }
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
