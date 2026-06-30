import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from '../components/sidebar'
import { apiRequest } from '../services/api'

function NovasObras({ session }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setIsSubmitting(true)

    const form = new FormData(event.currentTarget)
    const budget = Number(form.get('budget') || 0)

    try {
      await apiRequest('/works', {
        method: 'POST',
        token: session.token,
        body: {
          name: form.get('name'),
          address: form.get('address'),
          stage: form.get('stage'),
          progress: Number(form.get('progress') || 0),
          deadline: form.get('deadline'),
          budgetCents: Math.round(budget * 100),
        },
      })

      setSuccess('Obra cadastrada com sucesso.')
      event.currentTarget.reset()
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="app-shell">
      <Sidebar />

      <section className="workspace">
        <header className="topbar">
          <div>
            <span className="eyebrow">Cadastro</span>
            <h1>Adicionar obra</h1>
          </div>
          <div className="topbar-actions">
            <button type="button" className="secondary-button" onClick={() => navigate('/')}>
              Voltar
            </button>
          </div>
        </header>

        <section className="panel form-panel">
          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              Nome da obra
              <input name="name" required />
            </label>
            <label>
              Endereco
              <input name="address" />
            </label>
            <label>
              Etapa
              <select name="stage" defaultValue="planejamento">
                <option value="planejamento">Planejamento</option>
                <option value="fundacao">Fundacao</option>
                <option value="estrutura">Estrutura</option>
                <option value="acabamento">Acabamento</option>
              </select>
            </label>
            <label>
              Progresso inicial
              <input name="progress" type="number" min="0" max="100" defaultValue="0" />
            </label>
            <label>
              Prazo
              <input name="deadline" type="date" />
            </label>
            <label>
              Orcamento
              <input name="budget" type="number" min="0" step="0.01" defaultValue="0" />
            </label>

            {error ? <p className="form-error">{error}</p> : null}
            {success ? <p className="form-success">{success}</p> : null}

            <button type="submit" className="primary-button" disabled={isSubmitting}>
              Salvar obra
            </button>
          </form>
        </section>
      </section>
    </main>
  )
}

export default NovasObras
