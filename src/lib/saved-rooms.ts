import { prisma } from "./prisma";

export async function deleteSavedRoom(id: string) {
	try {
		await prisma.rooms.deleteMany({ where: { id } });
	} catch (error) {
		console.error("Não foi possível apagar a sala do banco.", error);
	}
}

export async function deleteAllSavedRooms() {
	try {
		await prisma.rooms.deleteMany();
	} catch (error) {
		console.error("Não foi possível limpar as salas antigas do banco.", error);
	}
}
