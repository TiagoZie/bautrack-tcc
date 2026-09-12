import bcrypt from 'bcryptjs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { pool, query } from './pool.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

async function setup() {
  const schema = await readFile(join(__dirname, 'schema.sql'), 'utf8')
  await query(schema)
  // `CREATE TABLE IF NOT EXISTS` não altera bancos que já existiam. Estas
  // migrações mantêm instalações locais anteriores compatíveis com equipes.
  await query('ALTER TABLE workers ADD COLUMN IF NOT EXISTS phone_hash TEXT')
  await query('ALTER TABLE daily_goals ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES teams(id) ON DELETE RESTRICT')
  await query('ALTER TABLE daily_goals ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ')
  await query('UPDATE daily_goals SET status_updated_at = created_at WHERE status_updated_at IS NULL')
  await query('ALTER TABLE daily_goals ALTER COLUMN status_updated_at SET DEFAULT now()')
  await query('ALTER TABLE daily_goals ALTER COLUMN status_updated_at SET NOT NULL')
  await query('ALTER TABLE worker_sessions ALTER COLUMN access_code_id DROP NOT NULL')
  await query('ALTER TABLE whatsapp_sends ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ')
  await query('CREATE UNIQUE INDEX IF NOT EXISTS workers_phone_hash_unique_idx ON workers(phone_hash) WHERE phone_hash IS NOT NULL')

  await query(
    `
      INSERT INTO material_price_checks (material_name, supplier_name, market_price_cents, paid_price_cents, source_url)
      SELECT *
      FROM (
        VALUES
          ('Cimento 50kg', 'Fornecedor A', 3990, 4450, 'https://exemplo.local/cimento'),
          ('Aco CA-50 12mm', 'Fornecedor B', 3620, 3580, 'https://exemplo.local/aco')
      ) AS seed(material_name, supplier_name, market_price_cents, paid_price_cents, source_url)
      WHERE NOT EXISTS (
        SELECT 1
        FROM material_price_checks
        WHERE material_price_checks.material_name = seed.material_name
          AND material_price_checks.supplier_name = seed.supplier_name
      )
    `,
  )

  console.log('Database ready.')
}

setup()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
