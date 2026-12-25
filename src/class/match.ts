export type MatchPhase = "LOBBY" | "COUNTDOWN" | "PLAYING" | "FINISHED";

export interface MatchTimings {
	countdownMs: number;
	durationMs: number;
	finishedMs: number;
	scoreIntervalMs: number;
}

export const DEFAULT_TIMINGS: MatchTimings = {
	countdownMs: 3_000,
	durationMs: 10_000,
	finishedMs: 1_000,
	scoreIntervalMs: 100,
};

export interface PlayerResult {
	playerId: string;
	nickname: string;
	clicks: number;
	cps: number;
}

export interface MatchResult {
	results: PlayerResult[];
	winnerId: string | null;
	reason: "TIME_UP" | "PLAYER_LEFT";
}

export function findWinnerId(results: PlayerResult[]) {
	const best = Math.max(...results.map((result) => result.clicks));
	const leaders = results.filter((result) => result.clicks === best);

	return leaders.length === 1 ? leaders[0].playerId : null;
}
