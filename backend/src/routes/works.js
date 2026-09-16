import { Router } from 'express'
import { pool, query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'
import { recordDailyProgressSnapshot } from '../lib/progressSnapshots.js'

export const worksRouter = Router()

worksRouter.use(requireUser)

async function canManageWork(user, workId) {
  const result = await query(
    user.role === 'admin'
      ? 'SELECT id FROM works WHERE id = $1'
      : 'SELECT id FROM works WHERE id = $1 AND manager_id = $2',
    user.role === 'admin' ? [workId] : [workId, user.id],
  )
  return Boolean(result.rows[0])
}

function normalizeGoogleDriveLink(link) {
  try {
    const url = new URL(link.url?.trim())
    const isGoogleDrive = url.protocol === 'https:' && (
      url.hostname === 'drive.google.com'
      || url.hostname.endsWith('.drive.google.com')
      || url.hostname === 'docs.google.com'
    )
    if (!isGoogleDrive) return null
    const linkType = link.type === 'contract' ? 'contract' : link.type === 'project' ? 'project' : null
    const label = link.label?.trim()
    if (!linkType || !label) return null
    return { type: linkType, label, url: url.toString() }
  } catch {
    return null
  }
}

worksRouter.get('/:workId/links', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    if (!(await canManageWork(req.user, req.params.workId))) {
      return res.status(403).json({ error: 'Você não tem acesso a esta obra.' })
    }
    const result = await query(
      `SELECT id, link_type AS type, label, url
       FROM work_links WHERE work_id = $1
       ORDER BY link_type, created_at`,
      [req.params.workId],
    )
    return res.json({ links: result.rows })
  } catch (error) { return next(error) }
})

worksRouter.put('/:workId/links', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    if (!(await canManageWork(req.user, req.params.workId))) {
      return res.status(403).json({ error: 'Você não tem acesso a esta obra.' })
    }
    if (!Array.isArray(req.body.links) || req.body.links.length > 20) {
      return res.status(400).json({ error: 'Envie até 20 links.' })
    }
    const links = req.body.links.map(normalizeGoogleDriveLink)
    if (links.some((link) => !link)) {
      return res.status(400).json({ error: 'Preencha nome, tipo e um link válido do Google Drive para cada item.' })
    }

    const client = await pool.connect()
    const savedLinks = []
    try {
      await client.query('BEGIN')
      await client.query('DELETE FROM work_links WHERE work_id = $1', [req.params.workId])
      for (const link of links) {
        const inserted = await client.query(
          `INSERT INTO work_links (work_id, link_type, label, url)
           VALUES ($1, $2, $3, $4)
           RETURNING id, link_type AS type, label, url`,
          [req.params.workId, link.type, link.label, link.url],
        )
        savedLinks.push(inserted.rows[0])
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    return res.json({ links: savedLinks })
  } catch (error) { return next(error) }
})

worksRouter.get('/:workId/progress-history', async (req, res, next) => {
  try {
    const requestedDays = Number.parseInt(req.query.days, 10)
    const days = [7, 30, 365].includes(requestedDays) ? requestedDays : 7
    const workResult = await query(
      req.user.role === 'admin'
        ? 'SELECT id, created_at, deadline FROM works WHERE id = $1'
        : 'SELECT id, created_at, deadline FROM works WHERE id = $1 AND manager_id = $2',
      req.user.role === 'admin' ? [req.params.workId] : [req.params.workId, req.user.id],
    )
    const work = workResult.rows[0]
    if (!work) return res.status(404).json({ error: 'Obra não encontrada.' })

    await recordDailyProgressSnapshot(work)

    const history = await query(
      `SELECT snapshot_date, progress, expected_progress, completed_goals, due_goals
       FROM work_progress_snapshots
       WHERE work_id = $1 AND snapshot_date >= CURRENT_DATE - ($2 - 1)
       ORDER BY snapshot_date ASC`,
      [work.id, days],
    )
    return res.json({ history: history.rows })
  } catch (error) { return next(error) }
})


// listar obras
worksRouter.get('/', async (req, res, next) => {
  try {

    const params = []
    let where = ''

    if (req.user.role === 'site_manager') {
      params.push(req.user.id)
      where = 'WHERE works.manager_id = $1'
    }


    const result = await query(
      `
      SELECT
        works.id,
        works.name,
        works.address,
        works.city,
        works.stage,
        works.progress,
        works.deadline,
        works.budget_cents,
        works.created_at,
        users.name AS manager_name,

        COUNT(DISTINCT work_teams.team_id)::INTEGER AS teams_count

      FROM works

      LEFT JOIN users
        ON users.id = works.manager_id

      LEFT JOIN work_teams
        ON work_teams.work_id = works.id

      ${where}

      GROUP BY
        works.id,
        users.name

      ORDER BY works.created_at DESC
      `,
      params
    )


    return res.json({
      works: result.rows
    })


  } catch(error){
    return next(error)
  }
})




