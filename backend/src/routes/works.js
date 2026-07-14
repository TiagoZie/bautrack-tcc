import { Router } from 'express'
import { pool, query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'

export const worksRouter = Router()

worksRouter.use(requireUser)

worksRouter.get('/', async (req, res, next) => {
  try {
    const params = []
    let where = ''

    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      where = 'WHERE manager_id = $1'
    } else if (req.user.role === 'mason') {
      params.push(req.user.id)
      where = 'WHERE EXISTS (SELECT 1 FROM work_masons WHERE work_masons.work_id = works.id AND work_masons.user_id = $1)'
    } else if (req.user.role === 'helper') {
      where = 'WHERE false'
    }

    const result = await query(
      `
        SELECT
          works.id,
          works.name,
          works.address,
          works.city,
          works.stage,
          works.progress,
          works.deadline,
          works.budget_cents,
          works.helpers_count,
          works.field_masons_count,
          works.mason_monthly_salary_cents,
          works.helper_monthly_salary_cents,
          COALESCE(masons.mason_count, 0)::INTEGER AS chief_mason_count,
          works.created_at,
          users.name AS manager_name
        FROM works
        LEFT JOIN users ON users.id = works.manager_id
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS mason_count FROM work_masons WHERE work_masons.work_id = works.id
        ) masons ON true
        ${where}
        ORDER BY works.created_at DESC
      `,
      params,
    )

    return res.json({ works: result.rows })
  } catch (error) {
    return next(error)
  }
})

worksRouter.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    const {
      name, address, city, managerId, stage, progress, deadline, budgetCents,
      masonIds = [], masonCount = 0, helpersCount = 0,
      masonMonthlySalaryCents = 500000, helperMonthlySalaryCents = 160000,
    } = req.body

    if (!name) {
      return res.status(400).json({ error: 'Work name is required.' })
    }
    if (!['São João do Triunfo', 'Rio Claro do Sul', 'São Mateus do Sul'].includes(city)) {
      return res.status(400).json({ error: 'Selecione uma cidade válida.' })
    }
    if (deadline && deadline < new Date().toISOString().slice(0, 10)) {
      return res.status(400).json({ error: 'O prazo não pode estar no passado.' })
    }

    const uniqueMasonIds = [...new Set(Array.isArray(masonIds) ? masonIds : [])]
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      if (managerId) {
        const manager = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'site_manager'", [managerId])
        if (!manager.rows[0]) throw Object.assign(new Error('Invalid work director.'), { status: 400 })
      }
      if (uniqueMasonIds.length) {
        const masons = await client.query("SELECT id FROM users WHERE id = ANY($1::uuid[]) AND role = 'mason'", [uniqueMasonIds])
        if (masons.rowCount !== uniqueMasonIds.length) throw Object.assign(new Error('Invalid mason selection.'), { status: 400 })
      }
      const result = await client.query(
        `INSERT INTO works (name, address, city, manager_id, stage, progress, deadline, budget_cents, helpers_count, field_masons_count, mason_monthly_salary_cents, helper_monthly_salary_cents)
         VALUES ($1, $2, $3, $4, COALESCE($5, 'planejamento'), COALESCE($6, 0), $7, COALESCE($8, 0), $9, $10, $11, $12)
         RETURNING *`,
        [name, address || null, city, managerId || null, stage || null, progress ?? null, deadline || null, budgetCents ?? null,
          Math.max(Number(helpersCount) || 0, 0), Math.max(Number(masonCount) || 0, 0), Math.max(Number(masonMonthlySalaryCents) || 0, 0), Math.max(Number(helperMonthlySalaryCents) || 0, 0)],
      )
      for (const masonId of uniqueMasonIds) {
        await client.query('INSERT INTO work_masons (work_id, user_id) VALUES ($1, $2)', [result.rows[0].id, masonId])
      }
      const laborCostCents = Math.max(Number(masonCount) || 0, 0) * Math.max(Number(masonMonthlySalaryCents) || 0, 0)
        + Math.max(Number(helpersCount) || 0, 0) * Math.max(Number(helperMonthlySalaryCents) || 0, 0)
      if (laborCostCents > 0) {
        await client.query(
          `INSERT INTO expenses (work_id, description, category, amount_cents, created_by)
           VALUES ($1, 'Mão de obra — previsão mensal inicial', 'mao_de_obra', $2, $3)`,
          [result.rows[0].id, Math.round(laborCostCents), req.user.id],
        )
      }
      await client.query('COMMIT')
      return res.status(201).json({ work: result.rows[0] })
    } catch (error) {
      await client.query('ROLLBACK')
      if (error.status) return res.status(error.status).json({ error: error.message })
      throw error
    } finally {
      client.release()
    }
  } catch (error) {
    return next(error)
  }
})

worksRouter.get('/:workId/team', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const work = await query('SELECT id, manager_id FROM works WHERE id = $1', [req.params.workId])
    if (!work.rows[0]) return res.status(404).json({ error: 'Work not found.' })
    if (req.user.role === 'site_manager' && work.rows[0].manager_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only view your own works.' })
    }
    const result = await query(
      `SELECT users.id, users.name, users.role, mason_qr_codes.code AS qr_access_code
       FROM work_masons
       JOIN users ON users.id = work_masons.user_id
       LEFT JOIN mason_qr_codes ON mason_qr_codes.user_id = users.id AND mason_qr_codes.revoked_at IS NULL
       WHERE work_masons.work_id = $1
       ORDER BY users.name`,
      [req.params.workId],
    )
    return res.json({ members: result.rows })
  } catch (error) { return next(error) }
})

worksRouter.delete('/:workId', requireRole('admin'), async (req, res, next) => {
  try {
    const result = await query('DELETE FROM works WHERE id = $1 RETURNING id, name', [req.params.workId])
    if (!result.rows[0]) return res.status(404).json({ error: 'Obra não encontrada.' })
    return res.json({ deletedWork: result.rows[0] })
  } catch (error) { return next(error) }
})
