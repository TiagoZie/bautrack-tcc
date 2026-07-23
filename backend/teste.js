import { create } from '@wppconnect-team/wppconnect'

const client = await create({
  session: 'teste-simples',
  headless: false,
  puppeteerOptions: { args: ['--no-sandbox', '--disable-setuid-sandbox'] },
  catchQR: (_base64Qr, asciiQR) => console.log(`\nEscaneie este QR:\n\n${asciiQR}`),
  statusFind: (status) => console.log(`Status: ${status}`),
})

console.log('Conectado! Aguardando 20 segundos antes de enviar...')
await new Promise((resolve) => setTimeout(resolve, 20000))

try {
  console.log('Enviando "oi"...')
  const result = await client.sendText('5542988213053@c.us', 'oi')
  console.log('SUCESSO:', result)
} catch (error) {
  console.log('FALHOU:', error.message)
}