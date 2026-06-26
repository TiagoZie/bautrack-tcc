# Bautrack

Guia rapido de comandos para rodar e checar o projeto.

## Estrutura

```txt
frontend/   Interface React
backend/    API Express
docker-compose.yml   PostgreSQL + Adminer
```

## Portas

```txt
Frontend:  http://127.0.0.1:5173 ou 5174
Backend:   http://127.0.0.1:3333
Adminer:   http://127.0.0.1:8080
Postgres:  localhost:5434
```

O Postgres do Docker usa `5434` no computador porque a porta `5432` ja estava ocupada.

## Subir banco de dados

Na raiz do projeto:

```bash
docker compose up -d postgres adminer
```

Checar se esta rodando:

```bash
docker compose ps
```

Checar se o Postgres esta pronto:

```bash
docker exec bautrack-postgres pg_isready -U postgres -d bautrack
```

## Abrir banco no navegador

Abra:

```txt
http://127.0.0.1:8080
```

Login do Adminer:

```txt
Sistema: PostgreSQL
Servidor: postgres
Usuario: postgres
Senha: postgres
Base de dados: bautrack
```

## Configurar backend

```bash
cd backend
cp .env.example .env
```

No arquivo `backend/.env`, use:

```env
PORT=3333
DATABASE_URL=postgres://postgres:postgres@localhost:5434/bautrack
JWT_SECRET=change-me-in-production
FRONTEND_ORIGIN=http://127.0.0.1:5174
```

Se o frontend abrir em `5173`, pode trocar o `FRONTEND_ORIGIN` para:

```env
FRONTEND_ORIGIN=http://127.0.0.1:5173
```

## Criar tabelas e usuarios iniciais

Com o Postgres rodando:

```bash
cd backend
npm install
npm run db:setup
```

Usuarios seed:

```txt
Admin: admin@bautrack.local / admin123
Chefe: chefe@bautrack.local / obra123
```

## Rodar backend

```bash
cd backend
npm start
```

Testar se a API esta viva:

```bash
curl http://127.0.0.1:3333/health
```

Resposta esperada:

```json
{"ok":true,"service":"bautrack-api"}
```

## Rodar frontend

Em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

Abra a URL que o Vite mostrar, normalmente:

```txt
http://127.0.0.1:5173
```

ou:

```txt
http://127.0.0.1:5174
```

## Fluxo de teste

1. Suba o banco:

```bash
docker compose up -d postgres adminer
```

2. Rode o backend:

```bash
cd backend
npm start
```

3. Rode o frontend:

```bash
cd frontend
npm run dev
```

4. Entre como chefe:

```txt
chefe@bautrack.local
obra123
```

5. Crie um codigo de equipe no painel.

6. Saia e entre como funcionario usando nome + codigo.

## Ver dados direto pelo terminal

Abrir `psql` dentro do container:

```bash
docker exec -it bautrack-postgres psql -U postgres -d bautrack
```

Comandos uteis dentro do `psql`:

```sql
\dt
SELECT email, role FROM users;
SELECT name, stage, progress FROM works;
SELECT code, crew_label, expires_at FROM crew_access_codes;
\q
```

## Resetar banco

Use isto apenas se quiser apagar os dados e recomecar:

```bash
docker compose down
docker volume rm bautrack_bautrack-postgres-data
docker compose up -d postgres adminer
cd backend
npm run db:setup
```

## Problemas comuns

Se o Docker reclamar da porta `5432`, esta tudo bem: este projeto usa `5434`.

Se a API nao conectar no banco, confira:

```bash
docker compose ps
docker exec bautrack-postgres pg_isready -U postgres -d bautrack
cat backend/.env
```

O `DATABASE_URL` precisa apontar para:

```txt
postgres://postgres:postgres@localhost:5434/bautrack
```
