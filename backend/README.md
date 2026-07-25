## Stack

- Node.js
- Express
- PostgreSQL
- JWT
- bcrypt

## Configuracao com Docker

docker compose up -d postgres adminer
cp .env.example .env
npm install
npm run db:setup
npm run dev

O `DATABASE_URL` atual usa o Postgres do Docker na porta `5434`:

postgres://postgres:postgres@localhost:5434/bautrack


Adminer para ver o banco no navegador:
http://127.0.0.1:8080


## Usuarios seed

- Admin: `admin@bautrack.local` / `admin123`
- Chefe de obras: `chefe@bautrack.local` / `obra123`

## Equipe da obra

- Na tela **Obras e acessos**, crie uma conta de **Diretor da obra** e atribua-a à obra no cadastro.
- Em **Contas da obra**, marque **É integrante da equipe** para criar um acesso por QR, sem e-mail ou senha.
- Marque **É pedreiro** para dar ao integrante a visão da obra vinculada; deixe desmarcado para um ajudante com acesso básico.
- O cálculo de mão de obra é lançado automaticamente em **Orçamento e gastos** ao salvar a obra. Outros gastos também são registrados nesse mesmo painel.

## Receber mensagens do WhatsApp

O backend expõe `GET` e `POST /webhooks/whatsapp`, compatíveis com a verificação do webhook. Configure `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `DATAFY_API_TOKEN` e, opcionalmente, `DATAFY_API_URL` no `backend/.env`, além da URL pública HTTPS `https://seu-dominio/webhooks/whatsapp` no painel do provedor. Mensagens recebidas são registradas em `whatsapp_messages`; metas podem ser enviadas por `POST /whatsapp/goals/:goalId/send` com o número de destino. Se o provedor não encaminhar `x-hub-signature-256`, defina explicitamente `WHATSAPP_WEBHOOK_ALLOW_UNSIGNED=true` no ambiente de produção; mantenha o valor `false` para a API direta da Meta.
