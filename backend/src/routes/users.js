import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { query } from '../db/pool.js'
import { requireRole, requireUser } from '../lib/auth.js'

export const usersRouter = Router()

usersRouter.use(requireUser)


usersRouter.get('/me', async (req, res, next) => {
  try {
    const result = await query(
      `
      SELECT id, name, email, role, created_at
      FROM users
      WHERE id = $1
      `,
      [req.user.id],
    )

    return res.json({ user: result.rows[0] })
  } catch (error) {
    return next(error)
  }
})
usersRouter.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body


    if (!name || !email || !password || !role) {
      return res.status(400).json({
        error: 'Nome, email, senha e cargo são obrigatórios.'
      })
    }


    if (!['admin', 'site_manager'].includes(role)) {
      return res.status(400).json({
        error: 'Cargo inválido.'
      })
    }


    const passwordHash = await bcrypt.hash(password, 12)


    const result = await query(
      `
      INSERT INTO users
      (
        name,
        email,
        password_hash,
        role
      )
      VALUES ($1,$2,$3,$4)
      RETURNING id,name,email,role,created_at
      `,
      [
        name,
        email.toLowerCase(),
        passwordHash,
        role
      ],
    )


    return res.status(201).json({
      user: result.rows[0]
    })


  } catch(error){

    if(error.code === '23505'){
      return res.status(409).json({
        error:'Email já cadastrado.'
      })
    }

    return next(error)
  }
})



usersRouter.get('/', requireRole('admin'), async (_req,res,next)=>{
  try{

    const result = await query(
      `
      SELECT
        id,
        name,
        email,
        role,
        created_at
      FROM users
      ORDER BY created_at DESC
      `
    )


    return res.json({
      users: result.rows
    })

  }catch(error){
    return next(error)
  }
})



usersRouter.delete('/:userId', requireRole('admin'), async(req,res,next)=>{

  try{

    if(req.params.userId === req.user.id){
      return res.status(400).json({
        error:'Você não pode excluir sua própria conta.'
      })
    }


    const result = await query(
      `
      DELETE FROM users
      WHERE id=$1
      RETURNING id,name,role
      `,
      [req.params.userId]
    )


    if(!result.rows[0]){
      return res.status(404).json({
        error:'Usuário não encontrado.'
      })
    }


    return res.json({
      deletedUser: result.rows[0]
    })


  }catch(error){
    return next(error)
  }

})