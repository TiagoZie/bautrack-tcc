import readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import bcrypt from 'bcryptjs'
import { query, pool } from './pool.js'

const rl = readline.createInterface({ input, output })



const nome = await rl.question('Nome: ')
const email = await rl.question('Email: ')
const senha = await rl.question('Senha: ')
const passwordHash = await bcrypt.hash(senha, 12)
const admins = await query(
  "SELECT id FROM users WHERE role = 'admin'"
)

if (admins.rows.length > 0) {
  console.log('Já existe administrador cadastrado.')
  process.exit()
}
const passwordHash = await bcrypt.hash(senha, 12)
await query(
  `INSERT INTO users (name, email, password_hash, role)
VALUES ($1, $2, $3, 'admin')`,
   [nome, email, passwordHash]
)
console.log('Administrador criado!')
rl.close()
await pool.end()