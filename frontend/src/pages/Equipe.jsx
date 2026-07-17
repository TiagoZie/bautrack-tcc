import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from '../components/sidebar'
import QrCode from '../components/QrCode'
import { apiRequest } from '../services/api'

function Equipe({ session }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [workers, setWorkers] = useState([])
  const [teams, setTeams] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedWorkers, setSelectedWorkers] = useState([])
  const [workerTeamIds, setWorkerTeamIds] = useState([])
  const [qrCode, setQrCode] = useState('')

  const loadData = useCallback(async () => {
    try {
      const [workersData, teamsData] = await Promise.all([
        apiRequest('/workers', { token: session.token }),
        apiRequest('/teams', { token: session.token }),
      ])
      setWorkers(workersData.workers || [])
      setTeams(teamsData.teams || [])
    } catch (err) { setError(err.message) }
  }, [session.token])

  useEffect(() => {
    const timer = window.setTimeout(() => { loadData() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadData])

  async function handleWorkerSubmit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setError(''); setSuccess(''); setQrCode(''); setIsSubmitting(true)
    try {
      const data = await apiRequest('/workers', {
        method: 'POST', token: session.token,
        body: { name: form.get('name'), workerType: form.get('workerType'), phone: form.get('phone'), teamIds: workerTeamIds },
      })
      formElement.reset(); setWorkerTeamIds([])
      setQrCode(data.qrCode || '')
      setSuccess(`${data.worker.name} foi cadastrado. Agora inclua-o em uma equipe.`)
      await loadData()
    } catch (err) { setError(err.message) } finally { setIsSubmitting(false) }
  }

  async function handleTeamSubmit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setError(''); setSuccess(''); setIsSubmitting(true)
    try {
      await apiRequest('/teams', { method: 'POST', token: session.token, body: { name: form.get('name'), workerIds: selectedWorkers } })
      formElement.reset(); setSelectedWorkers([])
      setSuccess('Equipe criada e pronta para ser vinculada a uma obra.')
      await loadData()
    } catch (err) { setError(err.message) } finally { setIsSubmitting(false) }
  }

  function toggleWorker(id) {
    setSelectedWorkers((current) => current.includes(id) ? current.filter((workerId) => workerId !== id) : [...current, id])
  }

  function toggleWorkerTeam(id) {
    setWorkerTeamIds((current) => current.includes(id) ? current.filter((teamId) => teamId !== id) : [...current, id])
  }

  async function handleDelete(path, message) {
    if (!window.confirm(message)) return
    setError('')
    try { await apiRequest(path, { method: 'DELETE', token: session.token }); await loadData() } catch (err) { setError(err.message) }
  }

  return <main className="app-shell"><Sidebar /><section className="workspace">
    <header className="topbar"><div><span className="eyebrow">Equipe</span><h1>Pedreiros e equipes</h1></div><div className="topbar-actions"><button type="button" className="secondary-button" onClick={() => navigate('/')}>Voltar</button></div></header>
    {error ? <p className="form-error">{error}</p> : null}
    {success ? <p className="form-success">{success}</p> : null}
    <section className="content-grid">
      <section className="panel form-panel"><form className="auth-form" onSubmit={handleWorkerSubmit}>
        <div><span className="eyebrow">1. Pessoas</span><h2>Cadastrar trabalhador</h2></div>
        <label>Nome<input name="name" required /></label>
        <label>Função<select name="workerType" defaultValue="mason"><option value="mason">Pedreiro</option><option value="helper">Ajudante</option></select></label>
        <label>WhatsApp<input name="phone" inputMode="numeric" placeholder="5542999999999" required /></label>
        <p className="helper-text">O número é criptografado no servidor e só ele poderá responder às mensagens da meta.</p>
        {teams.length ? <div className="people-list"><span className="helper-text">Incluir também em equipes existentes:</span>{teams.map((team) => <label className="person-row" key={team.id}><span><input type="checkbox" checked={workerTeamIds.includes(team.id)} onChange={() => toggleWorkerTeam(team.id)} /> {team.name}</span></label>)}</div> : null}
        <button type="submit" className="primary-button" disabled={isSubmitting}>Cadastrar trabalhador</button>
      </form>{qrCode ? <div className="team-qr-card"><strong>QR de acesso criado</strong><QrCode value={qrCode} label="QR do trabalhador" /><code>{qrCode}</code></div> : null}</section>
      <section className="panel form-panel"><form className="auth-form" onSubmit={handleTeamSubmit}>
        <div><span className="eyebrow">2. Equipes</span><h2>Montar equipe</h2></div>
        <label>Nome da equipe<input name="name" placeholder="Ex: Equipe alvenaria" required /></label>
        <span className="helper-text">Selecione os integrantes:</span>
        <div className="people-list">{workers.map((worker) => <label className="person-row" key={worker.id}><span><input type="checkbox" checked={selectedWorkers.includes(worker.id)} onChange={() => toggleWorker(worker.id)} /> {worker.name} · {worker.worker_type === 'mason' ? 'Pedreiro' : 'Ajudante'}</span></label>)}</div>
        <button type="submit" className="primary-button" disabled={isSubmitting || !selectedWorkers.length}>Criar equipe</button>
      </form></section>
    </section>
    <section className="panel people-panel"><div className="panel-heading"><div><span className="eyebrow">Cadastrados</span><h2>Trabalhadores</h2></div></div>
      <div className="people-list">{workers.length ? workers.map((worker) => <div className="person-row" key={worker.id}><div><strong>{worker.name}</strong><span>{worker.worker_type === 'mason' ? 'Pedreiro' : 'Ajudante'} · WhatsApp final {worker.phone_last4 || '—'} · {worker.team_names?.join(', ') || 'Sem equipe'}</span></div><button type="button" className="danger-button" onClick={() => handleDelete(`/workers/${worker.id}`, `Excluir ${worker.name}? Os vínculos, QR e envios dele também serão removidos.`)}>Excluir {worker.worker_type === 'mason' ? 'pedreiro' : 'ajudante'}</button></div>) : <p className="empty-state">Nenhum trabalhador cadastrado.</p>}</div>
    </section>
    <section className="panel people-panel"><div className="panel-heading"><div><span className="eyebrow">Grupos</span><h2>Equipes</h2></div></div>
      <div className="people-list">{teams.length ? teams.map((team) => <div className="person-row" key={team.id}><div><strong>{team.name}</strong><span>{team.members_count} integrante(s)</span></div><button type="button" className="danger-button" onClick={() => handleDelete(`/teams/${team.id}`, `Excluir a equipe ${team.name}?`)}>Excluir</button></div>) : <p className="empty-state">Crie uma equipe para vinculá-la às obras e metas.</p>}</div>
    </section>
  </section></main>
}

export default Equipe
