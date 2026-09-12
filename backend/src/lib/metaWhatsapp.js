import { createHmac, timingSafeEqual } from 'crypto'
import { query } from '../db/pool.js'
import { normalizePhone, phoneFingerprint } from './workerPhone.js'
import { buildGoalResponsePrompt, mapGoalResponseCode } from './whatsappStatus.js'
import { downloadMedia } from './whatsappProvider.js'
import { savePhotoBuffer } from './mediaStorage.js'

function getVerifyToken(env = process.env) {
  return env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || ''
}

export function verifyWebhookRequest({ query = {}, env = process.env } = {}) {
  if (query.hub_mode === 'subscribe' && query.hub_verify_token === getVerifyToken(env)) {
    return query.hub_challenge
  }
  return null
}

export function verifyWebhookSignature({ rawBody, signature, env = process.env } = {}) {
  const appSecret = env.WHATSAPP_APP_SECRET
  if (!appSecret || !rawBody || !signature?.startsWith('sha256=')) return false

  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`
  const received = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)

  return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer)
}

// Alguns intermediários compatíveis com a Cloud API, como a Datafy, não
// encaminham o header x-hub-signature-256. A aceitação sem assinatura precisa
// ser uma escolha explícita no ambiente, nunca o comportamento padrão.
export function allowsUnsignedWebhook(env = process.env) {
  return env.WHATSAPP_WEBHOOK_ALLOW_UNSIGNED === 'true'
}

export function verifyIncomingWebhook({ rawBody, signature, env = process.env } = {}) {
  // Se o provedor enviou uma assinatura, ela sempre precisa ser válida. A flag
  // abaixo só cobre provedores que comprovadamente não enviam esse header.
  if (signature) return verifyWebhookSignature({ rawBody, signature, env })
  return allowsUnsignedWebhook(env)
}

export function normalizeMetaPhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('55')) return digits
  return `55${digits}`
}

function getPhoneFromEntry(entry) {
  const phoneNumber = entry?.changes?.[0]?.value?.metadata?.display_phone_number || entry?.changes?.[0]?.value?.metadata?.phone_number_id || ''
  const from = entry?.changes?.[0]?.value?.messages?.[0]?.from || entry?.changes?.[0]?.value?.statuses?.[0]?.recipient_id || ''
  return { phoneNumber, from }
}

function getMessageBody(entry) {
  const message = entry?.changes?.[0]?.value?.messages?.[0]
  if (!message) return null
  if (message.type === 'text') return message.text?.body || null
  if (message.type === 'image') return message.image?.caption || null
  return null
}

async function storeIncomingMessage({ from, phoneNumber, body, messageId, raw }) {
  const normalizedPhone = normalizePhone(normalizeMetaPhone(from))
  const fingerprint = phoneFingerprint(normalizedPhone)
  const workerResult = await query('SELECT id, name FROM workers WHERE phone_hash = $1 AND whatsapp_enabled = true', [fingerprint])
  let worker = workerResult.rows[0]

  // Algumas contas da API oficial informam uma variação do número no campo
  // `from`. Como fallback, usamos os quatro últimos dígitos somente quando há
  // um único trabalhador habilitado com meta ativa enviada no dia.
  if (!worker) {
    const candidates = await query(
      `SELECT workers.id, workers.name
       FROM workers
       WHERE workers.phone_last4 = $1
         AND workers.whatsapp_enabled = true
         AND EXISTS (
           SELECT 1
           FROM whatsapp_sends
           JOIN daily_goals ON daily_goals.id = whatsapp_sends.daily_goal_id
           WHERE whatsapp_sends.worker_id = workers.id
             AND daily_goals.target_date = CURRENT_DATE
             AND daily_goals.status IN ('pending', 'under_review')
         )`,
      [normalizedPhone.slice(-4)],
    )
    if (candidates.rows.length === 1) {
      worker = candidates.rows[0]
      console.warn(`[WhatsApp Webhook] Trabalhador associado pelo final ${normalizedPhone.slice(-4)} à meta ativa.`)
    } else {
      console.warn(`[WhatsApp Webhook] Não foi possível associar o final ${normalizedPhone.slice(-4)} (${candidates.rows.length} candidato(s) com meta ativa))`)
    }
  }

  if (!worker) return { worker: null, reason: 'worker_not_found' }

  const text = (body || '').trim()
  const image = Boolean(raw?.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.type === 'image')

  await query(
    `INSERT INTO whatsapp_messages (provider_message_id, phone_number, contact_name, message_type, body, media_id, media_mime_type, media_caption, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (provider_message_id) DO NOTHING`,
    [messageId, normalizedPhone.slice(-4), worker.name, image ? 'image' : 'text', text || null, image ? messageId : null, null, null, raw],
  )

  return { worker, reason: null }
}

export async function processMetaWebhook(payload) {
  const entry = payload?.entry?.[0]
  if (!entry) return { processed: false }

  const change = entry.changes?.[0]
  const value = change?.value
  if (!value) return { processed: false }

  const message = value.messages?.[0]
  const status = value.statuses?.[0]

  if (message) {
    const { phoneNumber, from } = getPhoneFromEntry({ changes: [{ value }] })
    const body = getMessageBody({ changes: [{ value }] })
    const incoming = await storeIncomingMessage({ from, phoneNumber, body, messageId: message.id, raw: payload })
    const worker = incoming.worker
    if (!worker) return { processed: true, stored: false, reason: incoming.reason }

    const goals = await query(
      `SELECT daily_goals.id
       FROM daily_goals
       JOIN whatsapp_sends ON whatsapp_sends.daily_goal_id = daily_goals.id
       WHERE whatsapp_sends.worker_id = $1
         AND daily_goals.target_date = CURRENT_DATE
         AND daily_goals.status IN ('pending', 'under_review')
       ORDER BY whatsapp_sends.sent_at DESC NULLS LAST, daily_goals.created_at DESC
       LIMIT 1`,
      [worker.id],
    )

    for (const goal of goals.rows) {
      const response = mapGoalResponseCode(body || message.image?.caption || '')

      if (message.type === 'image') {
        // A confirmação de recebimento da foto não depende do download do arquivo.
        // Isso permite acompanhar a evidência mesmo quando o provedor restringe
        // temporariamente o acesso à URL da mídia.
        await query(`UPDATE daily_goals SET status = 'under_review', status_updated_at = now() WHERE id = $1 AND status = 'pending'`, [goal.id])
        try {
          const { buffer, mimeType } = await downloadMedia(message.image.id)
          const photoUrl = await savePhotoBuffer(buffer, mimeType)
          await query('INSERT INTO progress_photos (daily_goal_id, photo_url, note) VALUES ($1, $2, $3)', [goal.id, photoUrl, message.image?.caption || null])
        } catch (error) {
          console.error(`[Meta Webhook] Erro ao baixar foto ${message.image.id} da meta ${goal.id}:`, error.message)
        }
      }

      if (response) {
        await query(`INSERT INTO whatsapp_goal_responses (daily_goal_id, worker_id, response_code) VALUES ($1, $2, $3)
                     ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET response_code = EXCLUDED.response_code, received_at = now()`, [goal.id, worker.id, response.responseCode])
        await query('UPDATE daily_goals SET status = $1, status_updated_at = now() WHERE id = $2', [response.status, goal.id])
      }
    }

    return { processed: true, stored: true, workerId: worker.id, goalId: goals.rows[0]?.id || null }
  }

  if (status) {
    const recipientId = status.recipient_id || ''
    const normalizedPhone = normalizePhone(normalizeMetaPhone(recipientId))
    const workerResult = await query('SELECT id FROM workers WHERE phone_hash = $1 AND whatsapp_enabled = true', [phoneFingerprint(normalizedPhone)])
    const worker = workerResult.rows[0]
    if (!worker) return { processed: true, stored: false, reason: 'worker_not_found' }

    await query(
      `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, provider_message_id, sent_at, error_message)
       VALUES ($1, $2, $3, $4, $5, now(), NULL)
       ON CONFLICT (daily_goal_id, worker_id) DO UPDATE
         SET status = EXCLUDED.status, provider_message_id = EXCLUDED.provider_message_id, sent_at = now(), error_message = NULL`,
      [null, worker.id, normalizedPhone.slice(-4), status.status || 'unknown', status.id || null],
    )
    return { processed: true, stored: true, workerId: worker.id }
  }

  return { processed: true, stored: false }
}
