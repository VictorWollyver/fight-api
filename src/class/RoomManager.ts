import { randomUUID } from "node:crypto";
import { AppError } from "../lib/errors";
import { verifyPassword } from "../lib/password";
import { Room, type RoomDetails } from "./Room";
import type { RoomStore } from "./RoomStore";

export interface JoinRequest {
	nickname: string;
	password?: string;
	hostToken?: string;
}

export class RoomManager {
	constructor(private readonly store: RoomStore) {}

	async create(details: RoomDetails, passwordHash: string | null) {
		const hostToken = randomUUID();
		const room = new Room(details, { hostToken, passwordHash });
		await this.store.save(room);

		return { hostToken };
	}

	async getState(roomId: string) {
		const room = await this.findRoom(roomId);

		return room.getState();
	}

	async countPlayers(roomId: string) {
		const room = await this.store.get(roomId);

		return room?.getState().players.length;
	}

	async join(roomId: string, { nickname, password = "", hostToken }: JoinRequest) {
		const room = await this.findRoom(roomId);
		const { passwordHash } = room.access;
		const asHost = hostToken === room.access.hostToken;

		if (passwordHash && !asHost && !(await verifyPassword(password, passwordHash))) {
			throw new AppError("WRONG_PASSWORD", "Senha incorreta!");
		}

		const playerId = randomUUID();
		const playerToken = randomUUID();

		room.join({ id: playerId, nickname, token: playerToken }, { asHost });
		await this.store.save(room);

		return { playerId, playerToken, state: room.getState() };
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
