import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from '../components/sidebar'
import { apiRequest } from '../services/api'

function Equipe({ session }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [users, setUsers] = useState([])

  async function loadUsers() {
    try {
      const data = await apiRequest('/users', { token: session.token })
      setUsers(data.users || [])
    } catch (err) { setError(err.message) }
  }

  useEffect(() => {
    let mounted = true
    apiRequest('/users', { token: session.token })
      .then((data) => { if (mounted) setUsers(data.users || []) })
      .catch((err) => { if (mounted) setError(err.message) })
    return () => { mounted = false }
  }, [session.token])

  async function handleSubmit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setError('')
    setSuccess('')
    setIsSubmitting(true)
    try {
      await apiRequest('/users', {
        method: 'POST', token: session.token,
        body: { name: form.get('name'), email: form.get('email'), password: form.get('password'), role: 'site_manager' },
      })
      formElement.reset()
      setSuccess('Diretor criado. Ele já poderá ser selecionado ao cadastrar uma obra.')
      await loadUsers()
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleDeleteUser(user) {
    if (!window.confirm(`Excluir ${user.name}? Esta ação remove também o QR e os vínculos dele.`)) return
    setError('')
    try {
      await apiRequest(`/users/${user.id}`, { method: 'DELETE', token: session.token })
      setSuccess(`${user.name} foi removido.`)
      await loadUsers()
    } catch (err) { setError(err.message) }
  }

  return <main className="app-shell"><Sidebar /><section className="workspace">
    <header className="topbar"><div><span className="eyebrow">Equipe</span><h1>Diretores de obra</h1></div><div className="topbar-actions"><button type="button" className="secondary-button" onClick={() => navigate('/')}>Voltar</button></div></header>
    {error ? <p className="form-error">{error}</p> : null}
    {success ? <p className="form-success">{success}</p> : null}
    <section className="panel form-panel"><form className="auth-form" onSubmit={handleSubmit}>
      <p className="helper-text">Cadastre diretores antes de criar as obras.</p>
      <label>Nome<input name="name" required /></label>
      <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
      <label>Senha inicial<input name="password" type="password" minLength="6" autoComplete="new-password" required /></label>
      <button type="submit" className="primary-button" disabled={isSubmitting}>Criar diretor</button>
    </form></section>
    <section className="panel people-panel"><div className="panel-heading"><div><span className="eyebrow">Pessoas cadastradas</span><h2>Equipe</h2></div></div>
      <div className="people-list">{users.map((user) => <div className="person-row" key={user.id}><div><strong>{user.name}</strong><span>{user.role === 'site_manager' ? 'Diretor' : user.role === 'mason' ? 'Pedreiro' : user.role === 'helper' ? 'Ajudante' : 'Administrador'}</span></div>{user.id !== session.user.id ? <button type="button" className="danger-button" onClick={() => handleDeleteUser(user)}>Excluir</button> : <span className="helper-text">Sua conta</span>}</div>)}</div>
    </section>
  </section></main>
}

export default Equipe
