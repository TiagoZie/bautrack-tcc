import bcrypt from 'bcryptjs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { pool, query } from './pool.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

async function setup() {
  const schema = await readFile(join(__dirname, 'schema.sql'), 'utf8')
  await query(schema)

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
