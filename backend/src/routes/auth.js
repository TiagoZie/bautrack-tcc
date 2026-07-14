import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { query } from '../db/pool.js'
import { signUserToken, signWorkerToken } from '../lib/auth.js'
import { authenticationLimiter } from '../lib/rateLimit.js'

export const authRouter = Router()

authRouter.post('/login', authenticationLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' })
    }

    const result = await query(
      'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
      [email.toLowerCase()],
    )

    const user = result.rows[0]
    const passwordMatches = user && !['mason', 'helper'].includes(user.role)
      ? await bcrypt.compare(password, user.password_hash)
      : false

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid credentials.' })
    }

    return res.json({
      token: signUserToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    return next(error)
  }
})

authRouter.post('/worker-entry', authenticationLimiter, async (req, res, next) => {
  try {
    const { code, workerName } = req.body

    if (!code || !workerName) {
      return res.status(400).json({ error: 'Code and worker name are required.' })
    }

    const accessCode = await query(
      `
        SELECT
          crew_access_codes.id,
          crew_access_codes.work_id,
          crew_access_codes.crew_label,
          works.name AS work_name
        FROM crew_access_codes
        JOIN works ON works.id = crew_access_codes.work_id
        WHERE crew_access_codes.code = $1
          AND crew_access_codes.revoked_at IS NULL
          AND crew_access_codes.expires_at > now()
      `,
      [code.trim().toUpperCase()],
    )

    if (!accessCode.rows[0]) {
      return res.status(404).json({ error: 'Invalid or expired crew code.' })
    }

    const session = await query(
      `
        INSERT INTO worker_sessions (access_code_id, worker_name)
        VALUES ($1, $2)
        RETURNING id
      `,
      [accessCode.rows[0].id, workerName],
    )

    await query('UPDATE crew_access_codes SET used_at = now() WHERE id = $1', [
      accessCode.rows[0].id,
    ])

    const workerSession = {
      id: session.rows[0].id,
      work_id: accessCode.rows[0].work_id,
    }

    return res.status(201).json({
      token: signWorkerToken(workerSession),
      worker: {
        id: workerSession.id,
        name: workerName,
        crewLabel: accessCode.rows[0].crew_label,
        workId: accessCode.rows[0].work_id,
        workName: accessCode.rows[0].work_name,
      },
    })
  } catch (error) {
    return next(error)
  }
})

// QR readers send the code text to this endpoint. Only registered pedreiros
// have a code; helpers are intentionally not given system access.
authRouter.post('/mason-qr-login', authenticationLimiter, async (req, res, next) => {
  try {
    const { code } = req.body

    if (!code) {
      return res.status(400).json({ error: 'QR code is required.' })
    }

    const result = await query(
      `SELECT users.id, users.name, users.email, users.role
       FROM mason_qr_codes
       JOIN users ON users.id = mason_qr_codes.user_id
       WHERE mason_qr_codes.code = $1
         AND mason_qr_codes.revoked_at IS NULL
         AND users.role IN ('mason', 'helper')`,
      [code.trim().toUpperCase()],
    )
    const user = result.rows[0]

    if (!user) {
      return res.status(401).json({ error: 'Invalid team QR code.' })
    }

    return res.json({
      token: signUserToken(user),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    })
  } catch (error) {
    return next(error)
  }
})
