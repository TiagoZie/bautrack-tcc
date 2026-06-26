# Bautrack Backend

Primeira API do Bautrack com login por perfil e entrada de funcionario por codigo.

## Stack

- Node.js
- Express
- PostgreSQL
- JWT
- bcrypt

## Configuracao com Docker

```bash
docker compose up -d postgres adminer
cp .env.example .env
npm install
npm run db:setup
npm run dev
```

O `DATABASE_URL` atual usa o Postgres do Docker na porta `5434`:

```txt
postgres://postgres:postgres@localhost:5434/bautrack
```

Adminer para ver o banco no navegador:

```txt
http://127.0.0.1:8080
```

## Usuarios seed

- Admin: `admin@bautrack.local` / `admin123`
- Chefe de obras: `chefe@bautrack.local` / `obra123`

## Fluxo de acesso

1. Admin entra com email e senha.
2. Admin cria chefes de obra e obras.
3. Chefe entra com email e senha.
4. Chefe cria um codigo de equipe para uma obra.
5. Funcionario entra apenas com nome e codigo.

## Rotas principais

- `GET /health`
- `POST /auth/login`
- `POST /auth/worker-entry`
- `GET /users/me`
- `POST /users`
- `GET /works`
- `POST /works`
- `POST /access-codes`
- `GET /access-codes`
- `POST /access-codes/:id/revoke`
- `GET /goals`
- `POST /goals`
- `GET /goals/worker/today`
- `POST /goals/:goalId/photos`
