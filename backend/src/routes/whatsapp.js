import { createHmac, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'
import { webhookLimiter, whatsappSendLimiter } from '../lib/rateLimit.js'
import { decryptPhone, normalizePhone, phoneFingerprint } from '../lib/workerPhone.js'

export const whatsappRouter = Router()

const graphVersion = process.env.WHATSAPP_GRAPH_VERSION || 'v22.0'
const graphBase = `https://graph.facebook.com/${graphVersion}`

function configured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)
}

function assertSignature(req) {
  const secret = process.env.WHATSAPP_APP_SECRET
  if (!secret) return process.env.NODE_ENV !== 'production'
  const header = req.get('x-hub-signature-256') || ''
  const expected = `sha256=${createHmac('sha256', secret).update(req.rawBody || '').digest('hex')}`
  return header.length === expected.length && timingSafeEqual(Buffer.from(header), Buffer.from(expected))
}

async function graphRequest(path, options = {}) {
  if (!configured()) throw Object.assign(new Error('WhatsApp não configurado. Defina as credenciais no .env.'), { status: 503 })
  const response = await fetch(`${graphBase}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, ...options.headers },
  })
  if (!response.ok) {
    const body = await response.text()
    throw Object.assign(new Error(`WhatsApp Graph API: ${body}`), { status: 502 })
  }
  return response
}

whatsappRouter.get('/webhook', (req, res) => {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
  if (verifyToken && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === verifyToken) {
    return res.status(200).send(req.query['hub.challenge'])
  }
  return res.sendStatus(403)
})

whatsappRouter.post('/webhook', webhookLimiter, async (req, res, next) => {
  try {
    if (!assertSignature(req)) return res.sendStatus(401)
    const changes = req.body?.entry?.flatMap((entry) => entry.changes || []) || []
    const values = changes.map((change) => change.value).filter(Boolean)
    const contacts = Object.fromEntries(values.flatMap((value) => (value.contacts || []).map((contact) => [contact.wa_id, contact])))
    const messages = values.flatMap((value) => value.messages || [])
    await Promise.all(messages.map((message) => {
      const media = message.image || message.document || message.video || {}
      return query(
        `INSERT INTO whatsapp_messages (provider_message_id, phone_number, contact_name, message_type, body, media_id, media_mime_type, media_caption, raw_payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (provider_message_id) DO NOTHING`,
        [message.id, String(message.from || '').slice(-4), contacts[message.from]?.profile?.name || null, message.type || 'unknown', message.text?.body || null,
          media.id || null, media.mime_type || null, media.caption || null, message],
      )
    }))
    return res.sendStatus(200)
  } catch (error) { return next(error) }
})

whatsappRouter.get('/media/:mediaId', requireUser, requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const metadata = await graphRequest(`/${encodeURIComponent(req.params.mediaId)}`)
    const { url, mime_type: mimeType } = await metadata.json()
    const media = await fetch(url, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` } })
    if (!media.ok || !media.body) throw Object.assign(new Error('Não foi possível baixar a mídia do WhatsApp.'), { status: 502 })
    res.setHeader('Content-Type', mimeType || 'application/octet-stream')
    return res.send(Buffer.from(await media.arrayBuffer()))
  } catch (error) { return next(error) }
})

whatsappRouter.post('/goals/:goalId/send', requireUser, requireRole('admin', 'site_manager'), whatsappSendLimiter, async (req, res, next) => {
  try {
    const { to } = req.body
    if (!to) return res.status(400).json({ error: 'Informe o número cadastrado do pedreiro, com DDI e somente dígitos.' })
    const goal = await query(
      `SELECT daily_goals.title, daily_goals.description, daily_goals.target_date, works.name AS work_name, works.manager_id
       FROM daily_goals JOIN works ON works.id = daily_goals.work_id WHERE daily_goals.id = $1`,
      [req.params.goalId],
    )
    if (!goal.rows[0]) return res.status(404).json({ error: 'Meta não encontrada.' })
    if (req.user.role === 'site_manager' && goal.rows[0].manager_id !== req.user.id) return res.status(403).json({ error: 'Você só pode enviar metas das suas obras.' })
    const item = goal.rows[0]
    const phone = normalizePhone(to)
    const worker = await query(
      `SELECT workers.phone_encrypted
       FROM team_members JOIN workers ON workers.id = team_members.worker_id
       JOIN daily_goals ON daily_goals.team_id = team_members.team_id
       WHERE daily_goals.id = $1 AND workers.worker_type = 'mason' AND workers.phone_hash = $2`,
      [req.params.goalId, phoneFingerprint(phone)],
    )
    if (!worker.rows[0]) return res.status(403).json({ error: 'O número não pertence a um pedreiro da equipe desta meta.' })
    const text = `Meta da obra ${item.work_name}\n${item.title}\nPrazo: ${item.target_date}${item.description ? `\n${item.description}` : ''}`
    const response = await graphRequest(`/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: decryptPhone(worker.rows[0].phone_encrypted), type: 'text', text: { body: text } }),
    })
    return res.status(201).json({ sent: true, provider: await response.json() })
  } catch (error) { return next(error) }
})
