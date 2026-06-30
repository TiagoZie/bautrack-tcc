import { useState } from 'react'
import logo from '../assets/logo_maior.png'

function AuthGate({ error, onUserLogin, onWorkerEntry, setError }) {
  const [mode, setMode] = useState('user')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleUserSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    const form = new FormData(event.currentTarget)

    try {
      await onUserLogin({
        email: form.get('email'),
        password: form.get('password'),
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleWorkerSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    const form = new FormData(event.currentTarget)

    try {
      await onWorkerEntry({
        code: form.get('code'),
        workerName: form.get('workerName'),
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <img src={logo} className="brand-logo" alt="Bautrack" />
          <div>
            <strong>Bautrack</strong>
            <span>Gestao de obras</span>
          </div>
        </div>

        <div className="segmented-control auth-tabs" aria-label="Tipo de acesso">
          <button
            type="button"
            className={mode === 'user' ? 'is-active' : ''}
            onClick={() => setMode('user')}
          >
            Gestor
          </button>
          <button
            type="button"
            className={mode === 'worker' ? 'is-active' : ''}
            onClick={() => setMode('worker')}
          >
            Equipe
          </button>
        </div>

        {error ? <p className="form-error">{error}</p> : null}

        {mode === 'user' ? (
          <form className="auth-form" onSubmit={handleUserSubmit}>
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Senha
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button type="submit" className="primary-button" disabled={isSubmitting}>
              Entrar
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={handleWorkerSubmit}>
            <label>
              Codigo
              <input name="code" autoComplete="one-time-code" required />
            </label>
            <label>
              Nome
              <input name="workerName" autoComplete="name" required />
            </label>
            <button type="submit" className="primary-button" disabled={isSubmitting}>
              Acessar obra
            </button>
          </form>
        )}
      </section>
    </main>
  )
}

export default AuthGate
