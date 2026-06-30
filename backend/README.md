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



