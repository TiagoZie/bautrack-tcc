
frontend/   Interface React
backend/    API Express
docker-compose.yml   PostgreSQL + Adminer

## Portas

Frontend:  http://127.0.0.1:5173 ou 5174
Backend:   http://127.0.0.1:3333
Adminer:   http://127.0.0.1:8080
Postgres:  localhost:5434


O Postgres do Docker usa `5434` no computador porque a porta `5432` ja estava ocupada.

## Subir banco de dados

Na raiz do projeto:

docker compose up -d postgres adminer


Checar se esta rodando:
docker compose ps


Checar se o Postgres esta pronto:
docker exec bautrack-postgres pg_isready -U postgres -d bautrack

## Abrir banco no navegador

Abra:
http://127.0.0.1:8080

Login do Adminer:

Sistema: PostgreSQL
Servidor: postgres
Usuario: postgres
Senha: postgres
Base de dados: bautrack

## Configurar backend

cd backend

No arquivo `backend/.env`, use:

PORT=3333
DATABASE_URL=postgres://postgres:postgres@localhost:5434/bautrack
JWT_SECRET=change-me-in-production
FRONTEND_ORIGIN=http://127.0.0.1:5174
WHATSAPP_WEBHOOK_VERIFY_TOKEN=defina-um-token-seguro
WHATSAPP_APP_SECRET=segredo-do-app-meta
WHATSAPP_ACCESS_TOKEN=token-de-acesso-permanente-da-meta
WHATSAPP_PHONE_NUMBER_ID=id-do-numero-no-whatsapp-business
WHATSAPP_GRAPH_VERSION=v22.0


## Criar tabelas e usuarios iniciais

Com o Postgres rodando:

cd backend
npm install
npm run db:setup


Usuarios seed:


Admin: admin@bautrack.local / admin123
Chefe: chefe@bautrack.local / obra123


## Rodar backend


cd backend
npm start


Testar se a API esta viva:

curl http://127.0.0.1:3333/health


Resposta esperada:


{"ok":true,"service":"bautrack-api"}


## Rodar frontend

Em outro terminal:

cd frontend
npm install
npm run dev


Abra a URL que o Vite mostrar, normalmente:


http://127.0.0.1:5173

## WhatsApp

O backend recebe mensagens da API do WhatsApp Business em `GET` e `POST /whatsapp/webhook`. Configure uma URL HTTPS pública (`https://seu-dominio/whatsapp/webhook`) na Meta e defina as variáveis acima no `backend/.env`. Textos, fotos, vídeos e documentos recebidos são registrados em `whatsapp_messages`; as fotos são acessíveis pelo backend em `GET /whatsapp/media/:mediaId` para usuários autenticados.

Para enviar uma meta, use `POST /whatsapp/goals/:goalId/send` autenticado, com `{ "to": "5542..." }`. Mensagens de texto proativas podem exigir um template aprovado pela Meta quando não houver uma janela de conversa ativa de 24 horas.
