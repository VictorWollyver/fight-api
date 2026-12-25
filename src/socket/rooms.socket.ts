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

export function registerRoomSocket(io: GameServer, roomManager: RoomManager) {
	io.on("connection", (socket) => {
		socket.on("room:join", async (payload, respond) => {
			if (typeof respond !== "function") {
				return;
			}

			try {
				const { roomId, ...access } = JoinSchema.parse(payload);

				if (socket.data.roomId) {
					throw new AppError("ALREADY_IN_ROOM", "Você já está em uma sala!");
				}

				socket.data.roomId = roomId;

				try {
					const joined = await roomManager.join(roomId, access);

					await socket.join(roomId);
					respond({ ok: true, ...joined });
					io.to(roomId).emit("room:state", joined.state);
				} catch (error) {
					socket.data.roomId = undefined;
					throw error;
				}
			} catch (error) {
				respond({ ok: false, ...toErrorBody(error) });
			}
		});
	});
}