// criar obra
worksRouter.post('/', requireRole('admin','site_manager'), async(req,res,next)=>{

  const client = await pool.connect()

  try {

    const {
      name,
      address,
      city,
      managerId,
      stage,
      progress,
      deadline,
      budgetCents,
      teamIds = [],
    } = req.body
    const assignedManagerId = req.user.role === 'site_manager' ? req.user.id : managerId

    if (req.user.role === 'site_manager' && managerId && managerId !== req.user.id) {
      return res.status(403).json({ error: 'Você só pode criar obras para si mesmo.' })
    }



    if(!name){
      return res.status(400).json({
        error:'Nome da obra é obrigatório.'
      })
    }


    if(!['São João do Triunfo','Rio Claro do Sul','São Mateus do Sul'].includes(city)){
      return res.status(400).json({
        error:'Cidade inválida.'
      })
    }



    await client.query('BEGIN')



    if(assignedManagerId){

      const manager = await client.query(
        `
        SELECT id
        FROM users
        WHERE id=$1
        AND role='site_manager'
        `,
        [assignedManagerId]
      )


      if(!manager.rows[0]){

        await client.query('ROLLBACK')

        return res.status(400).json({
          error:'Chefe de obra inválido.'
        })
      }

    }



    const work = await client.query(
      `
      INSERT INTO works
      (
        name,
        address,
        city,
        manager_id,
        stage,
        progress,
        deadline,
        budget_cents
      )

      VALUES
      (
        $1,$2,$3,$4,
        COALESCE($5,'planejamento'),
        COALESCE($6,0),
        $7,
        COALESCE($8,0)
      )

      RETURNING *
      `,
      [
        name,
        address || null,
        city,
        assignedManagerId || null,
        stage || null,
        progress ?? null,
        deadline || null,
        budgetCents ?? null
      ]
    )



    const workId = work.rows[0].id



    // vincula equipes na obra

    if(Array.isArray(teamIds) && teamIds.length){

      const teams = await client.query(
        `
        SELECT id
        FROM teams
        WHERE id = ANY($1::uuid[])
        ${req.user.role === 'site_manager' ? 'AND created_by = $2' : ''}
        `,
        req.user.role === 'site_manager' ? [teamIds, req.user.id] : [teamIds],
      )


      if(teams.rowCount !== teamIds.length){

        await client.query('ROLLBACK')

        return res.status(400).json({
          error:'Equipe inválida.'
        })
      }



      for(const teamId of teamIds){

        await client.query(
          `
          INSERT INTO work_teams
          (
            work_id,
            team_id
          )
          VALUES
          ($1,$2)
          `,
          [
            workId,
            teamId
          ]
        )

      }

    }



    await client.query('COMMIT')


    return res.status(201).json({
      work:work.rows[0]
    })


  }catch(error){

    await client.query('ROLLBACK')

    return next(error)

  }finally{

    client.release()

  }

})





// membros da equipe da obra
worksRouter.get('/:workId/team', requireRole('admin','site_manager'), async(req,res,next)=>{

  try {


    if (!(await canManageWork(req.user, req.params.workId))) {
      return res.status(403).json({ error: 'Você não tem acesso a esta obra.' })
    }

    const result = await query(
      `
      SELECT

        workers.id,
        workers.name,
        workers.worker_type,
        workers.phone_last4,
        workers.whatsapp_enabled

      FROM work_teams

      JOIN team_members
        ON team_members.team_id = work_teams.team_id

      JOIN workers
        ON workers.id = team_members.worker_id

      WHERE work_teams.work_id=$1

      ORDER BY workers.worker_type, workers.name

      `,
      [
        req.params.workId
      ]
    )


    return res.json({
      members:result.rows
    })


  }catch(error){

    return next(error)

  }

})

worksRouter.get('/:workId/teams', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    if (!(await canManageWork(req.user, req.params.workId))) {
      return res.status(403).json({ error: 'Você não tem acesso a esta obra.' })
    }
    const result = await query(
      `SELECT teams.id, teams.name, COUNT(team_members.worker_id)::INTEGER AS members_count
       FROM work_teams
       JOIN teams ON teams.id = work_teams.team_id
       LEFT JOIN team_members ON team_members.team_id = teams.id
       WHERE work_teams.work_id = $1
       GROUP BY teams.id
       ORDER BY teams.name`,
      [req.params.workId],
    )
    return res.json({ teams: result.rows })
  } catch (error) { return next(error) }
})

worksRouter.post('/:workId/teams', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const { teamId } = req.body
    if (!teamId) return res.status(400).json({ error: 'Selecione uma equipe.' })

    if (!(await canManageWork(req.user, req.params.workId))) {
      return res.status(403).json({ error: 'Você só pode alterar suas próprias obras.' })
    }
    const team = await query(
      req.user.role === 'admin'
        ? 'SELECT id, name FROM teams WHERE id = $1'
        : 'SELECT id, name FROM teams WHERE id = $1 AND created_by = $2',
      req.user.role === 'admin' ? [teamId] : [teamId, req.user.id],
    )
    if (!team.rows[0]) return res.status(404).json({ error: 'Equipe não encontrada.' })
    await query('INSERT INTO work_teams (work_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.params.workId, teamId])
    return res.status(201).json({ team: team.rows[0] })
  } catch (error) { return next(error) }
})




// excluir obra
worksRouter.delete('/:workId', requireRole('admin'), async(req,res,next)=>{

  try {

    const result = await query(
      `
      DELETE FROM works
      WHERE id=$1
      RETURNING id,name
      `,
      [
        req.params.workId
      ]
    )


    if(!result.rows[0]){
      return res.status(404).json({
        error:'Obra não encontrada.'
      })
    }


    return res.json({
      deletedWork:result.rows[0]
    })


  }catch(error){

    return next(error)

  }

})
