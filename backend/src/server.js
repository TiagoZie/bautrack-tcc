import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import path from 'path'
import { accessCodesRouter } from './routes/accessCodes.js'
import { authRouter } from './routes/auth.js'
import { goalsRouter } from './routes/goals.js'
import { usersRouter } from './routes/users.js'
import { worksRouter } from './routes/works.js'
import { expensesRouter } from './routes/expenses.js'
import { whatsappRouter } from './routes/whatsapp.js'
import { weatherRouter } from './routes/weather.js'
import { apiLimiter, webhookLimiter } from './lib/rateLimit.js'
import { teamsRouter } from './routes/teams.js'
import { workersRouter } from './routes/workers.js'
import { recordAllDailyProgressSnapshots } from './lib/progressSnapshots.js'
import { allowsUnsignedWebhook, processMetaWebhook, verifyIncomingWebhook, verifyWebhookRequest } from './lib/metaWhatsapp.js'


const app = express()
const port = Number(process.env.PORT || 3333)
const frontendOrigin = process.env.FRONTEND_ORIGIN

if (!process.env.DATABASE_URL || !frontendOrigin) {
  throw new Error('DATABASE_URL and FRONTEND_ORIGIN environment variables are required.')
}

if (process.env.NODE_ENV === 'production' && !process.env.WHATSAPP_APP_SECRET && !allowsUnsignedWebhook()) {
  throw new Error('WHATSAPP_APP_SECRET is required in production to verify WhatsApp webhooks.')
}

const allowedOrigins = frontendOrigin
  .split(',')
  .map(origin => origin.trim().replace(/\/$/, ''))
  .filter(Boolean)

console.log('Allowed Origins:', allowedOrigins)

app.use(
  cors({
    origin: (origin, callback) => {
      console.log('Origin recebida:', origin)

      if (!origin) {
        return callback(null, true)
      }

      const cleanOrigin = origin.replace(/\/$/, '')

      if (allowedOrigins.includes(cleanOrigin)) {
        return callback(null, true)
      }

      console.log('Origem bloqueada:', cleanOrigin)
      callback(new Error('Not allowed by CORS'))
    },
    credentials: false,
  }),
)

app.disable('x-powered-by')
app.use(helmet())
app.use(express.json({ limit: '2mb', verify: (req, _res, buffer) => { req.rawBody = buffer } }))
app.use(apiLimiter)
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')))

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'bautrack-api' })
})

const whatsappWebhookPaths = ['/webhooks/whatsapp', '/whatsapp/webhook']

function verifyWhatsappWebhook(req, res) {
  const challenge = verifyWebhookRequest({ query: req.query })
  if (challenge) {
    return res.status(200).send(challenge)
  }
  return res.status(403).send('Forbidden')
}

async function receiveWhatsappWebhook(req, res) {
  console.log("Provider:", process.env.WHATSAPP_PROVIDER)
  if (!verifyIncomingWebhook({ rawBody: req.rawBody, signature: req.get('x-hub-signature-256') })) {
    return res.status(403).json({ error: 'Invalid webhook signature.' })
  }

  try {
    const result = await processMetaWebhook(req.body)
    console.log(`[WhatsApp Webhook] Evento processado: ${result.stored ? 'associado' : `sem associação (${result.reason || 'evento de entrega'})`}${result.goalId ? ` · meta ${result.goalId}` : ''}`)
    return res.status(200).json({ ok: true })
  } catch (error) {
    console.error('[Meta Webhook] Erro:', error.message)
    return res.status(500).json({ error: 'Erro ao processar webhook' })
  }
}

app.get(whatsappWebhookPaths, webhookLimiter, verifyWhatsappWebhook)
app.post(whatsappWebhookPaths, webhookLimiter, receiveWhatsappWebhook)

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

  const saveDailyProgress = () => recordAllDailyProgressSnapshots()
    .catch((error) => console.error('[Progresso diário] Não foi possível registrar os snapshots:', error.message))

  saveDailyProgress()
  setInterval(saveDailyProgress, 60 * 60 * 1000)
})
