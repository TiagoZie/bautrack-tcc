import { query } from '../db/pool.js'
import { calculateDailyProgress } from './progress.js'

export async function recordDailyProgressSnapshot(work) {
  const goals = await query(
    'SELECT target_date, status, status_updated_at FROM daily_goals WHERE work_id = $1',
    [work.id],
  )
  const calculation = calculateDailyProgress({
    createdAt: work.created_at,
    deadline: work.deadline,
    goals: goals.rows,
  })

  await query(
    `INSERT INTO work_progress_snapshots
      (work_id, snapshot_date, progress, expected_progress, completed_goals, due_goals)
     VALUES ($1, CURRENT_DATE, $2, $3, $4, $5)
     ON CONFLICT (work_id, snapshot_date) DO UPDATE
     SET progress = EXCLUDED.progress,
         expected_progress = EXCLUDED.expected_progress,
         completed_goals = EXCLUDED.completed_goals,
         due_goals = EXCLUDED.due_goals`,
    [work.id, calculation.progress, calculation.expectedProgress, calculation.completedGoals, calculation.dueGoals],
  )
  return calculation
}

export async function recordAllDailyProgressSnapshots() {
  const works = await query('SELECT id, created_at, deadline FROM works')
  await Promise.all(works.rows.map(recordDailyProgressSnapshot))
}
