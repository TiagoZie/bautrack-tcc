import { useEffect, useMemo, useState } from 'react'
import './App.css'
import logo from "../src/assets/logo_maior.png"

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3333'

const works = [
  {
    id: 1,
    name: 'Residencial Aurora',
    manager: 'Tiago',
    crew: 'Equipe Alfa',
    stage: 'Estrutura',
    progress: 62,
    deadline: '28 jun',
    budget: 485000,
    spent: 317800,
    delayRisk: 'medio',
    weatherImpact: 2,
  },
  {
    id: 2,
    name: 'Galpao Norte',
    manager: 'Tiago',
    crew: 'Equipe Beta',
    stage: 'Fundacao',
    progress: 38,
    deadline: '14 jul',
    budget: 720000,
    spent: 214300,
    delayRisk: 'alto',
    weatherImpact: 5,
  },
  {
    id: 3,
    name: 'Casa Horizonte',
    manager: 'Tiago',
    crew: 'Equipe Delta',
    stage: 'Acabamento',
    progress: 84,
    deadline: '06 jun',
    budget: 265000,
    spent: 231600,
    delayRisk: 'baixo',
    weatherImpact: 1,
  },
]

const dailyGoals = [
  {
    id: 1,
    work: 'Residencial Aurora',
    task: 'Concretar vigas do bloco B',
    owner: 'Equipe Alfa',
    status: 'Em andamento',
    photos: 8,
    sentAt: '07:30',
  },
  {
    id: 2,
    work: 'Galpao Norte',
    task: 'Finalizar formas da sapata S12',
    owner: 'Equipe Beta',
    status: 'Atrasada',
    photos: 3,
    sentAt: '07:15',
  },
  {
    id: 3,
    work: 'Casa Horizonte',
    task: 'Instalar revestimento da cozinha',
    owner: 'Equipe Delta',
    status: 'Concluida',
    photos: 12,
    sentAt: '08:05',
  },
]

const expenses = [
  { item: 'Cimento CP-II', work: 'Residencial Aurora', value: 18400, type: 'Material' },
  { item: 'Mao de obra semanal', work: 'Galpao Norte', value: 32800, type: 'Equipe' },
  { item: 'Locacao betoneira', work: 'Casa Horizonte', value: 2400, type: 'Equipamento' },
  { item: 'Aco CA-50', work: 'Galpao Norte', value: 59600, type: 'Material' },
]

const materialPrices = [
  { item: 'Cimento 50kg', supplier: 'Loja A', market: 39.9, paid: 44.5, diff: 11.5 },
  { item: 'Aco CA-50 12mm', supplier: 'Loja B', market: 36.2, paid: 35.8, diff: -1.1 },
  { item: 'Tijolo ceramico milheiro', supplier: 'Loja C', market: 920, paid: 1075, diff: 16.8 },
]

const whatsappThreads = [
  { crew: 'Equipe Alfa', last: 'Fotos recebidas da viga B4', unread: 2, tone: 'ok' },
  { crew: 'Equipe Beta', last: 'Solicitado reforco para drenagem', unread: 5, tone: 'alert' },
  { crew: 'Equipe Delta', last: 'Meta do dia concluida', unread: 0, tone: 'done' },
]

const weatherLog = [
  { day: 'Seg', rain: '4 mm', condition: 'Nublado', impact: 'Baixo' },
  { day: 'Ter', rain: '22 mm', condition: 'Chuva forte', impact: 'Alto' },
  { day: 'Qua', rain: '9 mm', condition: 'Instavel', impact: 'Medio' },
  { day: 'Qui', rain: '0 mm', condition: 'Seco', impact: 'Baixo' },
]

const formatCurrency = (value) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value)

