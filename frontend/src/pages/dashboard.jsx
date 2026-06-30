import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Metric from '../components/Metric'
import Sidebar from '../components/sidebar'
import StatusBadge from '../components/StatusBadge'
import { apiRequest } from '../services/api'

const MS_PER_DAY = 1000 * 60 * 60 * 24

const statusLabels = {
  pending: 'Pendente',
  completed: 'Concluida',
  delayed: 'Atrasada',
}

const formatCurrency = (value) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value)

const formatDate = (date) => {
  if (!date) return 'Sem prazo'

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date))
}

const toDay = (date) => {
  const value = date ? new Date(date) : new Date()
  return new Date(value.getFullYear(), value.getMonth(), value.getDate())
}

const clamp = (value, min = 0, max = 100) => Math.min(Math.max(value, min), max)

const daysBetween = (start, end) => Math.round((toDay(end) - toDay(start)) / MS_PER_DAY)

const normalizeGoal = (goal) => ({
  id: goal.id,
  workId: goal.work_id,
  workName: goal.work_name,
  title: goal.title,
  description: goal.description,
  targetDate: goal.target_date,
  status: goal.status,
  createdAt: goal.created_at,
})

const normalizeWork = (work, goals) => {
  const createdAt = work.created_at
  const deadline = work.deadline
  const workGoals = goals.filter((goal) => goal.workId === work.id)
  const today = toDay()
  const dueGoals = workGoals.filter((goal) => toDay(goal.targetDate) <= today)
  const completedGoals = dueGoals.filter((goal) => goal.status === 'completed').length
  const delayedGoals = dueGoals.filter(
    (goal) => goal.status === 'delayed' || (goal.status === 'pending' && toDay(goal.targetDate) < today),
  ).length

  const totalDays = deadline ? Math.max(daysBetween(createdAt, deadline), 1) : null
  const elapsedDays = deadline ? clamp(daysBetween(createdAt, today), 0, totalDays) : 0
  const expectedProgress = totalDays ? Math.round((elapsedDays / totalDays) * 100) : 0
  const goalProgress = dueGoals.length ? Math.round((completedGoals / dueGoals.length) * 100) : 0
  const delayPenalty = dueGoals.length ? Math.round((delayedGoals / dueGoals.length) * 20) : 0
  const calculatedProgress = dueGoals.length
    ? clamp(Math.round(goalProgress * 0.75 + expectedProgress * 0.25 - delayPenalty))
    : 0

  let delayRisk = 'baixo'

  if (deadline && toDay(deadline) < today && calculatedProgress < 100) {
    delayRisk = 'alto'
  } else if (delayedGoals > 0 || calculatedProgress + 15 < expectedProgress) {
    delayRisk = 'alto'
  } else if (calculatedProgress + 5 < expectedProgress) {
    delayRisk = 'medio'
  }

  return {
    id: work.id,
    name: work.name,
    address: work.address,
    manager: work.manager_name || 'Sem responsavel',
    stage: work.stage || 'Planejamento',
    deadline,
    budget: Number(work.budget_cents || 0) / 100,
    createdAt,
    progress: calculatedProgress,
    expectedProgress,
    completedGoals,
    delayedGoals,
    dueGoals: dueGoals.length,
    totalGoals: workGoals.length,
    delayRisk,
  }
}

