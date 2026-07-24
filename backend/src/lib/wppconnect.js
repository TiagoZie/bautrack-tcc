import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { create } from '@wppconnect-team/wppconnect'
import { query } from '../db/pool.js'
import { decryptPhone, normalizePhone, phoneFingerprint } from './workerPhone.js'
import { buildGoalResponsePrompt, mapGoalResponseCode } from './whatsappStatus.js'

let readyAt = null
let client
let started = false
let scheduleRunning = false
let outboundQueue = Promise.resolve()
let connectionState = 'DISCONNECTED'

function envDelay(name, fallback) {
  const value = Number.parseInt(process.env[name], 10)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

const messageDelayMin = envDelay('WPPCONNECT_MESSAGE_DELAY_MIN_MS', 12_000)
const messageDelayMax = Math.max(messageDelayMin, envDelay('WPPCONNECT_MESSAGE_DELAY_MAX_MS', 20_000))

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
  outboundQueue = queuedAction.catch(() => { })
  return queuedAction
}

async function handleIncoming(message) {
  try {
    if (message.fromMe || !message.from || message.isGroupMsg || message.from.endsWith('@g.us')) return
    const phone = normalizePhone(message.from.split('@')[0])
    const workerResult = await query('SELECT id, name FROM workers WHERE phone_hash = $1 AND whatsapp_enabled = true', [phoneFingerprint(phone)])
    const worker = workerResult.rows[0]
    if (!worker) return

    const text = (message.body || '').trim()
    const image = message.type === 'image'
    const responseText = text || message.caption || ''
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
      const response = mapGoalResponseCode(responseText)
      if (image) {
        await query('INSERT INTO progress_photos (daily_goal_id, photo_url, note) VALUES ($1, $2, $3)', [goal.id, `wppconnect://${message.id}`, message.caption || null])
      }
      if (response) {
        await query(`INSERT INTO whatsapp_goal_responses (daily_goal_id, worker_id, response_code) VALUES ($1, $2, $3)
                     ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET response_code = EXCLUDED.response_code, received_at = now()`, [goal.id, worker.id, response.responseCode])
        await query('UPDATE daily_goals SET status = $1 WHERE id = $2', [response.status, goal.id])
      }
    }
  } catch (error) {
    console.error('[WhatsApp] Erro ao processar mensagem recebida:', error.message)
  }
}
async function waitUntilReady(timeoutMs = 60000) {
  const start = Date.now()
  while (!isConnected()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('WPPConnect não ficou pronto a tempo (timeout esperando conexão).')
    }
    await wait(500)
  }
}
async function queryExistsLid(rawPhone) {
  try {
    const result = await activeClientRef.page.evaluate((phone) => {
      return window.WPP.contact.queryExists(`${phone}@c.us`)
    }, rawPhone)
    console.log('[WhatsApp] queryExists retornou:', JSON.stringify(result))
    if (result?.wid?.server === 'lid') {
      return `${result.wid.user}@lid`
    }
    if (result?.lid) {
      return `${result.lid}@lid`
    }
  } catch (err) {
    console.log(`[WhatsApp] queryExists falhou: ${err.message}`)
  }
  return null
}
export async function sendText(phone, text) {
  
  if (!client) throw new Error('WPPConnect ainda não está conectado.')
  await waitUntilReady()
  const activeClient = client
  
  async function ensureChat(chatId) {
    try {
      if (!activeClient.page) return
      await activeClient.page.evaluate((id) => {
        const chatWid = window.Store.WidFactory.createWid(id)
        return window.Store.FindOrCreateChat.findOrCreateLatestChat(chatWid)
          .then(() => true)
          .catch(() => false)
      }, chatId)
      await wait(200)
    } catch (err) {
      // ignore — deixa o retry cuidar
    }
  }

 async function resolveChatId(rawPhone) {
  try {
    const info = await activeClient.getPnLidEntry(`${rawPhone}@c.us`)
    console.log('[WhatsApp] getPnLidEntry retornou:', JSON.stringify(info))
    if (info?.lid) {
      return `${info.lid}@lid`
    } else {
      console.log('[WhatsApp] getPnLidEntry não retornou lid, usando @c.us mesmo')
    }
  } catch (err) {
    console.log(`[WhatsApp] getPnLidEntry falhou (seguindo mesmo assim): ${err.message}`)
  }
  return `${rawPhone}@c.us`
}
async function queryExistsLid(rawPhone) {
    try {
      const result = await activeClient.page.evaluate((phone) => {
        return window.WPP.contact.queryExists(`${phone}@c.us`)
      }, rawPhone)
      console.log('[WhatsApp] queryExists retornou:', JSON.stringify(result))
      if (result?.wid?.server === 'lid') {
        return `${result.wid.user}@lid`
      }
    } catch (err) {
      console.log(`[WhatsApp] queryExists falhou: ${err.message}`)
    }
    return null
  }
  const maxRetries = 3
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[WhatsApp] Tentativa ${attempt}/${maxRetries} de envio para ${phone}`)
      const result = await enqueueOutbound(async () => {
  const chatId = (await queryExistsLid(phone)) || (await resolveChatId(phone))
  await ensureChat(chatId)
  return activeClient.sendText(chatId, text)
})
      console.log(`[WhatsApp] Sucesso na tentativa ${attempt}`)
      return result
    } catch (error) {
      const isLIDError = error.message?.includes('No LID for user')
      const isFrameError = error.message?.includes('detached Frame')
      const isLastAttempt = attempt >= maxRetries

      if ((isLIDError || isFrameError) && !isLastAttempt) {
        const delayMs = attempt * 3000
        const reason = isFrameError ? 'frame desanexado' : 'No LID for user'
        console.log(`[WhatsApp] Tentativa ${attempt} falhou com "${reason}", aguardando ${delayMs}ms (tentativa ${attempt}/${maxRetries})...`)
        await wait(delayMs)
      } else {
        console.log(`[WhatsApp] Tentativa ${attempt} falhou: ${error.message}${isLastAttempt ? ' (última tentativa)' : ''}`)
        if (isLastAttempt) throw error
      }
    }
  }
}

export function isConnected() {
  return connectionState === 'CONNECTED' && readyAt !== null && Date.now() >= readyAt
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
      const sent = await sendText(phone, buildGoalResponsePrompt(goal.work_name, goal.title, goal.description))
      try {
        await query(
          `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, provider_message_id, sent_at, error_message)
           VALUES ($1, $2, $3, 'sent', $4, now(), NULL)
           ON CONFLICT (daily_goal_id, worker_id) DO UPDATE
             SET status = 'sent', provider_message_id = EXCLUDED.provider_message_id, sent_at = now(), error_message = NULL`,
          [goal.id, goal.worker_id, phone.slice(-4), sent?.id || null],
        )
      } catch (dbErr) {
        if (dbErr.code === '23503') {
          console.log(`[WhatsApp] Meta ${goal.id} foi deletada, ignorando`)
        } else {
          throw dbErr
        }
      }
    } catch (error) {
      try {
        await query(
          `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, error_message)
           VALUES ($1, $2, $3, 'failed', $4)
           ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET status = 'failed', error_message = EXCLUDED.error_message`,
          [goal.id, goal.worker_id, phone.slice(-4), error.message],
        )
      } catch (dbErr) {
        if (dbErr.code !== '23503') throw dbErr
      }
    }
  }
}

async function sendReminders() {
  const sends = await query(`SELECT whatsapp_sends.id, daily_goals.title, daily_goals.description, works.name AS work_name, workers.name, workers.phone_encrypted FROM whatsapp_sends JOIN daily_goals ON daily_goals.id = whatsapp_sends.daily_goal_id JOIN works ON works.id = daily_goals.work_id JOIN workers ON workers.id = whatsapp_sends.worker_id WHERE daily_goals.target_date = CURRENT_DATE AND daily_goals.status = 'pending' AND whatsapp_sends.status = 'sent' AND whatsapp_sends.reminder_sent_at IS NULL`)
  for (const item of sends.rows) {
    try {
      await sendText(decryptPhone(item.phone_encrypted), buildGoalResponsePrompt(item.work_name, item.title, item.description))
      await query('UPDATE whatsapp_sends SET reminder_sent_at = now() WHERE id = $1', [item.id])
    } catch { /* tenta novamente no próximo ciclo */ }
  }
}

async function runSchedule() {
  if (!client || scheduleRunning || !isConnected()) return
  scheduleRunning = true
  try {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: process.env.WHATSAPP_TIMEZONE || 'America/Sao_Paulo' }))
    if (now.getHours() >= 7) await sendMorningGoals()
    if (now.getHours() >= 17) await sendReminders()
  } finally {
    scheduleRunning = false
  }
}

async function injectGetChat() {
  try {
    await client.page.evaluate(() => {
      return new Promise(async (resolve) => {
        const waitMs = (ms) => new Promise(r => setTimeout(r, ms))
        let attempts = 0
        while (attempts < 20) {
          if (window.Store && window.WWebJS && window.WWebJS.getChatModel) break
          attempts++
          // eslint-disable-next-line no-await-in-loop
          await waitMs(250)
        }

        try {
          if (!window.Store || !window.WWebJS || !window.WWebJS.getChatModel) {
            console.warn('[WPPConnect] getChat injection aborted: WWebJS/Store not ready')
            return resolve(false)
          }

          window.WWebJS.getChat = async (chatId, { getAsModel = true } = {}) => {
            const isChannel = /@\w*newsletter\b/.test(chatId)
            const chatWid = window.Store.WidFactory.createWid(chatId)
            let chat

            if (isChannel) {
              try {
                chat = window.Store.NewsletterCollection.get(chatId)
                if (!chat) {
                  await window.Store.ChannelUtils.loadNewsletterPreviewChat(chatId)
                  chat = await window.Store.NewsletterCollection.find(chatWid)
                }
              } catch (err) {
                chat = null
              }
            } else {
              chat = await window.Store.FindOrCreateChat.findOrCreateLatestChat(chatWid)
                .then(chat => chat.chat)
                .catch(async err => {
                  chat = window.Store.Chat.get(chatWid) || (await window.Store.Chat.find(chatWid))
                  if (!chat) {
                    return
                  }

                  try {
                    await window.Store.Cmd.openChatBottom(chat)
                    await window.Store.Cmd.openCurrentChatInfo()
                    await new Promise(resolve => setTimeout(resolve, 500))
                    await window.Store.Cmd.closeActiveChat()
                    chat = await window.Store.FindOrCreateChat.findOrCreateLatestChat(chatWid)
                  } catch (err) {
                    return
                  }
                })
            }

            return getAsModel && chat
              ? await window.WWebJS.getChatModel(chat, { isChannel: isChannel })
              : chat
          }

          return resolve(true)
        } catch (err) {
          console.error('[WPPConnect] getChat inject error', err)
          return resolve(false)
        }
      })
    })
    console.log('[WPPConnect] Função getChat customizada injetada com sucesso')
  } catch (err) {
    console.error('[WPPConnect] Erro ao injetar getChat:', err.message)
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

  client.onStateChange(async (state) => {
    console.log(`WPPConnect: ${state}`)
    connectionState = state === 'CONNECTED' ? 'CONNECTED' : 'DISCONNECTED'
    if (state === 'CONFLICT') await client.useHere()

    if (state === 'CONNECTED') {
      readyAt = Date.now() + 20000 // espera 20s extras após "CONNECTED" antes de liberar envios
      await wait(1000) // Aguarda página estabilizar
      await injectGetChat()
    }
  })

  client.onMessage((message) => handleIncoming(message).catch(console.error))

  setInterval(() => runSchedule().catch(console.error), 60_000).unref()
}