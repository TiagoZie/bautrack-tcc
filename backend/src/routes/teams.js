import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireUser, requireRole } from '../lib/auth.js'

export const teamsRouter = Router()

teamsRouter.use(requireUser)

teamsRouter.get('/', async (_req, res, next) => {
  try {
    const result = await query(
      `
      SELECT
        id,
        name,
        created_at
      FROM teams
      ORDER BY name
      `,
    )

    return res.json({ teams: result.rows })
  } catch (error) {
    return next(error)
  }
})

teamsRouter.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    const { name } = req.body

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Nome da equipe é obrigatório.' })
    }

    const exists = await query(
      'SELECT id FROM teams WHERE LOWER(name) = LOWER($1)',
      [name.trim()],
    )

    if (exists.rows[0]) {
      return res.status(409).json({ error: 'Já existe uma equipe com esse nome.' })
    }

    const result = await query(
      `
      INSERT INTO teams (name, created_by)
      VALUES ($1, $2)
      RETURNING *
      `,
      [name, req.user.id],
    )

    return res.status(201).json({
      team: result.rows[0],
    })
  } catch (error) {
    return next(error)
  }
})