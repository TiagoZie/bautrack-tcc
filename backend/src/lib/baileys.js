import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import qrcode from 'qrcode-terminal'
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from '@whiskeysockets/baileys'
import { query } from '../db/pool.js'
import { decryptPhone, normalizePhone, phoneFingerprint } from './workerPhone.js'

let socket
let started = false
let scheduleRunning = false
let outboundQueue = Promise.resolve()

function envDelay(name, fallback) {
  const value = Number.parseInt(process.env[name], 10)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

const messageDelayMin = envDelay('BAILEYS_MESSAGE_DELAY_MIN_MS', 1_500)
const messageDelayMax = Math.max(messageDelayMin, envDelay('BAILEYS_MESSAGE_DELAY_MAX_MS', 3_500))
const reconnectDelay = envDelay('BAILEYS_RECONNECT_DELAY_MS', 5_000)

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function randomDelay(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1))
}

function enqueueOutbound(action) {
  const queuedAction = outboundQueue.then(async () => {
    await wait(randomDelay(messageDelayMin, messageDelayMax))
    return action()
  })
  // Uma falha de envio nao pode bloquear os proximos itens da fila.
  outboundQueue = queuedAction.catch(() => {})
  return queuedAction
}

async function handleIncoming(message) {
  if (message.key.fromMe || !message.message || message.key.remoteJid?.endsWith('@g.us')) return
  const phone = normalizePhone(message.key.remoteJid?.split('@')[0].split(':')[0])
  const workerResult = await query('SELECT id, name FROM workers WHERE phone_hash = $1 AND whatsapp_enabled = true', [phoneFingerprint(phone)])
  const worker = workerResult.rows[0]
  if (!worker) return // somente números previamente cadastrados podem responder
  const content = message.message
  const text = (content.conversation || content.extendedTextMessage?.text || '').trim()
  const image = content.imageMessage
  await query(
    `INSERT INTO whatsapp_messages (provider_message_id, phone_number, contact_name, message_type, body, media_id, media_mime_type, media_caption, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (provider_message_id) DO NOTHING`,
    [message.key.id, phone.slice(-4), worker.name, image ? 'image' : 'text', text || null, image ? message.key.id : null, image?.mimetype || null, image?.caption || null, content],
  )
  const goals = await query(
    `SELECT daily_goals.id FROM daily_goals JOIN team_members ON team_members.team_id = daily_goals.team_id
     WHERE team_members.worker_id = $1 AND daily_goals.target_date = CURRENT_DATE AND daily_goals.status = 'pending'`, [worker.id],
  )
  for (const goal of goals.rows) {
    if (image) {
      await query('INSERT INTO progress_photos (daily_goal_id, photo_url, note) VALUES ($1, $2, $3)', [goal.id, `baileys://${message.key.id}`, image.caption || null])
    } else if (['0', '1', '2'].includes(text)) {
      const status = text === '0' ? 'failed' : text === '1' ? 'delayed' : 'completed'
      await query(`INSERT INTO whatsapp_goal_responses (daily_goal_id, worker_id, response_code) VALUES ($1, $2, $3)
                   ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET response_code = EXCLUDED.response_code, received_at = now()`, [goal.id, worker.id, Number(text)])
      await query('UPDATE daily_goals SET status = $1 WHERE id = $2', [status, goal.id])
    }
  }
}

async function sendText(phone, text) {
  if (!socket) throw new Error('Baileys ainda não está conectado.')
  const activeSocket = socket
  return enqueueOutbound(() => activeSocket.sendMessage(`${phone}@s.whatsapp.net`, { text }))
}

