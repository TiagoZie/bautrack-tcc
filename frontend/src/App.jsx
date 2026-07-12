import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { apiRequest } from './services/api'
import AuthGate from './pages/AuthGate'
import Dashboard from './pages/dashboard'
import NovasObras from './pages/novas_obras'
import WorkerApp from './pages/WorkerApp'
import Equipe from './pages/Equipe'


function App() {
  const [session, setSession] = useState(null)
  const [authError, setAuthError] = useState('')

  async function handleUserLogin(credentials) {
    setAuthError('')

    const data = await apiRequest(credentials.qrCode ? '/auth/mason-qr-login' : '/auth/login', {
      method: 'POST',
      body: credentials.qrCode ? { code: credentials.qrCode } : credentials,
    })

    setSession(data.user?.role === 'helper'
      ? { type: 'worker', token: data.token, worker: { name: data.user.name, workName: 'Acesso da equipe', crewLabel: 'Ajudante' } }
      : data.worker
      ? { type: 'worker', token: data.token, worker: data.worker }
      : { type: 'user', token: data.token, user: data.user })
  }

  if (!session) {
    return (
      <AuthGate
        error={authError}
        onUserLogin={handleUserLogin}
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
      <Route path="/equipe" element={<Equipe session={session} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}


export default App
