import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { apiRequest } from './services/api'
import AuthGate from './pages/AuthGate'
import Dashboard from './pages/dashboard'
import NovasObras from './pages/novas_obras'
import WorkerApp from './pages/WorkerApp'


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
      <WorkerApp session={session} onLogout={() => setSession(null)} />
    )
  }


  return (
    <Routes>
      <Route path="/" element={<Dashboard session={session} setSession={setSession} />} />
      <Route path="/obras" element={<NovasObras session={session} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}


export default App