function Dashboard({ session, setSession }) {
  const navigate = useNavigate()
  const [apiWorks, setApiWorks] = useState([])
  const [goals, setGoals] = useState([])
  const [accessCodes, setAccessCodes] = useState([])
  const [activeWorkId, setActiveWorkId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [goalError, setGoalError] = useState('')
  const [codeError, setCodeError] = useState('')

  const loadProtectedData = useCallback(async () => {
    try {
      const [worksResponse, goalsResponse, codesResponse] = await Promise.all([
        apiRequest('/works', { token: session.token }),
        apiRequest('/goals', { token: session.token }),
        apiRequest('/access-codes', { token: session.token }),
      ])

      const nextWorks = worksResponse.works || []
      setApiWorks(nextWorks)
      setGoals((goalsResponse.goals || []).map(normalizeGoal))
      setAccessCodes(codesResponse.accessCodes || [])
      setActiveWorkId((current) =>
        nextWorks.some((work) => work.id === current) ? current : nextWorks[0]?.id || '',
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [session.token])

  useEffect(() => {
    if (!session?.token) return

    let isMounted = true

    async function loadInitialData() {
      try {
        const [worksResponse, goalsResponse, codesResponse] = await Promise.all([
          apiRequest('/works', { token: session.token }),
          apiRequest('/goals', { token: session.token }),
          apiRequest('/access-codes', { token: session.token }),
        ])

        if (!isMounted) return

        const nextWorks = worksResponse.works || []
        setApiWorks(nextWorks)
        setGoals((goalsResponse.goals || []).map(normalizeGoal))
        setAccessCodes(codesResponse.accessCodes || [])
        setActiveWorkId((current) =>
          nextWorks.some((work) => work.id === current) ? current : nextWorks[0]?.id || '',
        )
      } catch (err) {
        if (isMounted) {
          setError(err.message)
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    loadInitialData()

    return () => {
      isMounted = false
    }
  }, [session.token])

  const visibleWorks = useMemo(
    () => apiWorks.map((work) => normalizeWork(work, goals)),
    [apiWorks, goals],
  )
  const activeWork = visibleWorks.find((work) => work.id === activeWorkId) || visibleWorks[0]
  const workGoals = activeWork ? goals.filter((goal) => goal.workId === activeWork.id) : []

  const totals = useMemo(() => {
    const budget = visibleWorks.reduce((sum, work) => sum + work.budget, 0)
    const avgProgress = visibleWorks.length
      ? Math.round(visibleWorks.reduce((sum, work) => sum + work.progress, 0) / visibleWorks.length)
      : 0
    const delayedGoals = visibleWorks.reduce((sum, work) => sum + work.delayedGoals, 0)

    return { budget, avgProgress, delayedGoals, worksCount: visibleWorks.length }
  }, [visibleWorks])

  async function handleCreateGoal(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    setGoalError('')

    if (!activeWork) return

    const form = new FormData(formElement)

    try {
      await apiRequest('/goals', {
        method: 'POST',
        token: session.token,
        body: {
          workId: activeWork.id,
          title: form.get('title'),
          description: form.get('description'),
          targetDate: form.get('targetDate'),
        },
      })

      formElement.reset()
      await loadProtectedData()
    } catch (err) {
      setGoalError(err.message)
    }
  }

  async function handleUpdateGoalStatus(goalId, status) {
    setGoalError('')

    try {
      await apiRequest(`/goals/${goalId}/status`, {
        method: 'PATCH',
        token: session.token,
        body: { status },
      })

      await loadProtectedData()
    } catch (err) {
      setGoalError(err.message)
    }
  }

  async function handleCreateAccessCode(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    setCodeError('')

    if (!activeWork) return

    const form = new FormData(formElement)

    try {
      const data = await apiRequest('/access-codes', {
        method: 'POST',
        token: session.token,
        body: {
          workId: activeWork.id,
          crewLabel: form.get('crewLabel'),
          expiresInHours: Number(form.get('expiresInHours')),
        },
      })

      setAccessCodes((current) => [data.accessCode, ...current])
      formElement.reset()
    } catch (err) {
      setCodeError(err.message)
    }
  }

  return (
    <main className="app-shell">
      <Sidebar />

      <section className="workspace">
        <header className="topbar">
          <div>
            <span className="eyebrow">Painel executivo</span>
            <h1>Controle integrado de obras</h1>
            <p className="session-line">
              {session.user.name} · {session.user.role === 'admin' ? 'Admin' : 'Chefe de obras'}
            </p>
          </div>
          <div className="topbar-actions">
            <a className="primary-button button-link" href="#metas">
              Nova meta diaria
            </a>
            <button type="button" className="icon-button" onClick={() => navigate('/obras')}>
              Adicionar obra
            </button>
            <button type="button" className="secondary-button" onClick={() => setSession(null)}>
              Sair
            </button>
          </div>
        </header>

        {error ? <p className="form-error">{error}</p> : null}

        <section className="metric-grid" aria-label="Indicadores gerais">
          <Metric label="Avanco calculado" value={`${totals.avgProgress}%`} detail="por metas e prazo" />
          <Metric label="Obras ativas" value={totals.worksCount} detail="cadastradas no sistema" />
          <Metric label="Metas atrasadas" value={totals.delayedGoals} detail="ate hoje" />
          <Metric label="Orcamento total" value={formatCurrency(totals.budget)} detail="obras cadastradas" />
        </section>

        {isLoading ? (
          <section className="panel">
            <p className="empty-state">Carregando dados do sistema...</p>
          </section>
        ) : null}

        {!isLoading && !activeWork ? (
          <section className="panel">
            <p className="empty-state">Nenhuma obra cadastrada ainda.</p>
            <button type="button" className="primary-button" onClick={() => navigate('/obras')}>
              Adicionar primeira obra
            </button>
          </section>
        ) : null}

        {activeWork ? (
          <section className="content-grid">
            <section className="panel wide" id="obras">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Obras</span>
                  <h2>Historico operacional</h2>
                </div>
                <label className="work-selector">
                  Selecionar obra
                  <select value={activeWork.id} onChange={(event) => setActiveWorkId(event.target.value)}>
                    {visibleWorks.map((work) => (
                      <option key={work.id} value={work.id}>
                        {work.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="work-detail">
                <div>
                  <h3>{activeWork.name}</h3>
                  <p>
                    {activeWork.stage} · gestao de {activeWork.manager}
                  </p>
                </div>
                <div className={`risk-pill ${activeWork.delayRisk}`}>
                  Risco {activeWork.delayRisk}
                </div>
              </div>

              <div className="progress-row">
                <span>Avanco calculado</span>
                <strong>{activeWork.progress}%</strong>
              </div>
              <div className="progress-track">
                <span style={{ width: `${activeWork.progress}%` }} />
              </div>

              <div className="data-table">
                <div>
                  <span>Prazo previsto</span>
                  <strong>{formatDate(activeWork.deadline)}</strong>
                </div>
                <div>
                  <span>Avanco esperado hoje</span>
                  <strong>{activeWork.expectedProgress}%</strong>
                </div>
                <div>
                  <span>Metas concluidas</span>
                  <strong>
                    {activeWork.completedGoals}/{activeWork.dueGoals}
                  </strong>
                </div>
                <div>
                  <span>Orcamento</span>
                  <strong>{formatCurrency(activeWork.budget)}</strong>
                </div>
              </div>
            </section>

            <section className="panel" id="metas">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Metas binarias</span>
                  <h2>Metas da obra</h2>
                </div>
              </div>

              <form className="code-form" onSubmit={handleCreateGoal}>
                <label>
                  Meta
                  <input name="title" placeholder="Ex: Finalizar concretagem do bloco A" required />
                </label>
                <label>
                  Descricao
                  <textarea name="description" placeholder="Detalhes para a equipe" />
                </label>
                <label>
                  Data alvo
                  <input name="targetDate" type="date" required />
                </label>
                <button type="submit" className="primary-button full-width">
                  Adicionar meta
                </button>
                {goalError ? <p className="form-error">{goalError}</p> : null}
              </form>

              <div className="goal-list">
                {workGoals.length ? (
                  workGoals.map((goal) => (
                    <article key={goal.id} className="goal-item stacked-item">
                      <div>
                        <strong>{goal.title}</strong>
                        <span>
                          {formatDate(goal.targetDate)}
                          {goal.description ? ` · ${goal.description}` : ''}
                        </span>
                      </div>
                      <div className="goal-actions">
                        <StatusBadge label={statusLabels[goal.status] || goal.status} />
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleUpdateGoalStatus(goal.id, 'completed')}
                        >
                          Concluida
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleUpdateGoalStatus(goal.id, 'delayed')}
                        >
                          Atrasada
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="empty-state">Nenhuma meta cadastrada para esta obra.</p>
                )}
              </div>
            </section>

            <section className="panel" id="equipe">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Acesso sem login</span>
                  <h2>Codigo da equipe</h2>
                </div>
              </div>
              <form className="code-form" onSubmit={handleCreateAccessCode}>
                <label>
                  Equipe
                  <input name="crewLabel" placeholder="Equipe Alfa" required />
                </label>
                <label>
                  Validade
                  <select name="expiresInHours" defaultValue="24">
                    <option value="8">8 horas</option>
                    <option value="24">24 horas</option>
                    <option value="72">3 dias</option>
                  </select>
                </label>
                <button type="submit" className="primary-button full-width">
                  Criar codigo
                </button>
                {codeError ? <p className="form-error">{codeError}</p> : null}
              </form>
              <div className="access-code-list">
                {accessCodes.slice(0, 3).map((item) => (
                  <div key={item.id} className="access-code-card">
                    <div className="qr-preview" aria-label={`QR visual para ${item.code}`}>
                      {item.code}
                    </div>
                    <div>
                      <strong>{item.code}</strong>
                      <span>{item.crew_label} · {item.work_name || activeWork.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </section>
        ) : null}
      </section>
    </main>
  )
}

export default Dashboard
