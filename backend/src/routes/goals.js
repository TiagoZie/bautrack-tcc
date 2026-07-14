import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireUser, requireWorker } from '../lib/auth.js'

export const goalsRouter = Router()

goalsRouter.get('/', requireUser, async (req, res, next) => {
  try {
    const params = []
    let where = ''

    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      where = 'WHERE works.manager_id = $1'
    } else if (req.user.role === 'mason') {
      params.push(req.user.id)
      where = 'WHERE EXISTS (SELECT 1 FROM work_masons WHERE work_masons.work_id = works.id AND work_masons.user_id = $1)'
    } else if (req.user.role === 'helper') {
      where = 'WHERE false'
    }

    const result = await query(
      `
        SELECT
          daily_goals.id,
          daily_goals.work_id,
          daily_goals.title,
          daily_goals.description,
          daily_goals.target_date,
          daily_goals.status,
          daily_goals.created_at,
          works.name AS work_name
        FROM daily_goals
        JOIN works ON works.id = daily_goals.work_id
        ${where}
        ORDER BY daily_goals.target_date DESC
      `,
      params,
    )

    return res.json({ goals: result.rows })
  } catch (error) {
    return next(error)
  }
})

goalsRouter.post('/', requireUser, async (req, res, next) => {
  try {
    if (['mason', 'helper'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Masons cannot create goals.' })
    }
    const { workId, title, description, targetDate } = req.body

    if (!workId || !title) {
      return res.status(400).json({ error: 'Work id and title are required.' })
    }
    if (targetDate && targetDate < new Date().toISOString().slice(0, 10)) {
      return res.status(400).json({ error: 'A data da meta não pode estar no passado.' })
    }

    const work = await query('SELECT manager_id FROM works WHERE id = $1', [workId])

    if (!work.rows[0]) {
      return res.status(404).json({ error: 'Work not found.' })
    }

    if (req.user.role === 'site_manager' && work.rows[0].manager_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only create goals for your own works.' })
    }

    const result = await query(
      `
        INSERT INTO daily_goals (work_id, created_by, title, description, target_date)
        VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_DATE))
        RETURNING *
      `,
      [workId, req.user.id, title, description || null, targetDate || null],
    )

    return res.status(201).json({ goal: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})

goalsRouter.patch('/:goalId/status', requireUser, async (req, res, next) => {
  try {
    if (['mason', 'helper'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Masons cannot update goals.' })
    }
    const { status } = req.body
    const allowedStatuses = ['pending', 'completed', 'delayed']

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid goal status.' })
    }

    const goal = await query(
      `
        SELECT daily_goals.id, works.manager_id
        FROM daily_goals
        JOIN works ON works.id = daily_goals.work_id
        WHERE daily_goals.id = $1
      `,
      [req.params.goalId],
    )

    if (!goal.rows[0]) {
      return res.status(404).json({ error: 'Goal not found.' })
    }

    if (req.user.role === 'site_manager' && goal.rows[0].manager_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only update goals for your own works.' })
    }

    const result = await query(
      `
        UPDATE daily_goals
        SET status = $1
        WHERE id = $2
        RETURNING *
      `,
      [status, req.params.goalId],
    )

    return res.json({ goal: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})

goalsRouter.get('/worker/today', requireWorker, async (req, res, next) => {
  try {
    const result = await query(
      `
        SELECT id, title, description, target_date, status
        FROM daily_goals
        WHERE work_id = $1 AND target_date = CURRENT_DATE
        ORDER BY created_at DESC
      `,
      [req.worker.workId],
    )

    return res.json({ goals: result.rows })
  } catch (error) {
    return next(error)
  }
})

goalsRouter.post('/:goalId/photos', requireWorker, async (req, res, next) => {
  try {
    const { photoUrl, note } = req.body

    if (!photoUrl) {
      return res.status(400).json({ error: 'Photo URL is required in this first version.' })
    }

    const goal = await query('SELECT work_id FROM daily_goals WHERE id = $1', [req.params.goalId])

    if (!goal.rows[0] || goal.rows[0].work_id !== req.worker.workId) {
      return res.status(404).json({ error: 'Goal not found for this worker.' })
    }

    const result = await query(
      `
        INSERT INTO progress_photos (daily_goal_id, worker_session_id, photo_url, note)
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [req.params.goalId, req.worker.id, photoUrl, note || null],
    )

    return res.status(201).json({ photo: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})
