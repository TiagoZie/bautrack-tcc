import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import { normalizeMetaPhone, verifyIncomingWebhook, verifyWebhookRequest, verifyWebhookSignature } from './metaWhatsapp.js'

test('verifyWebhookRequest returns the challenge when token matches', () => {
  const result = verifyWebhookRequest({
    query: {
      hub_mode: 'subscribe',
      hub_verify_token: 'secret-token',
      hub_challenge: 'abc123',
    },
    env: { WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'secret-token' },
  })

  assert.equal(result, 'abc123')
})

test('normalizeMetaPhone keeps the local format expected by the app', () => {
  assert.equal(normalizeMetaPhone('+55 11 99999-8888'), '5511999998888')
  assert.equal(normalizeMetaPhone('11999998888'), '5511999998888')
})

test('verifyWebhookSignature accepts only a valid Meta signature', () => {
  const rawBody = Buffer.from('{"object":"whatsapp_business_account"}')
  const secret = 'app-secret'
  const signature = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`

  assert.equal(verifyWebhookSignature({ rawBody, signature, env: { WHATSAPP_APP_SECRET: secret } }), true)
  assert.equal(verifyWebhookSignature({ rawBody, signature: 'sha256=invalid', env: { WHATSAPP_APP_SECRET: secret } }), false)
})

test('verifyIncomingWebhook allows an unsigned webhook only when explicitly enabled', () => {
  const rawBody = Buffer.from('{"object":"whatsapp_business_account"}')

  assert.equal(verifyIncomingWebhook({ rawBody, env: {} }), false)
  assert.equal(verifyIncomingWebhook({ rawBody, env: { WHATSAPP_WEBHOOK_ALLOW_UNSIGNED: 'true' } }), true)
  assert.equal(
    verifyIncomingWebhook({ rawBody, signature: 'sha256=invalid', env: { WHATSAPP_WEBHOOK_ALLOW_UNSIGNED: 'true' } }),
    false,
  )
})
