import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'

export const expensesRouter = Router()

expensesRouter.use(requireUser)

async function canAccessWork(user, workId) {
  const result = await query(
    user.role === 'admin'
      ? 'SELECT id FROM works WHERE id = $1'
      : 'SELECT id FROM works WHERE id = $1 AND manager_id = $2',
    user.role === 'admin' ? [workId] : [workId, user.id],
  )
  return Boolean(result.rows[0])
}

expensesRouter.get('/', async (req, res, next) => {
  try {
    const params = []
    let where = ''
    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      where = 'WHERE works.manager_id = $1'
    } else if (['mason', 'helper'].includes(req.user.role)) {
      return res.json({ expenses: [] })
    }
    const result = await query(
      `SELECT expenses.id, expenses.work_id, expenses.description, expenses.category,
              expenses.amount_cents, expenses.spent_at, expenses.created_at
       FROM expenses JOIN works ON works.id = expenses.work_id
       ${where} ORDER BY expenses.spent_at DESC, expenses.created_at DESC`,
      params,
    )
    return res.json({ expenses: result.rows })
  } catch (error) { return next(error) }
})

expensesRouter.post('/', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const { workId, description, category = 'outros', amountCents, spentAt } = req.body
    if (!workId || !description || !Number.isFinite(Number(amountCents)) || Number(amountCents) < 0) {
      return res.status(400).json({ error: 'Obra, descrição e valor válido são obrigatórios.' })
    }
    if (spentAt && spentAt < new Date().toISOString().slice(0, 10)) {
      return res.status(400).json({ error: 'A data do gasto não pode estar no passado.' })
    }
    if (!(await canAccessWork(req.user, workId))) {
      return res.status(403).json({ error: 'Você não tem acesso a esta obra.' })
    }
    const result = await query(
      `INSERT INTO expenses (work_id, description, category, amount_cents, spent_at, created_by)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_DATE), $6)
       RETURNING id, work_id, description, category, amount_cents, spent_at, created_at`,
      [workId, description.trim(), category, Math.round(Number(amountCents)), spentAt || null, req.user.id],
    )
    return res.status(201).json({ expense: result.rows[0] })
  } catch (error) { return next(error) }
})
