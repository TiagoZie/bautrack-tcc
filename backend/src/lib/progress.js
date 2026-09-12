const MS_PER_DAY = 1000 * 60 * 60 * 24

const toDay = (value) => {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : value instanceof Date ? value : new Date(value || new Date())
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

const daysBetween = (start, end) => Math.round((toDay(end) - toDay(start)) / MS_PER_DAY)
const clamp = (value, min = 0, max = 100) => Math.min(Math.max(value, min), max)

export function calculateDailyProgress({ createdAt, deadline, goals, date = new Date() }) {
  const referenceDay = toDay(date)
  const dueGoals = goals.filter((goal) => toDay(goal.target_date) <= referenceDay)
  const completedGoals = dueGoals.filter((goal) => (
    goal.status === 'completed'
    && (!goal.status_updated_at || toDay(goal.status_updated_at) <= referenceDay)
  )).length
  const delayedGoals = dueGoals.filter((goal) => (
    goal.status === 'delayed'
    || (goal.status === 'pending' && toDay(goal.target_date) < referenceDay)
  )).length

  const totalDays = deadline ? Math.max(daysBetween(createdAt, deadline), 1) : null
  const elapsedDays = totalDays ? clamp(daysBetween(createdAt, referenceDay), 0, totalDays) : 0
  const expectedProgress = totalDays ? Math.round((elapsedDays / totalDays) * 100) : 0
  const goalProgress = dueGoals.length ? Math.round((completedGoals / dueGoals.length) * 100) : 0
  const delayPenalty = dueGoals.length ? Math.round((delayedGoals / dueGoals.length) * 20) : 0
  const progress = dueGoals.length
    ? clamp(Math.round(goalProgress * 0.75 + expectedProgress * 0.25 - delayPenalty))
    : 0

  return { progress, expectedProgress, completedGoals, delayedGoals, dueGoals: dueGoals.length }
}
