import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from '../components/sidebar'
import { apiRequest } from '../services/api'
import QrCode from '../components/QrCode'

const formatCurrency = (value) => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', maximumFractionDigits: 0,
}).format(value)

const todayIso = () => {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60_000
  return new Date(now - offset).toISOString().slice(0, 10)
}

function NovasObras({ session }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('work')
  const [users, setUsers] = useState([])
  const [selectedMasons, setSelectedMasons] = useState([])
  const [masonsCount, setMasonsCount] = useState(0)
  const [helpersCount, setHelpersCount] = useState(0)
  const [masonSalary, setMasonSalary] = useState(5000)
  const [helperSalary, setHelperSalary] = useState(1600)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [createdQrCode, setCreatedQrCode] = useState('')
  const [masonName, setMasonName] = useState('')
  const [isCreatingMason, setIsCreatingMason] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const directors = users.filter((user) => user.role === 'site_manager')
  const masons = users.filter((user) => user.role === 'mason')
  const monthlyLaborCost = useMemo(
    () => masonsCount * masonSalary + helpersCount * helperSalary,
    [masonsCount, masonSalary, helpersCount, helperSalary],
  )

  useEffect(() => {
    async function loadUsers() {
      try {
        const data = await apiRequest('/users', { token: session.token })
        setUsers(data.users || [])
      } catch (err) {
        setError(err.message)
      }
    }
    loadUsers()
  }, [session.token])

  function toggleMason(id) {
    setSelectedMasons((current) => current.includes(id)
      ? current.filter((masonId) => masonId !== id)
      : [...current, id])
  }

  async function handleWorkSubmit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setError('')
    setSuccess('')
    setIsSubmitting(true)
    try {
      await apiRequest('/works', {
        method: 'POST', token: session.token,
        body: {
          name: form.get('name'), address: form.get('address'), city: form.get('city'), managerId: form.get('managerId'),
          stage: form.get('stage'), progress: 0, deadline: form.get('deadline'),
          budgetCents: Math.round(Number(form.get('budget') || 0) * 100),
          masonIds: selectedMasons, masonCount: masonsCount, helpersCount,
          masonMonthlySalaryCents: Math.round(masonSalary * 100),
          helperMonthlySalaryCents: Math.round(helperSalary * 100),
        },
      })
      setSuccess(`Obra cadastrada. Custo mensal estimado de mão de obra: ${formatCurrency(monthlyLaborCost)}.`)
      formElement.reset()
      setSelectedMasons([])
      setMasonsCount(0)
      setHelpersCount(0)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleMasonCreate() {
    if (!masonName.trim()) {
      setError('Informe o nome do pedreiro.')
      return
    }
    setError('')
    setSuccess('')
    setCreatedQrCode('')
    setIsCreatingMason(true)
    try {
      const data = await apiRequest('/users', {
        method: 'POST', token: session.token,
        body: { name: masonName.trim(), role: 'mason' },
      })
      setUsers((current) => [{ ...data.user, qr_access_code: data.qrAccessCode }, ...current])
      setCreatedQrCode(data.qrAccessCode || '')
      setMasonName('')
      setSuccess('Pedreiro cadastrado. Selecione-o na aba “Nova obra” ao criar a obra.')
    } catch (err) {
      setError(err.message)
    } finally {
      setIsCreatingMason(false)
    }
  }

  async function handleDeleteMason(mason) {
    if (!window.confirm(`Excluir o pedreiro ${mason.name}? O QR dele será invalidado.`)) return
    setError('')
    try {
      await apiRequest(`/users/${mason.id}`, { method: 'DELETE', token: session.token })
      setUsers((current) => current.filter((user) => user.id !== mason.id))
      setSelectedMasons((current) => current.filter((id) => id !== mason.id))
      setSuccess(`${mason.name} foi removido.`)
    } catch (err) { setError(err.message) }
  }

  return (
    <main className="app-shell">
      <Sidebar />
      <section className="workspace">
        <header className="topbar">
          <div><span className="eyebrow">Cadastro</span><h1>Obras e acessos</h1></div>
          <div className="topbar-actions"><button type="button" className="secondary-button" onClick={() => navigate('/')}>Voltar</button></div>
        </header>

        <div className="segmented-control page-tabs" aria-label="Área de cadastro">
          <button type="button" className={tab === 'work' ? 'is-active' : ''} onClick={() => setTab('work')}>Nova obra</button>
          <button type="button" className={tab === 'accounts' ? 'is-active' : ''} onClick={() => setTab('accounts')}>Cadastrar pedreiro</button>
        </div>

        {error ? <p className="form-error">{error}</p> : null}
        {success ? <p className="form-success">{success}</p> : null}

        {tab === 'work' ? (
          <section className="panel form-panel">
            <form className="auth-form" onSubmit={handleWorkSubmit}>
              <label>Nome da obra<input name="name" required /></label>
              <label>Endereço<input name="address" /></label>
              <label>Cidade
                <select name="city" defaultValue="São João do Triunfo" required>
                  <option>São João do Triunfo</option><option>Rio Claro do Sul</option><option>São Mateus do Sul</option>
                </select>
              </label>
              <label>Diretor responsável
                <select name="managerId" defaultValue=""><option value="">Selecione um diretor</option>{directors.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select>
              </label>
              <label>Etapa<select name="stage" defaultValue="planejamento"><option value="planejamento">Planejamento</option><option value="fundacao">Fundação</option><option value="estrutura">Estrutura</option><option value="acabamento">Acabamento</option></select></label>
              <label>Prazo<input name="deadline" type="date" min={todayIso()} defaultValue={todayIso()} /></label>
              <label>Orçamento<input name="budget" type="number" min="0" step="0.01" defaultValue="0" /></label>

              <fieldset className="crew-fieldset">
                <legend>Equipe e gasto mensal de mão de obra</legend>
                <div className="crew-checkboxes">
                  <span className="helper-text">Pedreiros vinculados à obra</span>
                  {masons.length ? masons.map((mason) => <label key={mason.id} className="check-label"><input type="checkbox" checked={selectedMasons.includes(mason.id)} onChange={() => toggleMason(mason.id)} />{mason.name}</label>) : <p className="helper-text">Cadastre primeiro um pedreiro na segunda aba.</p>}
                </div>
                <div className="labor-inputs">
                  <label>Pedreiros<input type="number" min="0" value={masonsCount} onChange={(event) => setMasonsCount(Number(event.target.value) || 0)} /></label>
                  <label>Ajudantes<input type="number" min="0" value={helpersCount} onChange={(event) => setHelpersCount(Number(event.target.value) || 0)} /></label>
                  <label>Salário mensal do pedreiro<input type="number" min="0" step="0.01" value={masonSalary} onChange={(event) => setMasonSalary(Number(event.target.value) || 0)} /></label>
                  <label>Salário mensal do ajudante<input type="number" min="0" step="0.01" value={helperSalary} onChange={(event) => setHelperSalary(Number(event.target.value) || 0)} /></label>
                </div>
                <div className="labor-total"><span>{masonsCount} pedreiro(s) × {formatCurrency(masonSalary)} + {helpersCount} ajudante(s) × {formatCurrency(helperSalary)}</span><strong>Gasto mensal lançado no orçamento: {formatCurrency(monthlyLaborCost)}</strong></div>
              </fieldset>
              <button type="submit" className="primary-button" disabled={isSubmitting}>Salvar obra</button>
            </form>
          </section>
        ) : (
          <section className="panel form-panel"><div className="auth-form">
            <span className="eyebrow">Acesso por QR</span>
            <label>Nome do pedreiro<input value={masonName} onChange={(event) => setMasonName(event.target.value)} required /></label>
            <p className="helper-text">O QR é individual e poderá ser consultado novamente na página da obra.</p>
            <button type="button" className="primary-button" onClick={handleMasonCreate} disabled={isCreatingMason}>{isCreatingMason ? 'Gerando QR...' : 'Cadastrar e gerar QR'}</button>
            {createdQrCode ? <div className="mason-qr"><span>QR do pedreiro</span><QrCode value={createdQrCode} label="QR de acesso do pedreiro" /><strong>{createdQrCode}</strong></div> : null}
            <div className="people-list">{masons.map((mason) => <div className="person-row" key={mason.id}><strong>{mason.name}</strong><button type="button" className="danger-button" onClick={() => handleDeleteMason(mason)}>Excluir</button></div>)}</div>
          </div></section>
        )}
      </section>
    </main>
  )
}

export default NovasObras
