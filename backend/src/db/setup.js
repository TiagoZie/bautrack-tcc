import bcrypt from 'bcryptjs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { pool, query } from './pool.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

async function setup() {
  const schema = await readFile(join(__dirname, 'schema.sql'), 'utf8')
  await query(schema)

  const adminPasswordHash = await bcrypt.hash('admin123', 12)
  const managerPasswordHash = await bcrypt.hash('obra123', 12)

  const admin = await query(
    `
      INSERT INTO users (name, email, password_hash, role)
      VALUES ($1, $2, $3, 'admin')
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `,
    ['Tiago Admin', 'admin@bautrack.local', adminPasswordHash],
  )

  const manager = await query(
    `
      INSERT INTO users (name, email, password_hash, role)
      VALUES ($1, $2, $3, 'site_manager')
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `,
    ['Mariana Chefe de Obras', 'chefe@bautrack.local', managerPasswordHash],
  )

  await query(
    `
      INSERT INTO works (name, address, manager_id, stage, progress, deadline, budget_cents)
      SELECT *
      FROM (
        VALUES
          ('Residencial Aurora', 'Rua das Palmeiras, 120', $1::uuid, 'Estrutura', 62, CURRENT_DATE + INTERVAL '44 days', 48500000),
          ('Galpao Norte', 'Av. Industrial, 840', $1::uuid, 'Fundacao', 38, CURRENT_DATE + INTERVAL '60 days', 72000000)
      ) AS seed(name, address, manager_id, stage, progress, deadline, budget_cents)
      WHERE NOT EXISTS (SELECT 1 FROM works WHERE works.name = seed.name)
    `,
    [manager.rows[0].id],
  )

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
  console.log('Admin: admin@bautrack.local / admin123')
  console.log('Chefe: chefe@bautrack.local / obra123')
  console.log(`Admin id: ${admin.rows[0].id}`)
}

setup()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
