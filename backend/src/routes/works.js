import { Router } from 'express'
import { query } from '../db/pool.js'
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
    }

    const result = await query(
      `
        SELECT
          works.id,
          works.name,
          works.address,
          works.stage,
          works.progress,
          works.deadline,
          works.budget_cents,
          works.created_at,
          users.name AS manager_name
        FROM works
        LEFT JOIN users ON users.id = works.manager_id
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
    const { name, address, managerId, stage, progress, deadline, budgetCents } = req.body

    if (!name) {
      return res.status(400).json({ error: 'Work name is required.' })
    }

    const result = await query(
      `
        INSERT INTO works (name, address, manager_id, stage, progress, deadline, budget_cents)
        VALUES ($1, $2, $3, COALESCE($4, 'planejamento'), COALESCE($5, 0), $6, COALESCE($7, 0))
        RETURNING *
      `,
      [name, address || null, managerId || null, stage || null, progress ?? null, deadline || null, budgetCents ?? null],
    )

    return res.status(201).json({ work: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})
