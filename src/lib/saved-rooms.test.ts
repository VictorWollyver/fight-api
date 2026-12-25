import { beforeEach, expect, it, vi } from "vitest";
import { deleteAllSavedRooms, deleteSavedRoom } from "./saved-rooms";

const deleteMany = vi.hoisted(() => vi.fn());

vi.mock("./prisma", () => ({ prisma: { rooms: { deleteMany } } }));

beforeEach(() => {
	vi.resetAllMocks();
});

it("apaga só a sala pedida", async () => {
	await deleteSavedRoom("r1");

	expect(deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: "r1" } });
});

it("apaga todas as salas ao iniciar", async () => {
	await deleteAllSavedRooms();

	expect(deleteMany).toHaveBeenCalledExactlyOnceWith();
});

it("banco fora do ar não derruba a API", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	deleteMany.mockRejectedValue(new Error("sem conexão"));

	await expect(deleteSavedRoom("r1")).resolves.toBeUndefined();
	await expect(deleteAllSavedRooms()).resolves.toBeUndefined();
	expect(log).toHaveBeenCalledTimes(2);
});
