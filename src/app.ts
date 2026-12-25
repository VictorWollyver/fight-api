import cors from "@fastify/cors";
import { fastify } from "fastify";
import { Server } from "socket.io";

import { RoomManager } from "./class/RoomManager";
import { MemoryRoomStore } from "./class/RoomStore";
import type { MatchTimings } from "./class/match";
import { registerErrorHandlers } from "./lib/errors";
import { deleteSavedRoom } from "./lib/saved-rooms";
import { rooms } from "./routes";
import { type GameServer, registerRoomSocket } from "./socket/rooms.socket";

export function buildApp({ timings }: { timings?: MatchTimings } = {}) {
	const app = fastify();

	registerErrorHandlers(app);

	app.register(cors, {
		origin: "*",
	});

	const io: GameServer = new Server(app.server, {
		cors: {
			origin: "*",
		},
	});

	const roomManager = new RoomManager(new MemoryRoomStore(), {
		notify: (roomId, event, ...args) => io.to(roomId).emit(event, ...args),
		onRoomRemoved: deleteSavedRoom,
		timings,
	});

	app.addHook("preClose", async () => {
		io.disconnectSockets(true);
		io.engine.close();
	});

	app.get("/health", async () => ({ ok: true }));

	app.register(rooms, { prefix: "/rooms", roomManager });

	registerRoomSocket(io, roomManager);

	return app;
}
