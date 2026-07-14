import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { accessCodesRouter } from './routes/accessCodes.js'
import { authRouter } from './routes/auth.js'
import { goalsRouter } from './routes/goals.js'
import { usersRouter } from './routes/users.js'
import { worksRouter } from './routes/works.js'
import { expensesRouter } from './routes/expenses.js'
import { whatsappRouter } from './routes/whatsapp.js'
import { weatherRouter } from './routes/weather.js'

const app = express()
const port = Number(process.env.PORT || 3333)
const frontendOrigin = process.env.FRONTEND_ORIGIN

console.log("CORS liberado para:", frontendOrigin)

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true,
  }),
)

app.use(express.json({ limit: '2mb', verify: (req, _res, buffer) => { req.rawBody = buffer } }))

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

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` })
})

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(error.status || 500).json({ error: error.message || 'Internal server error.' })
})

app.listen(port, () => {
  console.log(`Bautrack API running on http://127.0.0.1:${port}`)
})
