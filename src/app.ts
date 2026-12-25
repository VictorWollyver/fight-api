import cors from "@fastify/cors";
import { fastify } from "fastify";
import { Server } from "socket.io";

import { RoomManager } from "./class/RoomManager";
import { MemoryRoomStore } from "./class/RoomStore";
import { registerErrorHandlers } from "./lib/errors";
import { deleteSavedRoom } from "./lib/saved-rooms";
import { rooms } from "./routes";
import { type GameServer, registerRoomSocket } from "./socket/rooms.socket";

export function buildApp() {
	const app = fastify();
	const roomManager = new RoomManager(new MemoryRoomStore(), deleteSavedRoom);

	registerErrorHandlers(app);

	app.register(cors, {
		origin: "*",
	});

	const io: GameServer = new Server(app.server, {
		cors: {
			origin: "*",
		},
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
