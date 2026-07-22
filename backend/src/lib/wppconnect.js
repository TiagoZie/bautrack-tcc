import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { create } from '@wppconnect-team/wppconnect'
import { query } from '../db/pool.js'
import { decryptPhone, normalizePhone, phoneFingerprint } from './workerPhone.js'

let client
let started = false
let scheduleRunning = false
let outboundQueue = Promise.resolve()

function envDelay(name, fallback) {
  const value = Number.parseInt(process.env[name], 10)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

const messageDelayMin = envDelay('WPPCONNECT_MESSAGE_DELAY_MIN_MS', 8_000)
const messageDelayMax = Math.max(messageDelayMin, envDelay('WPPCONNECT_MESSAGE_DELAY_MAX_MS', 15_000))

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
  if (message.fromMe || !message.from || message.isGroupMsg || message.from.endsWith('@g.us')) return
  const phone = normalizePhone(message.from.split('@')[0])
  const workerResult = await query('SELECT id, name FROM workers WHERE phone_hash = $1 AND whatsapp_enabled = true', [phoneFingerprint(phone)])
  const worker = workerResult.rows[0]
  if (!worker) return

  const text = (message.body || '').trim()
  const image = message.type === 'image'
  await query(
    `INSERT INTO whatsapp_messages (provider_message_id, phone_number, contact_name, message_type, body, media_id, media_mime_type, media_caption, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (provider_message_id) DO NOTHING`,
    [message.id, phone.slice(-4), worker.name, image ? 'image' : 'text', text || null, image ? message.id : null, message.mimetype || null, message.caption || null, message],
  )
  const goals = await query(
    `SELECT daily_goals.id FROM daily_goals JOIN team_members ON team_members.team_id = daily_goals.team_id
     WHERE team_members.worker_id = $1 AND daily_goals.target_date = CURRENT_DATE AND daily_goals.status = 'pending'`, [worker.id],
  )
  for (const goal of goals.rows) {
    if (image) {
      await query('INSERT INTO progress_photos (daily_goal_id, photo_url, note) VALUES ($1, $2, $3)', [goal.id, `wppconnect://${message.id}`, message.caption || null])
    } else if (['0', '1', '2'].includes(text)) {
      const status = text === '0' ? 'failed' : text === '1' ? 'delayed' : 'completed'
      await query(`INSERT INTO whatsapp_goal_responses (daily_goal_id, worker_id, response_code) VALUES ($1, $2, $3)
                   ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET response_code = EXCLUDED.response_code, received_at = now()`, [goal.id, worker.id, Number(text)])
      await query('UPDATE daily_goals SET status = $1 WHERE id = $2', [status, goal.id])
    }
  }
}

async function sendText(phone, text) {
  if (!client) throw new Error('WPPConnect ainda não está conectado.')
  const activeClient = client
  return enqueueOutbound(() => activeClient.sendText(`${phone}@c.us`, text))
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
        [goal.id, goal.worker_id, phone.slice(-4), sent?.id || null],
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
  if (!client || scheduleRunning) return
  scheduleRunning = true
  try {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: process.env.WHATSAPP_TIMEZONE || 'America/Sao_Paulo' }))
    if (now.getHours() >= 7) await sendMorningGoals()
    if (now.getHours() >= 17) await sendReminders()
  } finally {
    scheduleRunning = false
  }
}

export async function startWppConnect() {
  if (started || process.env.WHATSAPP_PROVIDER !== 'wppconnect') return
  started = true
  const authDir = path.resolve(process.env.WPPCONNECT_AUTH_DIR || '.wppconnect-auth')
  await mkdir(authDir, { recursive: true })
  client = await create({
    session: process.env.WPPCONNECT_SESSION || 'bautrack',
    folderNameToken: authDir,
    headless: process.env.WPPCONNECT_HEADLESS !== 'false',
    catchQR: (_base64Qr, asciiQR) => console.log(`\nEscaneie este QR no WhatsApp: Configurações → Aparelhos conectados → Conectar um aparelho\n\n${asciiQR}`),
    statusFind: (status) => console.log(`WPPConnect: ${status}`),
    puppeteerOptions: { args: ['--no-sandbox', '--disable-setuid-sandbox'] },
  })
  client.onMessage((message) => handleIncoming(message).catch(console.error))
  client.onStateChange(async (state) => {
    console.log(`WPPConnect: ${state}`)
    if (state === 'CONFLICT') await client.useHere()
  })
  runSchedule().catch(console.error)
  setInterval(() => runSchedule().catch(console.error), 60_000).unref()
}
