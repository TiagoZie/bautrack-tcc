import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

const jsonMessage = (error) => ({ error })

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: jsonMessage('Too many requests. Try again later.'),
})

export const authenticationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: jsonMessage('Too many login attempts. Try again in 15 minutes.'),
})

export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: jsonMessage('Webhook rate limit exceeded.'),
})

export const whatsappSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: jsonMessage('WhatsApp sending limit reached. Try again later.'),
})
