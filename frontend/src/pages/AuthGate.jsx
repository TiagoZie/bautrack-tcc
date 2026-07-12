import { useState } from 'react'
import logo from '../assets/logo_maior.png'

function AuthGate({ error, onUserLogin, setError }) {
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

  async function handleMasonQrSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await onUserLogin({ qrCode: form.get('code') })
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
          <button type="button" className={mode === 'masonQr' ? 'is-active' : ''} onClick={() => setMode('masonQr')}>
            QR da equipe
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
          <form className="auth-form" onSubmit={handleMasonQrSubmit}>
            <label>Código do QR<input name="code" autoComplete="one-time-code" required /></label>
            <p className="helper-text">Acesso individual de pedreiros e ajudantes.</p>
            <button type="submit" className="primary-button" disabled={isSubmitting}>Entrar com QR</button>
          </form>
        )}
      </section>
    </main>
  )
}

export default AuthGate
