import { randomUUID } from "node:crypto";
import { AppError } from "../lib/errors";
import { Room, type RoomDetails } from "./Room";
import type { RoomStore } from "./RoomStore";

export class RoomManager {
	constructor(private readonly store: RoomStore) {}

	async create(details: RoomDetails) {
		const room = new Room(details);
		await this.store.save(room);

		return room.getState();
	}

	async getState(roomId: string) {
		const room = await this.findRoom(roomId);

		return room.getState();
	}

	async join(roomId: string, nickname: string) {
		const room = await this.findRoom(roomId);
		const playerId = randomUUID();

		room.join({ id: playerId, nickname });
		await this.store.save(room);

		return { playerId, state: room.getState() };
	}

	async leave(roomId: string, playerId: string) {
		const room = await this.findRoom(roomId);

		room.leave(playerId);
		await this.store.save(room);

		return room.getState();
	}

	async remove(roomId: string) {
		await this.store.delete(roomId);
	}

	private async findRoom(roomId: string) {
		const room = await this.store.get(roomId);

		if (!room) {
			throw new AppError("ROOM_NOT_FOUND", "Sala não encontrada!");
		}

		return room;
	}
}