async function sendMorningGoals() {
  const goals = await query(
    `SELECT daily_goals.id, daily_goals.title, daily_goals.description, works.name AS work_name, workers.id AS worker_id, workers.name AS worker_name, workers.phone_encrypted
     FROM daily_goals JOIN works ON works.id = daily_goals.work_id JOIN team_members ON team_members.team_id = daily_goals.team_id JOIN workers ON workers.id = team_members.worker_id
     LEFT JOIN whatsapp_sends ON whatsapp_sends.daily_goal_id = daily_goals.id AND whatsapp_sends.worker_id = workers.id
     WHERE daily_goals.target_date = CURRENT_DATE AND daily_goals.status = 'pending' AND workers.worker_type = 'mason' AND workers.whatsapp_enabled = true
       AND (whatsapp_sends.id IS NULL OR whatsapp_sends.status = 'failed')`,
  )
  for (const goal of goals.rows) {
    const phone = decryptPhone(goal.phone_encrypted)
    try {
      const sent = await sendText(phone, `Bom dia, Sr. ${goal.worker_name}!\nHoje, referente à obra ${goal.work_name}, a meta é: ${goal.title}.${goal.description ? `\n${goal.description}` : ''}\nEnvie uma foto do andamento até 17:15.`)
      await query(
        `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, provider_message_id, sent_at, error_message)
         VALUES ($1, $2, $3, 'sent', $4, now(), NULL)
         ON CONFLICT (daily_goal_id, worker_id) DO UPDATE
           SET status = 'sent', provider_message_id = EXCLUDED.provider_message_id, sent_at = now(), error_message = NULL`,
        [goal.id, goal.worker_id, phone.slice(-4), sent.key.id],
      )
    } catch (error) {
      await query(
        `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, error_message)
         VALUES ($1, $2, $3, 'failed', $4)
         ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET status = 'failed', error_message = EXCLUDED.error_message`,
        [goal.id, goal.worker_id, phone.slice(-4), error.message],
      )
    }
  }
}

async function sendReminders() {
  const sends = await query(`SELECT whatsapp_sends.id, daily_goals.title, workers.name, workers.phone_encrypted FROM whatsapp_sends JOIN daily_goals ON daily_goals.id = whatsapp_sends.daily_goal_id JOIN workers ON workers.id = whatsapp_sends.worker_id WHERE daily_goals.target_date = CURRENT_DATE AND daily_goals.status = 'pending' AND whatsapp_sends.status = 'sent' AND whatsapp_sends.reminder_sent_at IS NULL`)
  for (const item of sends.rows) {
    try {
      await sendText(decryptPhone(item.phone_encrypted), `Sr. ${item.name}, como ficou a meta “${item.title}”? Responda apenas: 0 = não foi possível concluir; 1 = em atraso; 2 = concluído.`)
      await query('UPDATE whatsapp_sends SET reminder_sent_at = now() WHERE id = $1', [item.id])
    } catch { /* tenta novamente no próximo ciclo */ }
  }
}

async function runSchedule() {
  if (!socket || scheduleRunning) return
  scheduleRunning = true
  try {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: process.env.WHATSAPP_TIMEZONE || 'America/Sao_Paulo' }))
    if (now.getHours() >= 7) await sendMorningGoals()
    if (now.getHours() >= 17) await sendReminders()
  } finally {
    scheduleRunning = false
  }
}

export async function startBaileys() {
  if (started || process.env.WHATSAPP_PROVIDER !== 'baileys') return
  started = true
  const authDir = path.resolve(process.env.WHATSAPP_AUTH_DIR || '.baileys-auth')
  await mkdir(authDir, { recursive: true })
  const { state, saveCreds } = await useMultiFileAuthState(authDir)
  const { version } = await fetchLatestBaileysVersion()
  socket = makeWASocket({ auth: state, version, syncFullHistory: false })
  socket.ev.on('creds.update', saveCreds)
  socket.ev.on('messages.upsert', ({ messages }) => Promise.all(messages.map((message) => handleIncoming(message).catch(console.error))))
  socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\nEscaneie este QR no WhatsApp: Configurações → Aparelhos conectados → Conectar um aparelho\n')
      qrcode.generate(qr, { small: false })
    }
    if (connection === 'close' && lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) {
      socket = undefined
      started = false
      wait(reconnectDelay).then(() => startBaileys()).catch(console.error)
    }
    if (connection === 'open') runSchedule().catch(console.error)
  })
  setInterval(() => runSchedule().catch(console.error), 60_000).unref()
}