function App() {
  const [session, setSession] = useState(null)
  const [apiWorks, setApiWorks] = useState([])
  const [accessCodes, setAccessCodes] = useState([])
  const [authError, setAuthError] = useState('')
  const [codeError, setCodeError] = useState('')
  const [activeWorkId, setActiveWorkId] = useState(1)
  const [message, setMessage] = useState(
    'Bom dia, equipe. Enviar fotos antes das 11h e confirmar consumo de materiais.',
  )

  const visibleWorks = useMemo(
    () => (apiWorks.length > 0 ? apiWorks.map(normalizeApiWork) : works),
    [apiWorks],
  )
  const activeWork = visibleWorks.find((work) => work.id === activeWorkId) || visibleWorks[0]

  useEffect(() => {
    if (!session?.token || session.type !== 'user') {
      return
    }

    async function loadProtectedData() {
      const [worksResponse, codesResponse] = await Promise.all([
        apiRequest('/works', { token: session.token }),
        apiRequest('/access-codes', { token: session.token }),
      ])

      setApiWorks(worksResponse.works || [])
      setAccessCodes(codesResponse.accessCodes || [])

      if (worksResponse.works?.[0]) {
        setActiveWorkId(worksResponse.works[0].id)
      }
    }

    loadProtectedData().catch((error) => {
      setAuthError(error.message)
    })
  }, [session])

  const totals = useMemo(() => {
    const budget = visibleWorks.reduce((sum, work) => sum + work.budget, 0)
    const spent = visibleWorks.reduce((sum, work) => sum + work.spent, 0)
    const avgProgress = Math.round(
      visibleWorks.reduce((sum, work) => sum + work.progress, 0) / visibleWorks.length,
    )

    return { budget, spent, avgProgress, balance: budget - spent }
  }, [visibleWorks])

  const workGoals = dailyGoals.filter((goal) => goal.work === activeWork.name)
  const workExpenses = expenses.filter((expense) => expense.work === activeWork.name)

  async function handleUserLogin(credentials) {
    setAuthError('')
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: credentials,
    })

    setSession({ type: 'user', token: data.token, user: data.user })
  }

  async function handleWorkerEntry(entry) {
    setAuthError('')
    const data = await apiRequest('/auth/worker-entry', {
      method: 'POST',
      body: entry,
    })

    setSession({ type: 'worker', token: data.token, worker: data.worker })
  }

  async function handleCreateAccessCode(event) {
    event.preventDefault()
    setCodeError('')
    const form = new FormData(event.currentTarget)

    try {
      const data = await apiRequest('/access-codes', {
        method: 'POST',
        token: session.token,
        body: {
          workId: form.get('workId'),
          crewLabel: form.get('crewLabel'),
          expiresInHours: Number(form.get('expiresInHours')),
        },
      })

      setAccessCodes((current) => [data.accessCode, ...current])
      event.currentTarget.reset()
    } catch (error) {
      setCodeError(error.message)
    }
  }

  if (!session) {
    return (
      <AuthGate
        error={authError}
        onUserLogin={handleUserLogin}
        onWorkerEntry={handleWorkerEntry}
        setError={setAuthError}
      />
    )
  }

  if (session.type === 'worker') {
    return <WorkerApp session={session} onLogout={() => setSession(null)} />
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src={logo} className="brand-logo" alt="Bautrack"/>
          <div>
            <strong>Bautrack</strong>
            <span>Gestao de obras</span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Modulos do sistema">
          <a href="#obras">Obras</a>
          <a href="#metas">Metas</a>
          <a href="#whatsapp">WhatsApp</a>
          <a href="#custos">Custos</a>
          <a href="#analises">Analises</a>
        </nav>

        <section className="pilot-box">
          <span className="eyebrow">Piloto real</span>
          <strong>7 semanas</strong>
          <p>Coleta de metas, fotos, custos e clima para medir impacto operacional.</p>
        </section>
      </aside>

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
            <button type="button" className="primary-button">
              Nova meta diaria
            </button>
            <button type="button" className="icon-button" aria-label="Gerar relatorio">
              Relatórios
            </button>
            <button type="button" className="icon-button" onClick={() => navigate("/obras")}>
              Adicionar Obra
            </button>
            <button type="button" className="secondary-button" onClick={() => setSession(null)}>
              Sair
            </button>
          </div>
        </header>

        <section className="metric-grid" aria-label="Indicadores gerais">
          <Metric label="Progresso medio" value={`${totals.avgProgress}%`} detail={`${visibleWorks.length} obras ativas`} />
          <Metric label="Orcamento total" value={formatCurrency(totals.budget)} detail="base historica" />
          <Metric label="Despesa registrada" value={formatCurrency(totals.spent)} detail="materiais e equipes" />
          <Metric label="Saldo previsto" value={formatCurrency(totals.balance)} detail="antes de ajustes" />
        </section>

        <section className="content-grid">
          <section className="panel wide" id="obras">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.1 e 2.4</span>
                <h2>Obras e historico operacional</h2>
              </div>
              <div className="segmented-control" aria-label="Selecionar obra">
                {visibleWorks.map((work) => (
                  <button
                    key={work.id}
                    type="button"
                    className={work.id === activeWorkId ? 'is-active' : ''}
                    onClick={() => setActiveWorkId(work.id)}
                  >
                    {work.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="work-detail">
              <div>
                <h3>{activeWork.name}</h3>
                <p>
                  {activeWork.stage} com {activeWork.crew}, gestao de {activeWork.manager}.
                </p>
              </div>
              <div className={`risk-pill ${activeWork.delayRisk}`}>
                Risco {activeWork.delayRisk}
              </div>
            </div>

            <div className="progress-row">
              <span>Avanco fisico</span>
              <strong>{activeWork.progress}%</strong>
            </div>
            <div className="progress-track">
              <span style={{ width: `${activeWork.progress}%` }} />
            </div>

            <div className="data-table">
              <div>
                <span>Prazo</span>
                <strong>{activeWork.deadline}</strong>
              </div>
              <div>
                <span>Orcamento</span>
                <strong>{formatCurrency(activeWork.budget)}</strong>
              </div>
              <div>
                <span>Gasto atual</span>
                <strong>{formatCurrency(activeWork.spent)}</strong>
              </div>
              <div>
                <span>Dias afetados pelo clima</span>
                <strong>{activeWork.weatherImpact}</strong>
              </div>
            </div>
          </section>

          <section className="panel" id="metas">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.1</span>
                <h2>Metas e fotos</h2>
              </div>
            </div>
            <div className="goal-list">
              {workGoals.map((goal) => (
                <article key={goal.id} className="goal-item">
                  <div>
                    <strong>{goal.task}</strong>
                    <span>
                      Enviada {goal.sentAt} · {goal.photos} fotos
                    </span>
                  </div>
                  <StatusBadge label={goal.status} />
                </article>
              ))}
            </div>
          </section>

          <section className="panel" id="whatsapp">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.2</span>
                <h2>Central WhatsApp</h2>
              </div>
            </div>
            <textarea
              aria-label="Mensagem para equipes"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button type="button" className="primary-button full-width">
              Enviar para equipe da obra
            </button>
            <div className="thread-list">
              {whatsappThreads.map((thread) => (
                <div key={thread.crew} className="thread-item">
                  <div>
                    <strong>{thread.crew}</strong>
                    <span>{thread.last}</span>
                  </div>
                  <small className={thread.tone}>{thread.unread}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Acesso sem login</span>
                <h2>Codigo da equipe</h2>
              </div>
            </div>
            <form className="code-form" onSubmit={handleCreateAccessCode}>
              <label>
                Obra
                <select name="workId" defaultValue={activeWork.id}>
                  {visibleWorks.map((work) => (
                    <option key={work.id} value={work.id}>
                      {work.name}
                    </option>
                  ))}
                </select>
              </label>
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

          <section className="panel wide" id="custos">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.3</span>
                <h2>Despesas e relatorios</h2>
              </div>
              <button type="button" className="secondary-button">
                Exportar CSV
              </button>
            </div>
            <div className="expense-list">
              {workExpenses.map((expense) => (
                <div key={expense.item} className="expense-row">
                  <div>
                    <strong>{expense.item}</strong>
                    <span>{expense.type}</span>
                  </div>
                  <strong>{formatCurrency(expense.value)}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" id="analises">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.5</span>
                <h2>Clima x prazo</h2>
              </div>
            </div>
            <div className="weather-grid">
              {weatherLog.map((day) => (
                <div key={day.day} className="weather-day">
                  <strong>{day.day}</strong>
                  <span>{day.rain}</span>
                  <small>{day.impact}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.6</span>
                <h2>Preco de materiais</h2>
              </div>
            </div>
            <div className="price-list">
              {materialPrices.map((material) => (
                <div key={material.item} className="price-row">
                  <div>
                    <strong>{material.item}</strong>
                    <span>
                      {material.supplier} · mercado {formatCurrency(material.market)}
                    </span>
                  </div>
                  <b className={material.diff > 10 ? 'danger' : 'ok'}>
                    {material.diff > 0 ? '+' : ''}
                    {material.diff}%
                  </b>
                </div>
              ))}
            </div>
          </section>
        </section>
      </section>
    </main>
  )
}

function AuthGate({ error, onUserLogin, onWorkerEntry, setError }) {
  const [mode, setMode] = useState('user')
  const [loading, setLoading] = useState(false)

  async function submitUserLogin(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)

    try {
      await onUserLogin({
        email: form.get('email'),
        password: form.get('password'),
      })
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setLoading(false)
    }
  }

  async function submitWorkerEntry(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(event.currentTarget)

    try {
      await onWorkerEntry({
        code: form.get('code'),
        workerName: form.get('workerName'),
      })
    } catch (entryError) {
      setError(entryError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <img src={logo} className="brand-logo" alt="Bautrack"/>
          <div>
            <strong>Bautrack</strong>
            <span>Bem-vindo</span>
          </div>
        </div>

        <div className="segmented-control auth-tabs" aria-label="Tipo de entrada">
          <button
            type="button"
            className={mode === 'user' ? 'is-active' : ''}
            onClick={() => setMode('user')}
          >
            Admin ou chefe
          </button>
          <button
            type="button"
            className={mode === 'worker' ? 'is-active' : ''}
            onClick={() => setMode('worker')}
          >
            Funcionario
          </button>
        </div>

        {mode === 'user' ? (
          <form className="auth-form" onSubmit={submitUserLogin}>
            <label>
              Email
              <input name="email" type="email" defaultValue="chefe@bautrack.local" required />
            </label>
            <label>
              Senha
              <input name="password" type="password" defaultValue="obra123" required />
            </label>
            <button type="submit" className="primary-button full-width" disabled={loading}>
              Entrar
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={submitWorkerEntry}>
            <label>
              Seu nome
              <input name="workerName" placeholder="Joao da Silva" required />
            </label>
            <label>
              Codigo da equipe
              <input name="code" placeholder="ABCD2345" required />
            </label>
            <button type="submit" className="primary-button full-width" disabled={loading}>
              Entrar na obra
            </button>
            <p className="helper-text">O chefe cria esse codigo no painel da obra e envia por texto ou QR.</p>
          </form>
        )}

        {error ? <p className="form-error">{error}</p> : null}
      </section>
    </main>
  )
}

function WorkerApp({ session, onLogout }) {
  return (
    <main className="auth-shell">
      <section className="auth-panel worker-panel">
        <div>
          <span className="eyebrow">Funcionario</span>
          <h1>{session.worker.workName}</h1>
          <p className="session-line">
            {session.worker.name} · {session.worker.crewLabel}
          </p>
        </div>
        <div className="goal-list">
          <article className="goal-item">
            <div>
              <strong>Meta do dia</strong>
              <span>Consultar metas reais via /goals/worker/today quando houver metas cadastradas.</span>
            </div>
            <StatusBadge label="Em andamento" />
          </article>
          <article className="goal-item">
            <div>
              <strong>Registro fotografico</strong>
              <span>Primeira API aceita URL da foto; upload de arquivo entra na proxima etapa.</span>
            </div>
            <StatusBadge label="Em andamento" />
          </article>
        </div>
        <button type="button" className="secondary-button full-width" onClick={onLogout}>
          Sair
        </button>
      </section>
    </main>
  )
}

function Metric({ label, value, detail }) {
  return (
    <article className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  )
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(data.error || 'API request failed.')
  }

  return data
}

function normalizeApiWork(work) {
  return {
    id: work.id,
    name: work.name,
    manager: work.manager_name || 'Sem chefe definido',
    crew: 'Equipe vinculada',
    stage: work.stage,
    progress: work.progress,
    deadline: work.deadline ? new Date(work.deadline).toLocaleDateString('pt-BR') : 'Sem prazo',
    budget: Math.round((work.budget_cents || 0) / 100),
    spent: 0,
    delayRisk: work.progress < 45 ? 'alto' : work.progress < 75 ? 'medio' : 'baixo',
    weatherImpact: 0,
  }
}

function StatusBadge({ label }) {
  const className = label === 'Atrasada' ? 'late' : label === 'Concluida' ? 'done' : 'active'

  return <span className={`status-badge ${className}`}>{label}</span>
}

export default App
