import { Router } from 'express'
import { query } from '../db/pool.js'

export const whatsappRouter = Router()

whatsappRouter.get('/webhook', (req, res) => {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
  if (verifyToken && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === verifyToken) {
    return res.status(200).send(req.query['hub.challenge'])
  }
  return res.sendStatus(403)
})

whatsappRouter.post('/webhook', async (req, res, next) => {
  try {
    const changes = req.body?.entry?.flatMap((entry) => entry.changes || []) || []
    const values = changes.map((change) => change.value).filter(Boolean)
    const contacts = Object.fromEntries(values.flatMap((value) => (value.contacts || []).map((contact) => [contact.wa_id, contact])))
    const messages = values.flatMap((value) => value.messages || [])
    await Promise.all(messages.map((message) => query(
      `INSERT INTO whatsapp_messages (provider_message_id, phone_number, contact_name, message_type, body, raw_payload)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (provider_message_id) DO NOTHING`,
      [message.id, message.from, contacts[message.from]?.profile?.name || null, message.type || 'unknown', message.text?.body || null, message],
    )))
    return res.sendStatus(200)
  } catch (error) { return next(error) }
})
