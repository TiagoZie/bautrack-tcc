import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Sidebar from '../components/sidebar'
import { apiRequest } from '../services/api'


const todayIso = () => {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60_000
  return new Date(now - offset).toISOString().slice(0, 10)
}


function NovasObras({ session }) {

  const navigate = useNavigate()

  const [users, setUsers] = useState([])
  const [teams, setTeams] = useState([])
  const [selectedTeams, setSelectedTeams] = useState([])

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [isSubmitting, setIsSubmitting] = useState(false)


  const directors = users.filter(
    (user) => user.role === 'site_manager'
  )


  useEffect(() => {

    async function loadUsers(){

      try {

        const [usersData, teamsData] = await Promise.all([
          apiRequest('/users', { token: session.token }),
          apiRequest('/teams', { token: session.token }),
        ])
        setUsers(usersData.users || [])
        setTeams(teamsData.teams || [])

      } catch(err){

        setError(err.message)

      }

    }


    loadUsers()

  },[session.token])



  async function handleWorkSubmit(event){

    event.preventDefault()

    const formElement = event.currentTarget

    const form = new FormData(formElement)


    setError('')
    setSuccess('')
    setIsSubmitting(true)



    try{


      await apiRequest('/works',{

        method:'POST',

        token:session.token,


        body:{


          name: form.get('name'),

          address: form.get('address'),

          city: form.get('city'),


          managerId:
            form.get('managerId') || null,


          stage:
            form.get('stage'),


          deadline:
            form.get('deadline') || null,


          budgetCents:
            Math.round(
              Number(form.get('budget') || 0) * 100
            ),
          teamIds: selectedTeams,


        }

      })


      setSuccess(
        'Obra cadastrada com sucesso.'
      )


      formElement.reset()
      setSelectedTeams([])


    }catch(err){

      setError(err.message)

    }finally{

      setIsSubmitting(false)

    }

  }

  function toggleTeam(teamId) {
    setSelectedTeams((current) => current.includes(teamId)
      ? current.filter((id) => id !== teamId)
      : [...current, teamId])
  }



  return (

    <main className="app-shell">

      <Sidebar />


      <section className="workspace">


        <header className="topbar">

          <div>

            <span className="eyebrow">
              Cadastro
            </span>

            <h1>
              Nova obra
            </h1>

          </div>


          <div className="topbar-actions">

            <button
              type="button"
              className="secondary-button"
              onClick={() => navigate('/')}
            >

              Voltar

            </button>


          </div>


        </header>



        {error &&
          <p className="form-error">
            {error}
          </p>
        }


        {success &&
          <p className="form-success">
            {success}
          </p>
        }




        <section className="panel form-panel">


          <form
            className="auth-form"
            onSubmit={handleWorkSubmit}
          >


            <label>

              Nome da obra

              <input
                name="name"
                required
              />

            </label>

            <div>
              <span className="eyebrow">Equipes da obra</span>
              <p className="helper-text">Selecione as equipes que poderão receber metas nesta obra.</p>
              <div className="people-list">
                {teams.length ? teams.map((team) => <label className="person-row" key={team.id}>
                  <span><input type="checkbox" checked={selectedTeams.includes(team.id)} onChange={() => toggleTeam(team.id)} /> {team.name} ({team.members_count} integrante(s))</span>
                </label>) : <p className="helper-text">Nenhuma equipe cadastrada. Crie-a em Equipe antes de salvar a obra.</p>}
              </div>
            </div>



            <label>

              Endereço

              <input
                name="address"
              />

            </label>



            <label>

              Cidade


              <select
                name="city"
                defaultValue="São João do Triunfo"
                required
              >

                <option>
                  São João do Triunfo
                </option>


                <option>
                  Rio Claro do Sul
                </option>


                <option>
                  São Mateus do Sul
                </option>


              </select>


            </label>





            <label>

              Diretor responsável


              <select
                name="managerId"
                defaultValue=""
              >

                <option value="">
                  Sem diretor
                </option>


                {directors.map((user)=>(

                  <option
                    key={user.id}
                    value={user.id}
                  >

                    {user.name}

                  </option>

                ))}


              </select>


            </label>





            <label>

              Etapa


              <select
                name="stage"
                defaultValue="planejamento"
              >

                <option value="planejamento">
                  Planejamento
                </option>


                <option value="fundacao">
                  Fundação
                </option>


                <option value="estrutura">
                  Estrutura
                </option>


                <option value="acabamento">
                  Acabamento
                </option>


              </select>


            </label>





            <label>

              Prazo


              <input

                name="deadline"

                type="date"

                min={todayIso()}

                defaultValue={todayIso()}

              />


            </label>





            <label>

              Orçamento


              <input

                name="budget"

                type="number"

                min="0"

                step="0.01"

                defaultValue="0"

              />


            </label>





            <button

              type="submit"

              className="primary-button"

              disabled={isSubmitting}

            >

              {isSubmitting
                ? 'Salvando...'
                : 'Salvar obra'
              }


            </button>



          </form>


        </section>


      </section>


    </main>

  )

}


export default NovasObras
