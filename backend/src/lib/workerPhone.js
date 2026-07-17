import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'

function encryptionKey() {
  const value = process.env.WORKER_PHONE_ENCRYPTION_KEY
  if (!value) throw Object.assign(new Error('WORKER_PHONE_ENCRYPTION_KEY precisa estar definida.'), { status: 503 })
  return createHash('sha256').update(value).digest()
}

export function normalizePhone(value) {
  const phone = String(value || '').replace(/\D/g, '')
  if (!/^55\d{10,11}$/.test(phone)) {
    throw Object.assign(new Error('Informe o WhatsApp com DDI 55 e somente dígitos.'), { status: 400 })
  }
  return phone
}

export function encryptPhone(phone) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()])
  return `${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptPhone(value) {
  const [iv, tag, encrypted] = String(value || '').split(':')
  if (!iv || !tag || !encrypted) throw new Error('Telefone criptografado inválido.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8')
}

export function phoneFingerprint(phone) {
  return createHmac('sha256', encryptionKey()).update(phone).digest('hex')
}
