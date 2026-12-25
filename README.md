# fight-api

API do [FIGHT](https://github.com/VictorWollyver/fight), uma disputa online de cliques. Fastify, Socket.IO e Prisma com MongoDB.

## Rodar na sua máquina

Você não precisa de Docker nem de MongoDB instalado: o banco fica no MongoDB Atlas, de graça.

### 1. Instale o Node

Use a versão que está em [`.nvmrc`](.nvmrc), por [nodejs.org](https://nodejs.org) ou por um gerenciador de versões. Confira com `node -v`.

### 2. Baixe o projeto

```bash
git clone https://github.com/VictorWollyver/fight-api.git
cd fight-api
npm ci
```

O `npm ci` também gera o cliente do Prisma.

### 3. Crie o seu banco

Cada pessoa usa o próprio banco. Não compartilhe: ao iniciar, a API apaga todas as salas que estiverem nele. Em [cloud.mongodb.com](https://cloud.mongodb.com):

1. Crie uma conta e um cluster **gratuito** (Free, ou M0). Ele já vem com o replica set que o Prisma pede.
2. Em **Database Access**, crie um usuário com senha e permissão de leitura e escrita. Prefira senha só com letras e números: símbolos como `@` e `/` precisam ser codificados na URL.
3. Em **Network Access**, libere o seu IP atual. Se o seu IP mudar, repita este passo.
4. No cluster, clique em **Connect**, depois **Drivers**, e copie a URL que começa com `mongodb+srv://`.

### 4. Crie o `.env`

Copie o exemplo:

```bash
cp .env.example .env
```

Em `DATABASE_URL`, cole a sua URL, troque usuário e senha e **acrescente o nome do banco, `fight`, antes do `?`**:

```
DATABASE_URL="mongodb+srv://usuario:senha@cluster0.exemplo.mongodb.net/fight?retryWrites=true&w=majority"
```

O `.env` está no `.gitignore`. Nunca coloque a URL real no Git.

### 5. Suba a API

```bash
npm run dev
```

Quando aparecer `Server running on port 3001`, abra <http://localhost:3001/rooms>. A resposta esperada, com o banco vazio, é:

```json
{ "message": "Sucesso ao buscar salas!", "data": [] }
```

Não é preciso criar tabelas: a coleção nasce quando a primeira sala é criada. Para jogar pela tela, suba também o [front](https://github.com/VictorWollyver/fight).

## Se der errado

| Mensagem | O que fazer |
|---|---|
| `.env: not found` | Faltou o passo 4. |
| `Server selection timeout` | O IP não está liberado em Network Access, ou o cluster está pausado. |
| `bad auth` ou `SCRAM failure` | Usuário ou senha errados na URL, ou símbolo sem codificar. |
| `empty database name not allowed` | Faltou `/fight` antes do `?` na URL. |
| `EADDRINUSE` | A porta 3001 está em uso. Feche o outro processo, ou mude `PORT` e o endereço da API no front. |

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe a API e reinicia a cada alteração |
| `npm run lint` | Confere o código, sem alterar nada |
| `npm run format` | Corrige a formatação |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes, sem precisar de Mongo |
| `npm run build` | Compila para `dist/` |
| `npm start` | Sobe a versão compilada |

Regras de trabalho e decisões técnicas: [`AGENTS.md`](AGENTS.md).
