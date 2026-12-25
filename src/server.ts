import { buildApp } from "./app";
import { deleteAllSavedRooms } from "./lib/saved-rooms";

const PORT = Number(process.env.PORT ?? 3001);

async function start() {
	await deleteAllSavedRooms();
	await buildApp().listen({ port: PORT, host: "0.0.0.0" });

	console.log(`Server running on port ${PORT}`);
}

start();
