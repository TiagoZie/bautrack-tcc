import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { accessCodesRouter } from './routes/accessCodes.js'
import { authRouter } from './routes/auth.js'
import { goalsRouter } from './routes/goals.js'
import { usersRouter } from './routes/users.js'
import { worksRouter } from './routes/works.js'
import { expensesRouter } from './routes/expenses.js'
import { whatsappRouter } from './routes/whatsapp.js'
import { weatherRouter } from './routes/weather.js'
import { apiLimiter } from './lib/rateLimit.js'
import { teamsRouter } from './routes/teams.js'
import { workersRouter } from './routes/workers.js'
import { startWppConnect } from './lib/wppconnect.js'

const app = express()
const port = Number(process.env.PORT || 3333)
const frontendOrigin = process.env.FRONTEND_ORIGIN

if (!process.env.DATABASE_URL || !frontendOrigin) {
  throw new Error('DATABASE_URL and FRONTEND_ORIGIN environment variables are required.')
}

console.log("CORS liberado para:", frontendOrigin)

// Enable only when the deployment sits behind one trusted reverse proxy.
if (process.env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1)
}

const allowedOrigins = [
  'http://localhost:5173', //REMOver NA PRODUçÂo!!!!!!
  'http://127.0.0.1:5173', //REMOver NA PRODUçÂo!!!!!!
  'https://bautrack.com.br',
  'https://www.bautrack.com.br',
  'https://bautrack-tcc.vercel.app',
]

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true)
      } else {
        callback(new Error('Not allowed by CORS'))
      }
    },
    credentials: true,
  }),
)

app.disable('x-powered-by')
app.use(helmet())
app.use(express.json({ limit: '2mb', verify: (req, _res, buffer) => { req.rawBody = buffer } }))
app.use(apiLimiter)

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'bautrack-api' })
})

app.use('/auth', authRouter)
app.use('/users', usersRouter)
app.use('/works', worksRouter)
app.use('/expenses', expensesRouter)
app.use('/access-codes', accessCodesRouter)
app.use('/goals', goalsRouter)
app.use('/whatsapp', whatsappRouter)
app.use('/weather', weatherRouter)
app.use('/teams', teamsRouter)
app.use('/workers', workersRouter)

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` })
})

app.use((error, _req, res, _next) => {
  console.error(error)
  const status = error.status || 500
  const message = status >= 500 && process.env.NODE_ENV === 'production'
    ? 'Internal server error.'
    : error.message || 'Internal server error.'
  res.status(status).json({ error: message })
})

app.listen(port, () => {
  console.log(`Bautrack API running on http://127.0.0.1:${port}`)
  startWppConnect().catch((error) => console.error('Falha ao iniciar WPPConnect:', error.message))
})
