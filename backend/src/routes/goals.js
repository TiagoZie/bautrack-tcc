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

      where = `
  WHERE works.manager_id = $1
  `

    }
    const result = await query(
      `
        SELECT
          daily_goals.id,
          daily_goals.work_id,
          daily_goals.team_id,
          daily_goals.title,
          daily_goals.description,
          daily_goals.target_date,
          daily_goals.status,
          daily_goals.created_at,
          works.name AS work_name,
          COALESCE(
            (
              SELECT json_agg(photo ORDER BY photo.created_at DESC)
              FROM (
                SELECT id, photo_url, note, created_at
                FROM progress_photos
                WHERE daily_goal_id = daily_goals.id
              ) photo
            ),
            '[]'::json
          ) AS photos,
          COALESCE(
            (
              SELECT json_agg(response ORDER BY response.received_at DESC)
              FROM (
                SELECT whatsapp_goal_responses.response_code, whatsapp_goal_responses.received_at, workers.name AS worker_name
                FROM whatsapp_goal_responses
                JOIN workers ON workers.id = whatsapp_goal_responses.worker_id
                WHERE whatsapp_goal_responses.daily_goal_id = daily_goals.id
              ) response
            ),
            '[]'::json
          ) AS whatsapp_responses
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
    if (req.user.role !== 'admin' && req.user.role !== 'site_manager') {
      return res.status(403).json({ error: 'Masons cannot create goals.' })
    }
    const {
      workId,
      teamId,
      title,
      description,
      targetDate
    } = req.body

    if (!workId || !teamId || !title?.trim()) {
      return res.status(400).json({ error: 'Obra, equipe e título são obrigatórios.' })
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

    const team = await query(
      req.user.role === 'admin'
        ? 'SELECT id FROM teams WHERE id = $1'
        : `SELECT id FROM teams WHERE id = $1 AND (created_by = $2 OR EXISTS (
            SELECT 1 FROM work_teams
            JOIN works ON works.id = work_teams.work_id
            WHERE work_teams.team_id = teams.id AND works.manager_id = $2
          ))`,
      req.user.role === 'admin' ? [teamId] : [teamId, req.user.id],
    )
    if (!team.rows[0]) {
      return res.status(404).json({ error: 'Equipe não encontrada.' })
    }

    // Uma resposta simples no WhatsApp (1, 2 ou 3) só pode se referir a uma
    // meta por vez. Aguarde a confirmação da meta anterior antes de enviar outra
    // para a mesma equipe, mesmo que ela esteja vinculada a outra obra.
    const openGoal = await query(
      `SELECT daily_goals.title, works.name AS work_name
       FROM daily_goals
       JOIN works ON works.id = daily_goals.work_id
       WHERE daily_goals.team_id = $1
         AND daily_goals.status IN ('pending', 'under_review')
       ORDER BY daily_goals.created_at DESC
       LIMIT 1`,
      [teamId],
    )

    if (openGoal.rows[0]) {
      return res.status(409).json({
        error: `A equipe já possui a meta “${openGoal.rows[0].title}” da obra ${openGoal.rows[0].work_name} aguardando confirmação.`,
      })
    }

    // Ao selecionar uma equipe na meta ela passa a fazer parte da obra.
    // Isso também mantém compatibilidade com obras que foram criadas antes
    // das equipes existirem.
    await query(
      'INSERT INTO work_teams (work_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [workId, teamId],
    )

    const result = await query(
      `
        INSERT INTO daily_goals
(
  work_id,
  team_id,
  created_by,
  title,
  description,
  target_date
)
VALUES
(
  $1,
  $2,
  $3,
  $4,
  $5,
  COALESCE($6, CURRENT_DATE)
)
RETURNING *
      `,
      [workId, teamId, req.user.id, title, description || null, targetDate || null],
    )

    return res.status(201).json({ goal: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})

goalsRouter.patch('/:goalId/status', requireUser, async (req, res, next) => {
  try {
    if (req.user.role !== 'admin' && req.user.role !== 'site_manager') {
      return res.status(403).json({ error: 'Masons cannot update goals.' })
    }
    const { status } = req.body
    const allowedStatuses = ['pending', 'completed', 'delayed', 'failed']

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
        SET status = $1, status_updated_at = now()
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

goalsRouter.delete('/:goalId', requireUser, async (req, res, next) => {
  try {
    if (!['admin', 'site_manager'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Sem permissão para excluir metas.' })
    }
    const goal = await query(
      `SELECT daily_goals.id, works.manager_id
       FROM daily_goals JOIN works ON works.id = daily_goals.work_id
       WHERE daily_goals.id = $1`,
      [req.params.goalId],
    )
    if (!goal.rows[0]) return res.status(404).json({ error: 'Meta não encontrada.' })
    if (req.user.role === 'site_manager' && goal.rows[0].manager_id !== req.user.id) {
      return res.status(403).json({ error: 'Você só pode excluir metas das suas obras.' })
    }
    const result = await query('DELETE FROM daily_goals WHERE id = $1 RETURNING id, title', [req.params.goalId])
    return res.json({ deletedGoal: result.rows[0] })
  } catch (error) { return next(error) }
})

goalsRouter.get('/worker/today', requireWorker, async (req, res, next) => {
  try {
    const result = await query(
      `
      SELECT
        daily_goals.id,
        daily_goals.title,
        daily_goals.description,
        daily_goals.target_date,
        daily_goals.status,
        works.name AS work_name

      FROM daily_goals

      JOIN works
        ON works.id = daily_goals.work_id

      JOIN team_members
        ON team_members.team_id = daily_goals.team_id

      WHERE team_members.worker_id = $1
      AND daily_goals.target_date = CURRENT_DATE

      ORDER BY daily_goals.created_at DESC
      `,
      [req.worker.id],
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

    const goal = await query(
      `
SELECT daily_goals.work_id
FROM daily_goals

JOIN team_members
ON team_members.team_id = daily_goals.team_id

WHERE daily_goals.id=$1
AND team_members.worker_id=$2
`,
      [
        req.params.goalId,
        req.worker.id
      ]
    )


    if (!goal.rows[0]) {
      return res.status(404).json({
        error: 'Meta não encontrada para este trabalhador.'
      })
    }

    const result = await query(
      `
        INSERT INTO progress_photos (daily_goal_id, worker_session_id, photo_url, note)
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [req.params.goalId, req.worker.sessionId, photoUrl, note || null],
    )

    return res.status(201).json({ photo: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})
