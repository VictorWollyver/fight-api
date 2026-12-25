import type { RoomState } from "../class/Room";
import type { ErrorCode } from "../lib/errors";

export type JoinResponse = { ok: true; playerId: string; playerToken: string; state: RoomState } | { ok: false; code: ErrorCode; message: string };

export interface ClientToServerEvents {
	"room:join": (payload: unknown, respond: (response: JoinResponse) => void) => void;
	"room:leave": () => void;
}

export interface ServerToClientEvents {
	"room:state": (state: RoomState) => void;
}

export interface SocketData {
	session?: { roomId: string; playerId: string };
}
