import bcrypt from 'bcryptjs'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'
import { createAccessCode } from '../lib/codes.js'

export const usersRouter = Router()

usersRouter.use(requireUser)

usersRouter.get('/me', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = $1',
      [req.user.id],
    )

    return res.json({ user: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})

usersRouter.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body

    if (!name || !role) {
      return res.status(400).json({ error: 'Name and role are required.' })
    }

    if (!['admin', 'site_manager', 'mason', 'helper'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role.' })
    }

    if (!['mason', 'helper'].includes(role) && (!email || !password)) {
      return res.status(400).json({ error: 'Email and password are required for this role.' })
    }

    // O pedreiro-chefe só usa QR. Mantemos credenciais internas aleatórias para
    // compatibilidade com a tabela de usuários, sem expô-las nem permitir login.
    const internalEmail = ['mason', 'helper'].includes(role)
      ? `qr-${randomUUID()}@bautrack.local`
      : email.toLowerCase()
    const passwordHash = await bcrypt.hash(password || randomUUID(), 12)
    const result = await query(
      `
        INSERT INTO users (name, email, password_hash, role)
        VALUES ($1, $2, $3, $4)
        RETURNING id, name, email, role, created_at
      `,
      [name, internalEmail, passwordHash, role],
    )

    const user = result.rows[0]
    let qrAccessCode = null

    if (['mason', 'helper'].includes(role)) {
      const qrResult = await query(
        `INSERT INTO mason_qr_codes (code, user_id, created_by)
         VALUES ($1, $2, $3)
         RETURNING code`,
        [createAccessCode(), user.id, req.user.id],
      )
      qrAccessCode = qrResult.rows[0].code
    }

    return res.status(201).json({ user, qrAccessCode })
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Email already exists.' })
    }

    return next(error)
  }
})

usersRouter.get('/', requireRole('admin'), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT users.id, users.name, users.email, users.role, users.created_at,
              mason_qr_codes.code AS qr_access_code
       FROM users
       LEFT JOIN mason_qr_codes ON mason_qr_codes.user_id = users.id
         AND mason_qr_codes.revoked_at IS NULL
       ORDER BY users.created_at DESC`,
    )

    return res.json({ users: result.rows })
  } catch (error) {
    return next(error)
  }
})

usersRouter.delete('/:userId', requireRole('admin'), async (req, res, next) => {
  try {
    if (req.params.userId === req.user.id) {
      return res.status(400).json({ error: 'Você não pode excluir sua própria conta.' })
    }
    const result = await query(
      'DELETE FROM users WHERE id = $1 RETURNING id, name, role',
      [req.params.userId],
    )
    if (!result.rows[0]) return res.status(404).json({ error: 'Usuário não encontrado.' })
    return res.json({ deletedUser: result.rows[0] })
  } catch (error) { return next(error) }
})
