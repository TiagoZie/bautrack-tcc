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

    const response = await fetch(getDatafyApiUrl(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: normalizedPhone, text }),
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
