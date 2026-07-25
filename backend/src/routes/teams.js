import { Router } from 'express'
import { query, pool } from '../db/pool.js'
import { requireUser, requireRole } from '../lib/auth.js'

export const teamsRouter = Router()

teamsRouter.use(requireUser)


// listar equipes
teamsRouter.get('/', async (req, res, next) => {
  try {
    const params = []
    const where = req.user.role === 'site_manager'
      ? `WHERE teams.created_by = $1 OR EXISTS (
          SELECT 1 FROM work_teams
          JOIN works ON works.id = work_teams.work_id
          WHERE work_teams.team_id = teams.id AND works.manager_id = $1
        )`
      : ''
    if (req.user.role === 'site_manager') params.push(req.user.id)
    const result = await query(
      `
      SELECT
        teams.id,
        teams.name,
        teams.created_at,
        COUNT(team_members.worker_id)::INTEGER AS members_count
      FROM teams
      LEFT JOIN team_members
        ON team_members.team_id = teams.id
      ${where}
      GROUP BY teams.id
      ORDER BY teams.name
      `,
      params,
    )

    return res.json({
      teams: result.rows,
    })

  } catch(error) {
    return next(error)
  }
})



// criar equipe + membros
teamsRouter.post('/', requireRole('admin','site_manager'), async (req,res,next)=>{

  const client = await pool.connect()

  try {

    const {
      name,
      workerIds = [],
    } = req.body


    if(!name?.trim()){
      return res.status(400).json({
        error:'Nome da equipe é obrigatório.'
      })
    }


    await client.query('BEGIN')


    const exists = await client.query(
      `
      SELECT id
      FROM teams
      WHERE LOWER(name)=LOWER($1)
      `,
      [name.trim()]
    )


    if(exists.rows[0]){
      await client.query('ROLLBACK')

      return res.status(409).json({
        error:'Já existe uma equipe com esse nome.'
      })
    }



    const team = await client.query(
      `
      INSERT INTO teams
      (
        name,
        created_by
      )
      VALUES
      ($1,$2)
      RETURNING *
      `,
      [
        name.trim(),
        req.user.id
      ]
    )


    const teamId = team.rows[0].id



    const uniqueWorkerIds = Array.isArray(workerIds) ? [...new Set(workerIds)] : []
    if (!Array.isArray(workerIds)) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: 'Trabalhadores inválidos.' })
    }

    if(uniqueWorkerIds.length){

      const workers = await client.query(
        `
        SELECT id
        FROM workers
        WHERE id = ANY($1::uuid[])
        `,
        [
          uniqueWorkerIds
        ]
      )


      if(workers.rowCount !== uniqueWorkerIds.length){

        await client.query('ROLLBACK')

        return res.status(400).json({
          error:'Um ou mais trabalhadores inválidos.'
        })
      }



      for(const workerId of uniqueWorkerIds){

        await client.query(
          `
          INSERT INTO team_members
          (
            team_id,
            worker_id
          )
          VALUES
          ($1,$2)
          `,
          [
            teamId,
            workerId
          ]
        )

      }

    }


    await client.query('COMMIT')


    return res.status(201).json({
      team: team.rows[0]
    })


  }catch(error){

    await client.query('ROLLBACK')

    return next(error)

  }finally{

    client.release()

  }

})

teamsRouter.delete('/:teamId', requireRole('admin', 'site_manager'), async (req, res, next) => {
  try {
    const result = await query(
      req.user.role === 'admin'
        ? 'DELETE FROM teams WHERE id = $1 RETURNING id, name'
        : 'DELETE FROM teams WHERE id = $1 AND created_by = $2 RETURNING id, name',
      req.user.role === 'admin' ? [req.params.teamId] : [req.params.teamId, req.user.id],
    )
    if (!result.rows[0]) return res.status(404).json({ error: 'Equipe não encontrada.' })
    return res.json({ deletedTeam: result.rows[0] })
  } catch (error) { return next(error) }
})



// ver membros da equipe
teamsRouter.get('/:teamId/members', async(req,res,next)=>{

  try{

    const access = await query(
      req.user.role === 'admin'
        ? 'SELECT id FROM teams WHERE id = $1'
        : `SELECT id FROM teams WHERE id = $1 AND (created_by = $2 OR EXISTS (
            SELECT 1 FROM work_teams JOIN works ON works.id = work_teams.work_id
            WHERE work_teams.team_id = teams.id AND works.manager_id = $2
          ))`,
      req.user.role === 'admin' ? [req.params.teamId] : [req.params.teamId, req.user.id],
    )
    if (!access.rows[0]) return res.status(403).json({ error: 'Você não tem acesso a esta equipe.' })

    const result = await query(
      `
      SELECT
        workers.id,
        workers.name,
        workers.worker_type,
        workers.phone_last4,
        workers.whatsapp_enabled
      FROM team_members
      JOIN workers
        ON workers.id = team_members.worker_id
      WHERE team_members.team_id=$1
      ORDER BY workers.worker_type, workers.name
      `,
      [
        req.params.teamId
      ]
    )


    return res.json({
      members: result.rows
    })


  }catch(error){

    return next(error)
  }

})
