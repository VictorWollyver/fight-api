import type { GameMode } from "@prisma/client";
import { AppError } from "../lib/errors";

export interface RoomDetails {
	id: string;
	name: string;
	gameMode: GameMode;
	maxPlayers: number;
}

export interface RoomAccess {
	hostToken: string;
	passwordHash: string | null;
}

export interface RoomPlayer {
	id: string;
	nickname: string;
	token: string;
}

export interface RoomState extends RoomDetails {
	hostId: string | null;
	players: Pick<RoomPlayer, "id" | "nickname">[];
}

function normalizeNickname(nickname: string) {
	return nickname.trim().toLocaleLowerCase("pt-BR");
}

export class Room {
	private players: RoomPlayer[] = [];
	private hostId: string | null = null;

	constructor(
		private readonly details: RoomDetails,
		readonly access: RoomAccess,
	) {}

	get id() {
		return this.details.id;
	}

	get isFull() {
		return this.players.length >= this.details.maxPlayers;
	}

	get isEmpty() {
		return this.players.length === 0;
	}

	join(player: RoomPlayer, { asHost = false } = {}) {
		if (this.isFull) {
			throw new AppError("ROOM_FULL", "Sala cheia!");
		}

		const nickname = normalizeNickname(player.nickname);

		if (this.players.some((other) => normalizeNickname(other.nickname) === nickname)) {
			throw new AppError("NICKNAME_TAKEN", "Já existe alguém com esse nickname na sala!");
		}

		this.players.push({ ...player, nickname: player.nickname.trim() });

		if (asHost || !this.hostId) {
			this.hostId = player.id;
		}
	}

	leave(playerId: string) {
		this.players = this.players.filter((player) => player.id !== playerId);

		if (this.hostId === playerId) {
			this.hostId = this.players[0]?.id ?? null;
		}
	}

	getState(): RoomState {
		return {
			...this.details,
			hostId: this.hostId,
			players: this.players.map(({ id, nickname }) => ({ id, nickname })),
		};
	}
}
