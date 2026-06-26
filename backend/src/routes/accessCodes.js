import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'
import { createAccessCode } from '../lib/codes.js'

export const accessCodesRouter = Router()

accessCodesRouter.use(requireUser)
accessCodesRouter.use(requireRole('admin', 'site_manager'))

accessCodesRouter.post('/', async (req, res, next) => {
  try {
    const { workId, crewLabel, expiresInHours = 24 } = req.body

    if (!workId || !crewLabel) {
      return res.status(400).json({ error: 'Work id and crew label are required.' })
    }

    const work = await query('SELECT id, manager_id FROM works WHERE id = $1', [workId])

    if (!work.rows[0]) {
      return res.status(404).json({ error: 'Work not found.' })
    }

    if (req.user.role === 'site_manager' && work.rows[0].manager_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only create codes for your own works.' })
    }

    let result

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        result = await query(
          `
            INSERT INTO crew_access_codes (code, work_id, created_by, crew_label, expires_at)
            VALUES ($1, $2, $3, $4, now() + ($5 || ' hours')::interval)
            RETURNING id, code, work_id, crew_label, expires_at, created_at
          `,
          [createAccessCode(), workId, req.user.id, crewLabel, expiresInHours],
        )
        break
      } catch (error) {
        if (error.code !== '23505' || attempt === 4) {
          throw error
        }
      }
    }

    return res.status(201).json({
      accessCode: {
        ...result.rows[0],
        qrPayload: result.rows[0].code,
      },
    })
  } catch (error) {
    return next(error)
  }
})

accessCodesRouter.get('/', async (req, res, next) => {
  try {
    const params = []
    let where = ''

    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      where = 'WHERE crew_access_codes.created_by = $1'
    }

    const result = await query(
      `
        SELECT
          crew_access_codes.id,
          crew_access_codes.code,
          crew_access_codes.crew_label,
          crew_access_codes.expires_at,
          crew_access_codes.used_at,
          crew_access_codes.revoked_at,
          crew_access_codes.created_at,
          works.name AS work_name
        FROM crew_access_codes
        JOIN works ON works.id = crew_access_codes.work_id
        ${where}
        ORDER BY crew_access_codes.created_at DESC
      `,
      params,
    )

    return res.json({ accessCodes: result.rows })
  } catch (error) {
    return next(error)
  }
})

accessCodesRouter.post('/:id/revoke', async (req, res, next) => {
  try {
    const params = [req.params.id]
    let ownerCheck = ''

    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      ownerCheck = 'AND created_by = $2'
    }

    const result = await query(
      `
        UPDATE crew_access_codes
        SET revoked_at = now()
        WHERE id = $1 ${ownerCheck}
        RETURNING id, code, revoked_at
      `,
      params,
    )

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Access code not found.' })
    }

    return res.json({ accessCode: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})
