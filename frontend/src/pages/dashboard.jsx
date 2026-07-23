import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Metric from '../components/Metric'
import Sidebar from '../components/sidebar'
import StatusBadge from '../components/StatusBadge'
import { apiRequest } from '../services/api'

const MS_PER_DAY = 1000 * 60 * 60 * 24
const todayIso = () => {
  const now = new Date()
  return new Date(now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

const statusLabels = {
  pending: 'Pendente',
  completed: 'Concluida',
  delayed: 'Atrasada',
}

const weatherLabels = { 0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Neblina', 48: 'Neblina', 51: 'Garoa', 53: 'Garoa', 55: 'Garoa', 61: 'Chuva', 63: 'Chuva', 65: 'Chuva forte', 80: 'Pancadas de chuva', 81: 'Pancadas de chuva', 82: 'Pancadas fortes', 95: 'Trovoadas' }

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
  teamId: goal.team_id,
  status: goal.status,
  createdAt: goal.created_at,
})

const normalizeExpense = (expense) => ({
  id: expense.id,
  workId: expense.work_id,
  description: expense.description,
  category: expense.category,
  amount: Number(expense.amount_cents || 0) / 100,
  spentAt: expense.spent_at,
})

const normalizeWork = (work, goals, expenses) => {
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
    city: work.city,
    manager: work.manager_name || 'Sem responsavel',
    stage: work.stage || 'Planejamento',
    deadline,
    budget: Number(work.budget_cents || 0) / 100,
    masonCount: Number(work.field_masons_count || 0),
    chiefMasonCount: Number(work.chief_mason_count || 0),
    helpersCount: Number(work.helpers_count || 0),
    expenses: expenses.filter((expense) => expense.workId === work.id),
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
  const [expenses, setExpenses] = useState([])
  const [teamMembers, setTeamMembers] = useState([])
  const [workTeams, setWorkTeams] = useState([])
  const [availableTeams, setAvailableTeams] = useState([])
  const [teamRevision, setTeamRevision] = useState(0)
  const [weather, setWeather] = useState(null)
  const [activeWorkId, setActiveWorkId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [goalError, setGoalError] = useState('')
  const [isSubmittingGoal, setIsSubmittingGoal] = useState(false)
  const canManage = session.user.role !== 'mason'

  const loadProtectedData = useCallback(async () => {
    try {
      const [worksResponse, goalsResponse, expensesResponse] = await Promise.all([
        apiRequest('/works', { token: session.token }),
        apiRequest('/goals', { token: session.token }),
        apiRequest('/expenses', { token: session.token }).catch(() => ({ expenses: [] })),
      ])

      const nextWorks = worksResponse.works || []
      setApiWorks(nextWorks)
      setGoals((goalsResponse.goals || []).map(normalizeGoal))
      setExpenses((expensesResponse.expenses || []).map(normalizeExpense))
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
        const [worksResponse, goalsResponse, expensesResponse] = await Promise.all([
          apiRequest('/works', { token: session.token }),
          apiRequest('/goals', { token: session.token }),
          apiRequest('/expenses', { token: session.token }).catch(() => ({ expenses: [] })),
        ])

        if (!isMounted) return

        const nextWorks = worksResponse.works || []
        setApiWorks(nextWorks)
        setGoals((goalsResponse.goals || []).map(normalizeGoal))
        setExpenses((expensesResponse.expenses || []).map(normalizeExpense))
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
  }, [session.token, canManage])

  const visibleWorks = useMemo(
    () => apiWorks.map((work) => normalizeWork(work, goals, expenses)),
    [apiWorks, goals, expenses],
  )
  const activeWork = visibleWorks.find((work) => work.id === activeWorkId) || visibleWorks[0]
  const currentWorkId = activeWork?.id
  const currentWorkCity = activeWork?.city
  const isWeatherForCurrentWork = weather?.city === currentWorkCity
  const workGoals = activeWork ? goals.filter((goal) => goal.workId === activeWork.id) : []

  useEffect(() => {
    if (!currentWorkId || !canManage) return undefined
    let mounted = true
    apiRequest('/teams', { token: session.token })
      .then((data) => { if (mounted) setAvailableTeams(data.teams || []) })
      .catch((err) => { if (mounted) { setAvailableTeams([]); setGoalError(err.message) } })
    apiRequest(`/works/${currentWorkId}/team`, { token: session.token })
      .then((data) => { if (mounted) setTeamMembers(data.members || []) })
      .catch((err) => { if (mounted) { setTeamMembers([]); setGoalError(err.message) } })
    apiRequest(`/works/${currentWorkId}/teams`, { token: session.token })
      .then((data) => { if (mounted) setWorkTeams(data.teams || []) })
      .catch((err) => { if (mounted) { setWorkTeams([]); setGoalError(err.message) } })
    return () => { mounted = false }
  }, [currentWorkId, canManage, session.token, teamRevision])

  useEffect(() => {
    if (!currentWorkCity) return undefined
    let mounted = true
    apiRequest(`/weather?city=${encodeURIComponent(currentWorkCity)}`, { token: session.token })
      .then((data) => { if (mounted) setWeather({ ...data.weather, city: data.city, risk: data.risk }) })
      .catch(() => { if (mounted) setWeather(null) })
    return () => { mounted = false }
  }, [currentWorkCity, session.token])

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
  if (isSubmittingGoal) return // ignora cliques extras enquanto já está enviando
  setIsSubmittingGoal(true)

  const formElement = event.currentTarget
  setGoalError('')

  if (!activeWork) {
    setIsSubmittingGoal(false)
    return
  }

  const form = new FormData(formElement)
  console.log('[Meta] Iniciando criação...')

  try {
    console.log('[Meta] Enviando requisição POST /goalas')
    const goalResponse = await apiRequest('/goals', {
      method: 'POST',
      token: session.token,
      body: {
        workId: activeWork.id,
        teamId: form.get('teamId'),
        title: form.get('title'),
        description: form.get('description'),
        targetDate: form.get('targetDate'),
      },
    })

    console.log('[Meta] Resposta recebida:', goalResponse)
    const goalId = goalResponse.goal?.id
    console.log(`[Meta criada] ID: ${goalId}`)

    if (goalId) {
      try {
        console.log(`[WhatsApp] Iniciando envio para equipe da meta ${goalId}...`)
        const sendResult = await apiRequest(`/whatsapp/goals/${goalId}/send-to-team`, {
          method: 'POST',
          token: session.token,
          body: {},
        })
        console.log('[WhatsApp] Resposta do envio:', sendResult)
      } catch (err) {
        console.error('[WhatsApp] Erro ao enviar:', err)
      }
    } else {
      console.error('[Meta] Não foi possível obter o ID da meta. Response:', goalResponse)
    }

    formElement.reset()
    await loadProtectedData()
  } catch (err) {
    console.error('[Meta] Erro crítico:', err)
    setGoalError(err.message)
  } finally {
    setIsSubmittingGoal(false)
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

  async function handleDeleteGoal(goal) {
    if (!window.confirm(`Excluir a meta “${goal.title}”? As fotos e respostas associadas também serão removidas.`)) return
    setGoalError('')
    try {
      await apiRequest(`/goals/${goal.id}`, { method: 'DELETE', token: session.token })
      await loadProtectedData()
    } catch (err) { setGoalError(err.message) }
  }

  async function handleCreateExpense(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setGoalError('')
    try {
      await apiRequest('/expenses', {
        method: 'POST', token: session.token,
        body: {
          workId: activeWork.id,
          description: form.get('description'), category: form.get('category'),
          amountCents: Math.round(Number(form.get('amount') || 0) * 100), spentAt: form.get('spentAt'),
        },
      })
      formElement.reset()
      await loadProtectedData()
    } catch (err) { setGoalError(err.message) }
  }

  async function handleAssignTeam(event) {
    event.preventDefault()
    const teamId = new FormData(event.currentTarget).get('teamId')
    if (!teamId || !activeWork) return
    setGoalError('')
    try {
      await apiRequest(`/works/${activeWork.id}/teams`, { method: 'POST', token: session.token, body: { teamId } })
      setTeamRevision((value) => value + 1)
    } catch (err) { setGoalError(err.message) }
  }

  async function handleDeleteWork() {
    if (!activeWork || !window.confirm(`Excluir a obra “${activeWork.name}”? Todos os gastos, metas e vínculos serão apagados.`)) return
    setError('')
    try {
      await apiRequest(`/works/${activeWork.id}`, { method: 'DELETE', token: session.token })
      await loadProtectedData()
    } catch (err) { setError(err.message) }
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
            {canManage ? <a className="primary-button button-link" href="#metas">
              Nova meta diaria
            </a> : null}
            {session.user.role === 'admin' ? <button type="button" className="icon-button" onClick={() => navigate('/obras')}>
              Adicionar obra
            </button> : null}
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
                {session.user.role === 'admin' ? <button type="button" className="danger-button" onClick={handleDeleteWork}>Excluir obra</button> : null}
              </div>

              <div className="work-detail">
                <div>
                  <h3>{activeWork.name}</h3>
                  <p>
                    {activeWork.stage} · gestao de {activeWork.manager}
                  </p>
                </div>
                <div className="work-risks">
                  <div className={`risk-pill ${activeWork.delayRisk}`}>
                    Prazo {activeWork.delayRisk}
                  </div>
                  {isWeatherForCurrentWork && weather?.risk ? <div className={`risk-pill weather-risk ${weather.risk.level}`} title={weather.risk.summary}>
                    Clima {weather.risk.level} · {weather.risk.score}
                  </div> : null}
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
                  <span>Cidade e clima</span>
                  <strong>{activeWork.city || 'Não informada'}</strong>
                  {isWeatherForCurrentWork && weather?.current ? <small>{Math.round(weather.current.temperature_2m)}°C · {weatherLabels[weather.current.weather_code] || 'Condição atual'} · vento {Math.round(weather.current.wind_speed_10m)} km/h</small> : <small>Clima será carregado pela Open‑Meteo</small>}
                  {isWeatherForCurrentWork && weather?.risk ? <small className="weather-risk-detail">Risco climático: {weather.risk.summary}</small> : null}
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
                <div>
                  <span>Equipe</span>
                  <strong>{activeWork.masonCount} pedreiros · {activeWork.helpersCount} ajudantes</strong>
                  {activeWork.chiefMasonCount ? <small>{activeWork.chiefMasonCount} chefe(s) com QR</small> : null}
                </div>
              </div>

              <section className="budget-section" aria-label="Orçamento e gastos">
                <div className="panel-heading">
                  <div><span className="eyebrow">Financeiro da obra</span><h2>Orçamento e gastos</h2></div>
                </div>
                <div className="budget-summary">
                  <div><span>Orçamento</span><strong>{formatCurrency(activeWork.budget)}</strong></div>
                  <div><span>Gastos registrados</span><strong>{formatCurrency(activeWork.expenses.reduce((sum, expense) => sum + expense.amount, 0))}</strong></div>
                  <div><span>Saldo disponível</span><strong>{formatCurrency(activeWork.budget - activeWork.expenses.reduce((sum, expense) => sum + expense.amount, 0))}</strong></div>
                </div>
                <div className="expense-list">
                  {activeWork.expenses.length ? activeWork.expenses.map((expense) => <div className="expense-row" key={expense.id}><div><strong>{expense.description}</strong><span>{expense.category.replaceAll('_', ' ')} · {formatDate(expense.spentAt)}</span></div><strong>{formatCurrency(expense.amount)}</strong></div>) : <p className="empty-state">Nenhum gasto registrado.</p>}
                </div>
                {canManage ? <form className="expense-form" onSubmit={handleCreateExpense}>
                  <input name="description" placeholder="Novo gasto" required />
                  <select name="category" defaultValue="material"><option value="material">Material</option><option value="mao_de_obra">Mão de obra</option><option value="equipamento">Equipamento</option><option value="outros">Outros</option></select>
                  <input name="amount" type="number" min="0" step="0.01" placeholder="Valor" required />
                  <input name="spentAt" type="date" min={todayIso()} defaultValue={todayIso()} />
                  <button type="submit" className="secondary-button">Registrar gasto</button>
                </form> : null}
              </section>

              {canManage ? <section className="budget-section" aria-label="Acessos da equipe">
                <div className="panel-heading"><div><span className="eyebrow">Equipe</span><h2>QR dos pedreiros</h2></div></div>
                {availableTeams.some((team) => !workTeams.some((workTeam) => workTeam.id === team.id)) ? <form className="expense-form" onSubmit={handleAssignTeam}>
                  <select name="teamId" defaultValue="" required>
                    <option value="" disabled>Vincular outra equipe à obra</option>
                    {availableTeams.filter((team) => !workTeams.some((workTeam) => workTeam.id === team.id)).map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}
                  </select>
                  <button type="submit" className="secondary-button">Vincular equipe</button>
                </form> : null}
                {teamMembers.length ? <div className="team-qr-list">{teamMembers.map((member) => <article className="team-qr-card" key={member.id}><div><strong>{member.name}</strong><span>{member.worker_type === 'mason' ? 'Pedreiro' : 'Ajudante'} · WhatsApp final {member.phone_last4 || '—'}</span></div><span>{member.whatsapp_enabled ? 'WhatsApp habilitado' : 'WhatsApp indisponível'}</span></article>)}</div> : <p className="empty-state">Nenhum trabalhador vinculado a esta obra.</p>}
              </section> : null}
            </section>

            <section className="panel" id="metas">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Planejamento diário</span>
                  <h2>Metas da obra</h2>
                </div>
              </div>

              {canManage ? <form className="code-form" onSubmit={handleCreateGoal}>
                <label>
                  Equipe responsável
                  <select name="teamId" required defaultValue="">
                    <option value="" disabled>Selecione uma equipe</option>
                    {availableTeams.map((team) => <option value={team.id} key={team.id}>{team.name} ({team.members_count})</option>)}
                  </select>
                </label>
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
                  <input name="targetDate" type="date" min={todayIso()} defaultValue={todayIso()} required />
                </label>
                <button type="submit" className="primary-button full-width" disabled={isSubmittingGoal}>
  {isSubmittingGoal ? 'Enviando...' : 'Adicionar meta'}
</button>
                {goalError ? <p className="form-error">{goalError}</p> : null}
              </form> : <p className="helper-text">Metas atribuídas à sua obra.</p>}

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
                        {canManage ? <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleUpdateGoalStatus(goal.id, 'completed')}
                        >
                          Concluida
                        </button> : null}
                        {canManage ? <button
                          type="button"
                          className="secondary-button"
                          onClick={() => handleUpdateGoalStatus(goal.id, 'delayed')}
                        >
                          Atrasada
                        </button> : null}
                        {canManage ? <button
                          type="button"
                          className="danger-button"
                          onClick={() => handleDeleteGoal(goal)}
                        >
                          Excluir
                        </button> : null}
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="empty-state">Nenhuma meta cadastrada para esta obra.</p>
                )}
              </div>
            </section>

          </section>
        ) : null}
      </section>
    </main>
  )
}

export default Dashboard
