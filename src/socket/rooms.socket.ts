import type { DefaultEventsMap, Server } from "socket.io";
import { z } from "zod";
import type { RoomManager } from "../class/RoomManager";
import { AppError, toErrorBody } from "../lib/errors";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "./events";

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

const JoinSchema = z.object(
	{
		roomId: z.string({ message: "Informe a sala" }).min(1, { message: "Informe a sala" }),
		nickname: z.string({ message: "O nickname é obrigatório" }).trim().min(1, { message: "O nickname é obrigatório" }).max(16, { message: "O nickname pode ter no máximo 16 caracteres" }),
		password: z.string({ message: "A senha precisa ser um texto" }).optional(),
		hostToken: z.string({ message: "O hostToken precisa ser um texto" }).optional(),
	},
	{ message: "Informe a sala e o nickname" },
);

const ReadySchema = z.object({ ready: z.boolean() });

export function registerRoomSocket(io: GameServer, roomManager: RoomManager) {
	io.on("connection", (socket) => {
		let queue = Promise.resolve();

		function enqueue(task: () => Promise<void>) {
			queue = queue.then(task).catch((error) => {
				toErrorBody(error);
			});
		}

		async function join(payload: unknown) {
			const { roomId, ...access } = JoinSchema.parse(payload);

			if (socket.data.session) {
				throw new AppError("ALREADY_IN_ROOM", "Você já está em uma sala!");
			}

			const joined = await roomManager.join(roomId, access);

			socket.data.session = { roomId, playerId: joined.playerId };
			await socket.join(roomId);

			return joined;
		}

		async function leave() {
			const { session } = socket.data;

			if (!session) {
				return;
			}

			socket.data.session = undefined;
			await socket.leave(session.roomId);
			await roomManager.leave(session.roomId, session.playerId);
		}

		async function setReady(payload: unknown) {
			const { ready } = ReadySchema.parse(payload);
			const { session } = socket.data;

			if (session) {
				await roomManager.setReady(session.roomId, session.playerId, ready);
			}
		}

		async function click() {
			const { session } = socket.data;

			if (session) {
				await roomManager.click(session.roomId, session.playerId);
			}
		}

		socket.on("room:join", (payload, respond) => {
			if (typeof respond !== "function") {
				return;
			}

			enqueue(async () => {
				try {
					const joined = await join(payload);

					respond({ ok: true, ...joined });
					io.to(joined.state.id).emit("room:state", joined.state);
				} catch (error) {
					respond({ ok: false, ...toErrorBody(error) });
				}
			});
		});

		socket.on("room:leave", () => enqueue(leave));
		socket.on("player:ready", (payload) => enqueue(() => setReady(payload)));
		socket.on("match:click", () => enqueue(click));
		socket.on("disconnect", () => enqueue(leave));
	});
}
