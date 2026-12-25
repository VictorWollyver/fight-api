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

export const EMPTY_ROOM_TTL_MS = 60_000;

export class RoomManager {
	private readonly removalTimers = new Map<string, NodeJS.Timeout>();

	constructor(
		private readonly store: RoomStore,
		private readonly onRoomRemoved: (roomId: string) => Promise<void> = async () => {},
	) {}

	async create(details: RoomDetails, passwordHash: string | null) {
		const hostToken = randomUUID();
		const room = new Room(details, { hostToken, passwordHash });
		await this.store.save(room);
		this.scheduleRemoval(room.id);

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
		const { access } = await this.findRoom(roomId);
		const { passwordHash } = access;
		const asHost = hostToken === access.hostToken;

		if (passwordHash && !asHost && !(await verifyPassword(password, passwordHash))) {
			throw new AppError("WRONG_PASSWORD", "Senha incorreta!");
		}

		const room = await this.findRoom(roomId);
		const playerId = randomUUID();
		const playerToken = randomUUID();

		room.join({ id: playerId, nickname, token: playerToken }, { asHost });
		this.cancelRemoval(roomId);
		await this.store.save(room);

		return { playerId, playerToken, state: room.getState() };
	}

	async leave(roomId: string, playerId: string) {
		const room = await this.findRoom(roomId);

		room.leave(playerId);
		await this.store.save(room);

		if (room.isEmpty) {
			this.scheduleRemoval(roomId);
		}

		return room.getState();
	}

	async remove(roomId: string) {
		this.cancelRemoval(roomId);
		await this.store.delete(roomId);
		await this.onRoomRemoved(roomId);
	}

	private scheduleRemoval(roomId: string) {
		this.cancelRemoval(roomId);
		const timer = setTimeout(() => this.remove(roomId), EMPTY_ROOM_TTL_MS);
		timer.unref();
		this.removalTimers.set(roomId, timer);
	}

	private cancelRemoval(roomId: string) {
		clearTimeout(this.removalTimers.get(roomId));
		this.removalTimers.delete(roomId);
	}

	private async findRoom(roomId: string) {
		const room = await this.store.get(roomId);

		if (!room) {
			throw new AppError("ROOM_NOT_FOUND", "Sala não encontrada!");
		}

		return room;
	}
}
