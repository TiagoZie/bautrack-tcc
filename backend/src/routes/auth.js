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

authRouter.post('/worker-qr-login', authenticationLimiter, async (req, res, next) => {
  try {
    const { code } = req.body

    if (!code) {
      return res.status(400).json({
        error: 'QR code obrigatório.'
      })
    }


    const result = await query(
      `
      SELECT
        workers.id,
        workers.name,
        workers.worker_type,
        worker_qr_codes.code
      FROM worker_qr_codes

      JOIN workers
        ON workers.id = worker_qr_codes.worker_id

      WHERE worker_qr_codes.code=$1
      AND worker_qr_codes.revoked_at IS NULL
      `,
      [
        code.trim().toUpperCase()
      ]
    )


    const worker = result.rows[0]


    if (!worker) {
      return res.status(401).json({
        error: 'QR inválido.'
      })
    }

    const session = await query(
      `INSERT INTO worker_sessions (worker_id, worker_name)
       VALUES ($1, $2) RETURNING id`,
      [worker.id, worker.name],
    )


    return res.json({
      token: signWorkerToken({
        sessionId: session.rows[0].id,
        workerId: worker.id,
        name: worker.name,
        workerType: worker.worker_type
      }),

      worker: {
        id: worker.id,
        name: worker.name,
        workerType: worker.worker_type
      }
    })


  } catch (error) {
    return next(error)
  }
})
