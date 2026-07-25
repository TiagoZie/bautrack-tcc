import { Router } from 'express'
import { pool, query } from '../db/pool.js'
import { requireUser, requireRole } from '../lib/auth.js'
import { createAccessCode } from '../lib/codes.js'
import { encryptPhone, normalizePhone, phoneFingerprint } from '../lib/workerPhone.js'

export const workersRouter = Router()
workersRouter.use(requireUser)

workersRouter.get('/', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const params = req.user.role === 'site_manager' ? [req.user.id] : []
    const where = req.user.role === 'site_manager'
      ? `WHERE workers.created_by = $1 OR EXISTS (
          SELECT 1 FROM team_members tm
          JOIN work_teams wt ON wt.team_id = tm.team_id
          JOIN works ON works.id = wt.work_id
          WHERE tm.worker_id = workers.id AND works.manager_id = $1
        )`
      : ''
    const result = await query(
      `SELECT workers.id, workers.name, workers.worker_type, workers.phone_last4,
              workers.whatsapp_enabled, workers.created_at,
              ARRAY_REMOVE(ARRAY_AGG(teams.name), NULL) AS team_names
       FROM workers
       LEFT JOIN team_members ON team_members.worker_id = workers.id
       LEFT JOIN teams ON teams.id = team_members.team_id
       ${where}
       GROUP BY workers.id
       ORDER BY workers.name`,
      params,
    )
    return res.json({ workers: result.rows })
  } catch (error) { return next(error) }
})

workersRouter.post('/', requireRole('admin', 'site_manager'), async (req, res, next) => {
  const client = await pool.connect()
  try {
    const { name, workerType, phone, teamIds = [] } = req.body
    if (!name?.trim() || !['mason', 'helper'].includes(workerType)) {
      return res.status(400).json({ error: 'Nome e tipo de trabalhador válidos são obrigatórios.' })
    }
    const normalizedPhone = normalizePhone(phone)
    if (!Array.isArray(teamIds)) return res.status(400).json({ error: 'Equipes inválidas.' })
    const uniqueTeamIds = [...new Set(teamIds)]

    await client.query('BEGIN')
    if (uniqueTeamIds.length) {
      const teams = await client.query(
        req.user.role === 'admin'
          ? 'SELECT id FROM teams WHERE id = ANY($1::uuid[])'
          : 'SELECT id FROM teams WHERE id = ANY($1::uuid[]) AND created_by = $2',
        req.user.role === 'admin' ? [uniqueTeamIds] : [uniqueTeamIds, req.user.id],
      )
      if (teams.rowCount !== uniqueTeamIds.length) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'Uma ou mais equipes não existem.' })
      }
    }
    const workerResult = await client.query(
      `INSERT INTO workers (name, worker_type, phone_encrypted, phone_hash, phone_last4, whatsapp_enabled, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, worker_type, phone_last4, whatsapp_enabled, created_at`,
      [name.trim(), workerType, encryptPhone(normalizedPhone), phoneFingerprint(normalizedPhone), normalizedPhone.slice(-4), workerType === 'mason', req.user.id],
    )
    const worker = workerResult.rows[0]
    for (const teamId of uniqueTeamIds) {
      await client.query('INSERT INTO team_members (team_id, worker_id) VALUES ($1, $2)', [teamId, worker.id])
    }
    const qr = await client.query(
      'INSERT INTO worker_qr_codes (code, worker_id, created_by) VALUES ($1, $2, $3) RETURNING code',
      [createAccessCode(), worker.id, req.user.id],
    )
    await client.query('COMMIT')
    return res.status(201).json({ worker, qrCode: qr.rows[0].code })
  } catch (error) {
    await client.query('ROLLBACK')
    if (error.code === '23505') return res.status(409).json({ error: 'Este número já está cadastrado.' })
    return next(error)
  } finally { client.release() }
})

workersRouter.delete('/:workerId', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const result = await query(
      req.user.role === 'admin'
        ? 'DELETE FROM workers WHERE id = $1 RETURNING id, name'
        : 'DELETE FROM workers WHERE id = $1 AND created_by = $2 RETURNING id, name',
      req.user.role === 'admin' ? [req.params.workerId] : [req.params.workerId, req.user.id],
    )
    if (!result.rows[0]) return res.status(404).json({ error: 'Trabalhador não encontrado.' })
    return res.json({ deletedWorker: result.rows[0] })
  } catch (error) { return next(error) }
})
