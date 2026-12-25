import type { ServerToClientEvents } from "../socket/events";
import type { Room } from "./Room";
import type { RoomStore } from "./RoomStore";
import type { MatchResult, MatchTimings } from "./match";

export type Notify = <Event extends keyof ServerToClientEvents>(roomId: string, event: Event, ...args: Parameters<ServerToClientEvents[Event]>) => void;

export class MatchRunner {
	private readonly phaseTimers = new Map<string, NodeJS.Timeout>();
	private readonly scoreTimers = new Map<string, NodeJS.Timeout>();

	constructor(
		private readonly store: RoomStore,
		private readonly notify: Notify,
		private readonly timings: MatchTimings,
	) {}

	async start(room: Room) {
		room.startCountdown();
		await this.store.save(room);
		this.schedulePhase(room.id, this.timings.countdownMs, (current) => this.play(current));
		this.notify(room.id, "match:countdown", { remainingMs: this.timings.countdownMs });
		this.notify(room.id, "room:state", room.getState());
	}

	async handleLeave(room: Room) {
		if (room.isEmpty || (room.phase === "COUNTDOWN" && !room.hasOpponents)) {
			this.stop(room.id);
			room.returnToLobby();
			await this.store.save(room);
		} else if (room.phase === "PLAYING" && !room.hasOpponents) {
			await this.finish(room, "PLAYER_LEFT");
			return;
		}

		this.notify(room.id, "room:state", room.getState());
	}

	stop(roomId: string) {
		clearTimeout(this.phaseTimers.get(roomId));
		clearInterval(this.scoreTimers.get(roomId));
		this.phaseTimers.delete(roomId);
		this.scoreTimers.delete(roomId);
	}

	private async play(room: Room) {
		const { durationMs, scoreIntervalMs } = this.timings;
		const endsAt = Date.now() + durationMs;

		room.startPlaying(Date.now());
		await this.store.save(room);
		this.schedulePhase(room.id, durationMs, (current) => this.finish(current, "TIME_UP"));

		const scoreTimer = setInterval(async () => {
			const current = await this.store.get(room.id);

			if (current?.phase === "PLAYING") {
				this.notify(room.id, "match:score", { scores: current.getScores(), remainingMs: Math.max(0, endsAt - Date.now()) });
			}
		}, scoreIntervalMs);
		scoreTimer.unref();
		this.scoreTimers.set(room.id, scoreTimer);

		this.notify(room.id, "match:start", { durationMs });
		this.notify(room.id, "room:state", room.getState());
	}

	private async finish(room: Room, reason: MatchResult["reason"]) {
		this.stop(room.id);
		const result = room.finish(Date.now(), this.timings.durationMs, reason);
		await this.store.save(room);
		this.schedulePhase(room.id, this.timings.finishedMs, (current) => this.returnToLobby(current));
		this.notify(room.id, "match:end", result);
		this.notify(room.id, "room:state", room.getState());
	}

	private async returnToLobby(room: Room) {
		this.stop(room.id);
		room.returnToLobby();
		await this.store.save(room);
		this.notify(room.id, "room:state", room.getState());
	}

	private schedulePhase(roomId: string, delayMs: number, next: (room: Room) => Promise<void>) {
		const timer = setTimeout(async () => {
			const room = await this.store.get(roomId);

			if (room) {
				await next(room);
			}
		}, delayMs);
		timer.unref();
		this.phaseTimers.set(roomId, timer);
	}
}
