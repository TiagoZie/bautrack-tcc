import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGoalResponsePrompt, mapGoalResponseCode } from './whatsappStatus.js'

test('maps the new worker response codes', () => {
  assert.deepStrictEqual(mapGoalResponseCode('1'), { status: 'completed', responseCode: 1 })
  assert.deepStrictEqual(mapGoalResponseCode('2'), { status: 'delayed', responseCode: 2 })
  assert.deepStrictEqual(mapGoalResponseCode('3'), { status: 'failed', responseCode: 3 })
  assert.deepStrictEqual(mapGoalResponseCode('0'), { status: 'failed', responseCode: 0 })
})

test('builds a prompt that asks for a photo and the 17h status', () => {
  const prompt = buildGoalResponsePrompt('Obra Centro', 'Pintura')
  assert.match(prompt, /foto/i)
  assert.match(prompt, /17h/i)
  assert.match(prompt, /1 = concluída/i)
  assert.match(prompt, /2 = em atraso/i)
  assert.match(prompt, /3 = não iniciada/i)
})
