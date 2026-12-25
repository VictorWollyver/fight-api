import type { RoomState } from "../class/Room";
import type { MatchResult } from "../class/match";
import type { ErrorCode } from "../lib/errors";

export type JoinResponse = { ok: true; playerId: string; playerToken: string; state: RoomState } | { ok: false; code: ErrorCode; message: string };

export interface ClientToServerEvents {
	"room:join": (payload: unknown, respond: (response: JoinResponse) => void) => void;
	"room:leave": () => void;
	"player:ready": (payload: unknown) => void;
	"match:click": () => void;
}

export interface ServerToClientEvents {
	"room:state": (state: RoomState) => void;
	"match:countdown": (payload: { remainingMs: number }) => void;
	"match:start": (payload: { durationMs: number }) => void;
	"match:score": (payload: { scores: Record<string, number>; remainingMs: number }) => void;
	"match:end": (result: MatchResult) => void;
}

export interface SocketData {
	session?: { roomId: string; playerId: string };
}
