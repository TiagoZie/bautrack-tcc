import { sendText as sendTextLegacy, isConnected as isLegacyConnected, startWppConnect as startLegacyProvider } from './wppconnect.js'
import { normalizePhone } from './workerPhone.js'

function getProviderName() {
  return (process.env.WHATSAPP_PROVIDER || 'datafy').toLowerCase()
}

function getDatafyApiToken() {
  return process.env.DATAFY_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || ''
}

function getDatafyApiUrl() {
  return process.env.DATAFY_API_URL || 'https://cloud.datafyapi.com.br/v1/messages'
}

function getDatafyPhoneNumberId() {
  return process.env.WHATSAPP_PHONE_NUMBER_ID || ''
}

// A Datafy espelha a Cloud API da Meta: a URL de mensagens é .../v1/messages/{phoneNumberId}/messages,
// e a de mídia é .../v1/{media-id} (mesmo padrão de graph.facebook.com/{version}/{media-id}).
function getDatafyBaseUrl() {
  return getDatafyApiUrl().replace(/\/messages\/?$/, '')
}

export function getProviderConfig() {
  return {
    provider: getProviderName(),
    hasDatafyToken: Boolean(getDatafyApiToken()),
  }
}

export async function sendText(phone, text) {
  const provider = getProviderName()
  const normalizedPhone = normalizePhone(phone)

  if (provider === 'datafy') {
    const token = getDatafyApiToken()
    if (!token) throw new Error('DATAFY_API_TOKEN não configurado.')

    const phoneNumberId = getDatafyPhoneNumberId()
    if (!phoneNumberId) throw new Error('WHATSAPP_PHONE_NUMBER_ID não configurado.')

    const response = await fetch(`${getDatafyApiUrl()}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone,
        type: 'text',
        text: { body: text },
      }),
    })

    const payload = await response.text()
    if (!response.ok) {
      let detail = payload
      try {
        const parsed = JSON.parse(payload)
        detail = parsed?.message || parsed?.error || payload
      } catch {
        // keep raw payload
      }
      throw new Error(`Datafy API error ${response.status}: ${detail}`)
    }

    try {
      return JSON.parse(payload)
    } catch {
      return { raw: payload }
    }
  }

  return sendTextLegacy(normalizedPhone, text)
}

export function isConnected() {
  const provider = getProviderName()
  if (provider === 'datafy') {
    return Boolean(getDatafyApiToken())
  }
  return isLegacyConnected()
}

export async function startProvider() {
  if (getProviderName() !== 'wppconnect') {
    return null
  }
  return startLegacyProvider()
}

// Busca os metadados da mídia (inclui uma URL temporária assinada pra baixar o arquivo).
// Formato igual ao da WhatsApp Cloud API: GET /{media-id} -> { url, mime_type, sha256, file_size, id }
export async function fetchMediaMeta(mediaId) {
  const token = getDatafyApiToken()
  if (!token) throw new Error('DATAFY_API_TOKEN não configurado.')

  const response = await fetch(`${getDatafyBaseUrl()}/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Datafy media meta error ${response.status}`)
  return response.json()
}

// Baixa o binário da mídia (foto enviada pelo pedreiro). Retorna buffer + mime type.
export async function downloadMedia(mediaId) {
  const token = getDatafyApiToken()
  const meta = await fetchMediaMeta(mediaId)

  const fileResponse = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!fileResponse.ok) throw new Error(`Datafy media download error ${fileResponse.status}`)

  const arrayBuffer = await fileResponse.arrayBuffer()
  return { buffer: Buffer.from(arrayBuffer), mimeType: meta.mime_type || 'image/jpeg' }
}