function Dashboard() {
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src={logo} className="brand-logo" alt="Bautrack"/>
          <div>
            <strong>Bautrack</strong>
            <span>Gestao de obras</span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Modulos do sistema">
          <a href="#obras">Obras</a>
          <a href="#metas">Metas</a>
          <a href="#whatsapp">WhatsApp</a>
          <a href="#custos">Custos</a>
          <a href="#analises">Analises</a>
        </nav>

        <section className="pilot-box">
          <span className="eyebrow">Piloto real</span>
          <strong>7 semanas</strong>
          <p>Coleta de metas, fotos, custos e clima para medir impacto operacional.</p>
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <span className="eyebrow">Painel executivo</span>
            <h1>Controle integrado de obras</h1>
            <p className="session-line">
              {session.user.name} · {session.user.role === 'admin' ? 'Admin' : 'Chefe de obras'}
            </p>
          </div>
          <div className="topbar-actions">
            <button type="button" className="primary-button">
              Nova meta diaria
            </button>
            <button type="button" className="icon-button" aria-label="Gerar relatorio">
              Relatórios
            </button>
            <button type="button" className="icon-button" onClick={() => navigate("/obras")}>
              Adicionar Obra
            </button>
            <button type="button" className="secondary-button" onClick={() => setSession(null)}>
              Sair
            </button>
          </div>
        </header>

        <section className="metric-grid" aria-label="Indicadores gerais">
          <Metric label="Progresso medio" value={`${totals.avgProgress}%`} detail={`${visibleWorks.length} obras ativas`} />
          <Metric label="Orcamento total" value={formatCurrency(totals.budget)} detail="base historica" />
          <Metric label="Despesa registrada" value={formatCurrency(totals.spent)} detail="materiais e equipes" />
          <Metric label="Saldo previsto" value={formatCurrency(totals.balance)} detail="antes de ajustes" />
        </section>

        <section className="content-grid">
          <section className="panel wide" id="obras">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.1 e 2.4</span>
                <h2>Obras e historico operacional</h2>
              </div>
              <div className="segmented-control" aria-label="Selecionar obra">
                {visibleWorks.map((work) => (
                  <button
                    key={work.id}
                    type="button"
                    className={work.id === activeWorkId ? 'is-active' : ''}
                    onClick={() => setActiveWorkId(work.id)}
                  >
                    {work.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="work-detail">
              <div>
                <h3>{activeWork.name}</h3>
                <p>
                  {activeWork.stage} com {activeWork.crew}, gestao de {activeWork.manager}.
                </p>
              </div>
              <div className={`risk-pill ${activeWork.delayRisk}`}>
                Risco {activeWork.delayRisk}
              </div>
            </div>

            <div className="progress-row">
              <span>Avanco fisico</span>
              <strong>{activeWork.progress}%</strong>
            </div>
            <div className="progress-track">
              <span style={{ width: `${activeWork.progress}%` }} />
            </div>

            <div className="data-table">
              <div>
                <span>Prazo</span>
                <strong>{activeWork.deadline}</strong>
              </div>
              <div>
                <span>Orcamento</span>
                <strong>{formatCurrency(activeWork.budget)}</strong>
              </div>
              <div>
                <span>Gasto atual</span>
                <strong>{formatCurrency(activeWork.spent)}</strong>
              </div>
              <div>
                <span>Dias afetados pelo clima</span>
                <strong>{activeWork.weatherImpact}</strong>
              </div>
            </div>
          </section>

          <section className="panel" id="metas">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.1</span>
                <h2>Metas e fotos</h2>
              </div>
            </div>
            <div className="goal-list">
              {workGoals.map((goal) => (
                <article key={goal.id} className="goal-item">
                  <div>
                    <strong>{goal.task}</strong>
                    <span>
                      Enviada {goal.sentAt} · {goal.photos} fotos
                    </span>
                  </div>
                  <StatusBadge label={goal.status} />
                </article>
              ))}
            </div>
          </section>

          <section className="panel" id="whatsapp">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.2</span>
                <h2>Central WhatsApp</h2>
              </div>
            </div>
            <textarea
              aria-label="Mensagem para equipes"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button type="button" className="primary-button full-width">
              Enviar para equipe da obra
            </button>
            <div className="thread-list">
              {whatsappThreads.map((thread) => (
                <div key={thread.crew} className="thread-item">
                  <div>
                    <strong>{thread.crew}</strong>
                    <span>{thread.last}</span>
                  </div>
                  <small className={thread.tone}>{thread.unread}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Acesso sem login</span>
                <h2>Codigo da equipe</h2>
              </div>
            </div>
            <form className="code-form" onSubmit={handleCreateAccessCode}>
              <label>
                Obra
                <select name="workId" defaultValue={activeWork.id}>
                  {visibleWorks.map((work) => (
                    <option key={work.id} value={work.id}>
                      {work.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Equipe
                <input name="crewLabel" placeholder="Equipe Alfa" required />
              </label>
              <label>
                Validade
                <select name="expiresInHours" defaultValue="24">
                  <option value="8">8 horas</option>
                  <option value="24">24 horas</option>
                  <option value="72">3 dias</option>
                </select>
              </label>
              <button type="submit" className="primary-button full-width">
                Criar codigo
              </button>
              {codeError ? <p className="form-error">{codeError}</p> : null}
            </form>
            <div className="access-code-list">
              {accessCodes.slice(0, 3).map((item) => (
                <div key={item.id} className="access-code-card">
                  <div className="qr-preview" aria-label={`QR visual para ${item.code}`}>
                    {item.code}
                  </div>
                  <div>
                    <strong>{item.code}</strong>
                    <span>{item.crew_label} · {item.work_name || activeWork.name}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel wide" id="custos">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.3</span>
                <h2>Despesas e relatorios</h2>
              </div>
              <button type="button" className="secondary-button">
                Exportar CSV
              </button>
            </div>
            <div className="expense-list">
              {workExpenses.map((expense) => (
                <div key={expense.item} className="expense-row">
                  <div>
                    <strong>{expense.item}</strong>
                    <span>{expense.type}</span>
                  </div>
                  <strong>{formatCurrency(expense.value)}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" id="analises">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.5</span>
                <h2>Clima x prazo</h2>
              </div>
            </div>
            <div className="weather-grid">
              {weatherLog.map((day) => (
                <div key={day.day} className="weather-day">
                  <strong>{day.day}</strong>
                  <span>{day.rain}</span>
                  <small>{day.impact}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">2.6</span>
                <h2>Preco de materiais</h2>
              </div>
            </div>
            <div className="price-list">
              {materialPrices.map((material) => (
                <div key={material.item} className="price-row">
                  <div>
                    <strong>{material.item}</strong>
                    <span>
                      {material.supplier} · mercado {formatCurrency(material.market)}
                    </span>
                  </div>
                  <b className={material.diff > 10 ? 'danger' : 'ok'}>
                    {material.diff > 0 ? '+' : ''}
                    {material.diff}%
                  </b>
                </div>
              ))}
            </div>
          </section>
        </section>
      </section>
    </main>
  )
}

export default Dashboard