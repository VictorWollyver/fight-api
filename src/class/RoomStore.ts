import type { Room } from "./Room";

export interface RoomStore {
	get(roomId: string): Promise<Room | undefined>;
	save(room: Room): Promise<void>;
	delete(roomId: string): Promise<void>;
}

export class MemoryRoomStore implements RoomStore {
	private readonly rooms = new Map<string, Room>();

	async get(roomId: string) {
		return this.rooms.get(roomId);
	}

	async save(room: Room) {
		this.rooms.set(room.id, room);
	}

	async delete(roomId: string) {
		this.rooms.delete(roomId);
	}
}
