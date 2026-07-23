import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'
import { whatsappSendLimiter } from '../lib/rateLimit.js'
import { decryptPhone, normalizePhone, phoneFingerprint } from '../lib/workerPhone.js'
import { sendText, isConnected } from '../lib/whatsappProvider.js'

export const whatsappRouter = Router()

whatsappRouter.post('/goals/:goalId/send', requireUser, requireRole('admin', 'site_manager'), whatsappSendLimiter, async (req, res, next) => {
  try {
    console.log(`[WhatsApp] Enviando meta ${req.params.goalId} para ${req.body.to}`)
    if (!isConnected()) {
      console.error('[WhatsApp] Não conectado')
      return res.status(503).json({ error: 'WhatsApp não está conectado. Aguarde a conexão e tente novamente.' })
    }
    const { to } = req.body
    if (!to) return res.status(400).json({ error: 'Informe o número cadastrado do pedreiro, com DDI e somente dígitos.' })
    const goal = await query(
      `SELECT daily_goals.title, daily_goals.description, daily_goals.target_date, works.name AS work_name, works.manager_id, daily_goals.team_id
       FROM daily_goals JOIN works ON works.id = daily_goals.work_id WHERE daily_goals.id = $1`,
      [req.params.goalId],
    )
    if (!goal.rows[0]) return res.status(404).json({ error: 'Meta não encontrada.' })
    if (req.user.role === 'site_manager' && goal.rows[0].manager_id !== req.user.id) return res.status(403).json({ error: 'Você só pode enviar metas das suas obras.' })
    const item = goal.rows[0]
    const phone = normalizePhone(to)
    console.log(`[WhatsApp] Procurando worker: team_id=${item.team_id}, phone=${phone}`)
    const worker = await query(
      `SELECT workers.id, workers.name, workers.phone_encrypted
       FROM team_members JOIN workers ON workers.id = team_members.worker_id
       WHERE team_members.team_id = $1 AND workers.worker_type = 'mason' AND workers.phone_hash = $2`,
      [item.team_id, phoneFingerprint(phone)],
    )
    if (!worker.rows[0]) {
      console.error(`[WhatsApp] Worker não encontrado: team_id=${item.team_id}, phone_hash=${phoneFingerprint(phone)}`)
      return res.status(403).json({ error: 'O número não pertence a um pedreiro da equipe desta meta.' })
    }
    const workerData = worker.rows[0]
    const decrypted = decryptPhone(workerData.phone_encrypted)
    const text = `Meta da obra ${item.work_name}\n${item.title}\nPrazo: ${item.target_date}${item.description ? `\n${item.description}` : ''}`
    console.log(`[WhatsApp] Enviando para ${decrypted}: ${text.substring(0, 50)}...`)
    try {
      const result = await sendText(decrypted, text)
      console.log(`[WhatsApp] Enviado com sucesso: ${result?.id}`)
      await query(
        `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, provider_message_id, sent_at, error_message)
         VALUES ($1, $2, $3, 'sent', $4, now(), NULL)
         ON CONFLICT (daily_goal_id, worker_id) DO UPDATE
           SET status = 'sent', provider_message_id = EXCLUDED.provider_message_id, sent_at = now(), error_message = NULL`,
        [req.params.goalId, workerData.id, decrypted.slice(-4), result?.id || null],
      )
      return res.status(201).json({ sent: true, provider: 'wppconnect' })
    } catch (error) {
      console.error(`[WhatsApp] Erro ao enviar: ${error.message}`)
      await query(
        `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, error_message)
         VALUES ($1, $2, $3, 'failed', $4)
         ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET status = 'failed', error_message = EXCLUDED.error_message`,
        [req.params.goalId, workerData.id, decrypted.slice(-4), error.message],
      )
      throw error
    }
  } catch (error) { return next(error) }
})

whatsappRouter.post('/goals/:goalId/send-to-team', requireUser, requireRole('admin', 'site_manager'), whatsappSendLimiter, async (req, res, next) => {
  try {
    console.log(`[WhatsApp] Enviando meta ${req.params.goalId} para toda a equipe`)
    if (!isConnected()) {
      console.error('[WhatsApp] Não conectado')
      return res.status(503).json({ error: 'WhatsApp não está conectado. Aguarde a conexão e tente novamente.' })
    }
    const goal = await query(
      `SELECT daily_goals.title, daily_goals.description, daily_goals.target_date, works.name AS work_name, works.manager_id, daily_goals.team_id
       FROM daily_goals JOIN works ON works.id = daily_goals.work_id WHERE daily_goals.id = $1`,
      [req.params.goalId],
    )
    if (!goal.rows[0]) return res.status(404).json({ error: 'Meta não encontrada.' })
    if (req.user.role === 'site_manager' && goal.rows[0].manager_id !== req.user.id) return res.status(403).json({ error: 'Você só pode enviar metas das suas obras.' })
    const item = goal.rows[0]
    
    // Buscar todos os pedreiros da equipe
    const workers = await query(
      `SELECT workers.id, workers.name, workers.phone_encrypted
       FROM team_members JOIN workers ON workers.id = team_members.worker_id
       WHERE team_members.team_id = $1 AND workers.worker_type = 'mason' AND workers.whatsapp_enabled = true`,
      [item.team_id],
    )
    
    const text = `Meta da obra ${item.work_name}\n${item.title}\nPrazo: ${item.target_date}${item.description ? `\n${item.description}` : ''}`
    const results = { sent: 0, failed: 0, errors: [] }
    
    for (const worker of workers.rows) {
      const decrypted = decryptPhone(worker.phone_encrypted)
      console.log(`[WhatsApp] Enviando para ${worker.name} (${decrypted}): ${text.substring(0, 50)}...`)
      try {
        const result = await sendText(decrypted, text)
        console.log(`[WhatsApp] Enviado com sucesso para ${worker.name}: ${result?.id}`)
        await query(
          `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, provider_message_id, sent_at, error_message)
           VALUES ($1, $2, $3, 'sent', $4, now(), NULL)
           ON CONFLICT (daily_goal_id, worker_id) DO UPDATE
             SET status = 'sent', provider_message_id = EXCLUDED.provider_message_id, sent_at = now(), error_message = NULL`,
          [req.params.goalId, worker.id, decrypted.slice(-4), result?.id || null],
        )
        results.sent++
      } catch (error) {
        console.error(`[WhatsApp] Erro ao enviar para ${worker.name} (${decrypted}): ${error.message}`)
        await query(
          `INSERT INTO whatsapp_sends (daily_goal_id, worker_id, phone_number, status, error_message)
           VALUES ($1, $2, $3, 'failed', $4)
           ON CONFLICT (daily_goal_id, worker_id) DO UPDATE SET status = 'failed', error_message = EXCLUDED.error_message`,
          [req.params.goalId, worker.id, decrypted.slice(-4), error.message],
        )
        results.failed++
        results.errors.push({ worker: worker.name, error: error.message })
      }
    }
    
    return res.status(201).json({ sent: results.sent, failed: results.failed, errors: results.errors, provider: 'wppconnect' })
  } catch (error) { return next(error) }
})
