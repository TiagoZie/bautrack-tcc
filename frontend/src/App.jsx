import { useState } from 'react'
import Dashboard from "./pages/dashboard.jsx"


function App() {
  const [session, setSession] = useState(null)
  const [authError, setAuthError] = useState('')

  async function handleUserLogin(credentials) {
    setAuthError('')

    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: credentials,
    })

    setSession({
      type: 'user',
      token: data.token,
      user: data.user
    })
  }


  async function handleWorkerEntry(entry) {
    setAuthError('')

    const data = await apiRequest('/auth/worker-entry', {
      method: 'POST',
      body: entry,
    })

    setSession({
      type: 'worker',
      token: data.token,
      worker: data.worker
    })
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


  if (session.type === "worker") {
    return (
      <WorkerApp
        session={session}
        onLogout={() => setSession(null)}
      />
    )
  }


  return (
    <Dashboard
      session={session}
      setSession={setSession}
    />
  )
}


export default App