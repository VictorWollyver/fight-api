import type { GameMode } from "@prisma/client";
import { AppError } from "../lib/errors";
import { type MatchPhase, type MatchResult, type PlayerResult, findWinnerId } from "./match";

const MIN_PLAYERS = 2;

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

export interface NewPlayer {
	id: string;
	nickname: string;
	token: string;
}

interface RoomPlayer extends NewPlayer {
	ready: boolean;
	score: number;
}

export type PublicPlayer = Omit<RoomPlayer, "token">;

export interface RoomState extends RoomDetails {
	phase: MatchPhase;
	hostId: string | null;
	players: PublicPlayer[];
}

function normalizeNickname(nickname: string) {
	return nickname.trim().toLocaleLowerCase("pt-BR");
}

export class Room {
	private players: RoomPlayer[] = [];
	private hostId: string | null = null;
	private currentPhase: MatchPhase = "LOBBY";
	private playingSince = 0;
	private dropouts: RoomPlayer[] = [];

	constructor(
		private readonly details: RoomDetails,
		readonly access: RoomAccess,
	) {}

	get id() {
		return this.details.id;
	}

	get phase() {
		return this.currentPhase;
	}

	get isFull() {
		return this.players.length >= this.details.maxPlayers;
	}

	get isEmpty() {
		return this.players.length === 0;
	}

	get hasOpponents() {
		return this.players.length >= MIN_PLAYERS;
	}

	get canStart() {
		return this.currentPhase === "LOBBY" && this.hasOpponents && this.players.every((player) => player.ready);
	}

	join(player: NewPlayer, { asHost = false } = {}) {
		if (this.isFull) {
			throw new AppError("ROOM_FULL", "Sala cheia!");
		}

		if (this.currentPhase === "COUNTDOWN" || this.currentPhase === "PLAYING") {
			throw new AppError("MATCH_IN_PROGRESS", "A partida já começou!");
		}

		const nickname = normalizeNickname(player.nickname);

		if (this.players.some((other) => normalizeNickname(other.nickname) === nickname)) {
			throw new AppError("NICKNAME_TAKEN", "Já existe alguém com esse nickname na sala!");
		}

		this.players.push({ ...player, nickname: player.nickname.trim(), ready: false, score: 0 });

		if (asHost || !this.hostId) {
			this.hostId = player.id;
		}
	}

	leave(playerId: string) {
		const leaving = this.players.find((player) => player.id === playerId);

		if (!leaving) {
			return;
		}

		this.players = this.players.filter((player) => player !== leaving);

		if (this.hostId === playerId) {
			this.hostId = this.players[0]?.id ?? null;
		}

		if (this.currentPhase === "PLAYING") {
			this.dropouts.push(leaving);
		} else if (this.currentPhase === "LOBBY") {
			this.clearReady();
		}
	}

	setReady(playerId: string, ready: boolean) {
		const player = this.players.find((other) => other.id === playerId);

		if (player && this.currentPhase === "LOBBY") {
			player.ready = ready;
		}
	}

	startCountdown() {
		this.currentPhase = "COUNTDOWN";
	}

	startPlaying(now: number) {
		this.currentPhase = "PLAYING";
		this.playingSince = now;
		this.dropouts = [];

		for (const player of this.players) {
			player.score = 0;
		}
	}

	click(playerId: string) {
		const player = this.players.find((other) => other.id === playerId);

		if (player && this.currentPhase === "PLAYING") {
			player.score++;
		}
	}

	finish(now: number, durationMs: number, reason: MatchResult["reason"]): MatchResult {
		const seconds = Math.min(Math.max(now - this.playingSince, 1), durationMs) / 1000;
		const toResult = ({ id, nickname, score }: RoomPlayer): PlayerResult => ({
			playerId: id,
			nickname,
			clicks: score,
			cps: Math.round((score / seconds) * 10) / 10,
		});
		const remaining = this.players.map(toResult);

		this.currentPhase = "FINISHED";

		return { results: [...remaining, ...this.dropouts.map(toResult)], winnerId: findWinnerId(remaining), reason };
	}

	returnToLobby() {
		this.currentPhase = "LOBBY";
		this.dropouts = [];
		this.clearReady();
	}

	getScores() {
		return Object.fromEntries(this.players.map((player) => [player.id, player.score]));
	}

	getState(): RoomState {
		return {
			...this.details,
			phase: this.currentPhase,
			hostId: this.hostId,
			players: this.players.map(({ token, ...player }) => player),
		};
	}

	private clearReady() {
		for (const player of this.players) {
			player.ready = false;
		}
	}
}
