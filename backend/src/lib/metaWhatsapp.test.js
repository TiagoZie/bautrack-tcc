import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeMetaPhone, verifyWebhookRequest } from './metaWhatsapp.js'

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
