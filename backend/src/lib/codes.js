import crypto from 'node:crypto'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function createAccessCode(length = 8) {
  let code = ''

  for (let index = 0; index < length; index += 1) {
    code += alphabet[crypto.randomInt(alphabet.length)]
  }

  return code
}
