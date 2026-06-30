import { useState } from 'react'

function WorkerApp({ session, onLogout }) {
  const [note, setNote] = useState('')

  return (
    <main className="auth-shell">
      <section className="auth-panel worker-panel">
        <span className="eyebrow">Acesso da equipe</span>
        <div>
          <h1>{session.worker.workName}</h1>
          <p className="helper-text">
            {session.worker.name} · {session.worker.crewLabel}
          </p>
        </div>

        <form className="auth-form">
          <label>
            Registro do dia
            <textarea
              aria-label="Registro do dia"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Descreva andamento, impedimentos ou materiais usados."
            />
          </label>
          <button type="button" className="primary-button">
            Enviar atualizacao
          </button>
        </form>

        <button type="button" className="secondary-button" onClick={onLogout}>
          Sair
        </button>
      </section>
    </main>
  )
}

export default WorkerApp
