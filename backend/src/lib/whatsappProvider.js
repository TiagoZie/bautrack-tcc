import { normalizePhone } from './workerPhone.js'

function getDatafyApiToken() {
  return process.env.DATAFY_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || ''
}

function getMediaAccessToken() {
  return process.env.WHATSAPP_MEDIA_ACCESS_TOKEN || getDatafyApiToken()
}

function getDatafyApiUrl() {
  return process.env.DATAFY_API_URL || 'https://cloud.datafyapi.com.br/v1/messages'
}

function getDatafyPhoneNumberId() {
  return process.env.WHATSAPP_PHONE_NUMBER_ID || ''
}

const ALLOWED_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_MEDIA_BYTES = Number(process.env.WHATSAPP_MEDIA_MAX_BYTES || 8 * 1024 * 1024)

async function readLimitedBody(response, maxBytes) {
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > maxBytes) throw new Error('Imagem excede o limite permitido.')

  const reader = response.body?.getReader()
  if (!reader) return Buffer.alloc(0)
  const chunks = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new Error('Imagem excede o limite permitido.')
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks, total)
}

// A Datafy espelha a Cloud API da Meta: a URL de mensagens é .../v1/messages/{phoneNumberId}/messages,
// e a de mídia é .../v1/{media-id} (mesmo padrão de graph.facebook.com/{version}/{media-id}).
function getDatafyBaseUrl() {
  return getDatafyApiUrl().replace(/\/messages\/?$/, '')
}

export function getProviderConfig() {
  return {
    provider: 'datafy',
    hasDatafyToken: Boolean(getDatafyApiToken()),
  }
}

export async function sendText(phone, text) {
  const normalizedPhone = normalizePhone(phone)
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

export function isConnected() {
  return Boolean(getDatafyApiToken() && getDatafyPhoneNumberId())
}

// Busca os metadados da mídia (inclui uma URL temporária assinada pra baixar o arquivo).
// Formato igual ao da WhatsApp Cloud API: GET /{media-id} -> { url, mime_type, sha256, file_size, id }
export async function fetchMediaMeta(mediaId) {
  const token = getDatafyApiToken()
  if (!token) throw new Error('DATAFY_API_TOKEN não configurado.')

  const phoneNumberId = getDatafyPhoneNumberId()
  const query = phoneNumberId ? `?phone_number_id=${encodeURIComponent(phoneNumberId)}` : ''
  const response = await fetch(`${getDatafyBaseUrl()}/${mediaId}${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Datafy media meta error ${response.status}`)
  return response.json()
}

async function downloadWithAuthorization(url, token) {
  let currentUrl = url

  // A URL de mídia pode redirecionar entre domínios. O fetch não mantém o
  // cabeçalho Authorization nesses redirecionamentos automaticamente.
  for (let redirects = 0; redirects < 4; redirects += 1) {
    const response = await fetch(currentUrl, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'manual',
    })

    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      currentUrl = new URL(response.headers.get('location'), currentUrl).toString()
      continue
    }

    return response
  }

  throw new Error('Muitos redirecionamentos ao baixar a mídia.')
}

// Baixa o binário da mídia (foto enviada pelo pedreiro). Retorna buffer + mime type.
export async function downloadMedia(mediaId) {
  const mediaToken = getMediaAccessToken()
  const meta = await fetchMediaMeta(mediaId)
  if (!ALLOWED_MEDIA_TYPES.has(meta.mime_type)) {
    throw new Error('Tipo de mídia não permitido.')
  }

  const fileResponse = await downloadWithAuthorization(meta.url, mediaToken)
  if (!fileResponse.ok) {
    const detail = await fileResponse.text().catch(() => '')
    const hint = fileResponse.status === 401 && !process.env.WHATSAPP_MEDIA_ACCESS_TOKEN
      ? ' Configure WHATSAPP_MEDIA_ACCESS_TOKEN com o token da API oficial do WhatsApp Business.'
      : ''
    throw new Error(`Datafy media download error ${fileResponse.status}${detail ? `: ${detail.slice(0, 180)}` : ''}.${hint}`)
  }

  const buffer = await readLimitedBody(fileResponse, MAX_MEDIA_BYTES)
  return { buffer, mimeType: meta.mime_type }
}
