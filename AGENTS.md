# AGENTS.md: fight-api

Instruções para agentes de IA e pessoas que trabalham neste repositório.

## O jogo

FIGHT é uma disputa online de cliques, inspirada nos sites que medem cliques por segundo (CPS). Um jogador cria uma sala com nome e, se quiser, senha, manda o link para um amigo, e quem clicar mais no tempo da partida vence. Depois vêm regras configuráveis por sala e modos: tela inteira clicável, só uma zona pequena, e zona que muda de lugar.

São dois repositórios:

- `fight-api` (este): Fastify, Socket.IO, Prisma com MongoDB, Zod.
- [`fight`](https://github.com/VictorWollyver/fight): o front em Next.js, com o design.

## Entregas

O plano dos dois repositórios fica em um lugar só: [`docs/MILESTONES.md` do `fight`](https://github.com/VictorWollyver/fight/blob/main/docs/MILESTONES.md). São 51 milestones pequenas, mais ideias futuras; aqui valem as marcadas como **API**. **Leia a milestone inteira antes de codar.**

- Uma milestone = um PR = um repositório. Se precisar mexer nos dois, são duas milestones.
- Branch `mXX-resumo` a partir de `main`; PR para `main` com título `[MXX] ...`. A branch `develop` é antiga e não é mais usada.
- Confira se as dependências já estão em `main`. Se não estiverem, pare e avise.
- Não aproveite o PR para refatorar o que a milestone não cita. Registre como milestone nova.
- O PR diz o que mudou, como testar e o que ficou de fora.
- Só está pronto quando o "Pronto quando" foi de fato verificado. Se não deu para verificar, diga.
- Mudou um evento ou resposta? Atualize o contrato abaixo no mesmo PR e avise quem está no front.
- Depois do merge, troque ⬜ por ✅ no título da milestone em `docs/MILESTONES.md`, com um commit no `main` do `fight`.
- Quem abre o PR não aprova o próprio PR: o outro da dupla revisa.

## Comandos

```bash
npm ci                # já roda o prisma generate
npm run dev           # precisa de .env com PORT=3001 e DATABASE_URL
npm run typecheck
npm test              # não precisa de Mongo; os testes de socket usam uma porta livre local
npm run build && npm start
npm run lint          # só confere
npm run format        # corrige formato e o que o Biome souber corrigir
```

O CI roda lint, typecheck, testes e build em todo PR para `main`.

## Decisões

- **O servidor decide tudo que vale ponto:** tempo, fase, contagem e vencedor. O cliente só informa a intenção.
- **O que está acontecendo fica na memória; o que precisa durar fica no Mongo.** Jogadores, placar e fase vivem no `RoomManager`. O banco guarda os dados da sala (nome, hash da senha, modo, regras) e, no futuro, o histórico. Nunca duplique a contagem de jogadores no banco.
- Consequência aceita: uma instância só, e reiniciar a API encerra as partidas. Ao iniciar, ela apaga todas as salas do banco, e sala vazia some após 60 s. Redis resolve as duas coisas e ficou decidido como a última milestone (M57); por isso o acesso às salas passa pela interface `RoomStore`. Não o adicione antes disso.
- As regras do jogo ficam em classes sem Fastify nem Socket.IO, com relógio injetável. Rotas e sockets só validam e chamam essas classes.
- Todo dado que chega, HTTP ou socket, passa pelo Zod antes de ser usado.
- Senha: só o hash é guardado. Senha e hash nunca saem em resposta, evento ou log.
- Evento de sala vai para `io.to(roomId)`. `io.emit` atinge todo mundo e não deve ser usado.
- `socket.id` muda a cada reconexão: não é identidade do jogador. Use `playerId`, que é público, e `playerToken`, que só o dono recebe.
- Mensagens ao usuário em pt-BR; código em inglês; sem `any`.

## Contrato (alvo)

> Já implementado: HTTP, sala, pronto, partida e cliques (até a M25). Faltam `room:config`, `match:zone`, `config` e `connected`. O `playerToken` é devolvido, mas só passa a ser aceito na M27, e o `match:click` ainda ignora `x` e `y`.

### HTTP

| Rota | Resposta |
|---|---|
| `GET /rooms` | `{ data: RoomSummary[] }`, só salas com vaga |
| `POST /rooms` | `201 { data: RoomSummary, hostToken }` |
| `GET /rooms/:id` | `{ data: RoomSummary }` ou 404 |
| `GET /health` | `{ ok: true }` |

`RoomSummary` = `{ id, name, hasPassword, gameMode, playersCount, maxPlayers }`

Erro: `{ code, message }`, com status 400 `INVALID_INPUT`, 401 `WRONG_PASSWORD`, 404 `ROOM_NOT_FOUND`, 409 `ROOM_FULL`, 409 `NICKNAME_TAKEN`, 409 `ALREADY_IN_ROOM` ou 409 `MATCH_IN_PROGRESS`. Rota inexistente responde 404 `NOT_FOUND`, e falha inesperada, 500 `INTERNAL_ERROR`. Já implementado (M09): as rotas lançam `AppError`, e só `src/lib/errors.ts` monta a resposta.

### Cliente para servidor

| Evento | Dados | Observação |
|---|---|---|
| `room:join` | `{ roomId, nickname, password?, hostToken?, playerToken? }` | Responde `{ ok: true, playerId, playerToken, state }` ou `{ ok: false, code, message }` |
| `room:leave` | nenhum | Fechar a aba tem o mesmo efeito, após o prazo de reconexão (M27) |
| `room:config` | regras alteradas | Só o dono, só no lobby (M43) |
| `player:ready` | `{ ready }` | Só no lobby |
| `match:click` | `{ x?, y? }` | De 0 a 1, relativo à arena; usado a partir da M48 |

### Servidor para a sala

| Evento | Dados |
|---|---|
| `room:state` | Estado completo: `{ id, name, hostId, phase, gameMode, config, players: [{ id, nickname, ready, connected, score }] }` |
| `match:countdown` | `{ remainingMs }` |
| `match:start` | `{ durationMs }` |
| `match:score` | `{ scores: { [playerId]: number }, remainingMs }`, até 10 por segundo |
| `match:zone` | `{ x, y, width, height, nextInMs? }`, a partir da M48 |
| `match:end` | `{ results: [{ playerId, nickname, clicks, cps }], winnerId, reason }`, com `winnerId: null` em empate e `reason` igual a `TIME_UP` ou `PLAYER_LEFT` |

Fases: `LOBBY → COUNTDOWN → PLAYING → FINISHED → LOBBY`. O `FINISHED` dura 1 s e a sala volta sozinha ao lobby; a revanche é um novo `player:ready`.

Envie tempo **restante**, nunca o horário: os relógios dos computadores são diferentes.
