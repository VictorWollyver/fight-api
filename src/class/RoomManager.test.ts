import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "../lib/password";
import { RoomManager } from "./RoomManager";
import { MemoryRoomStore } from "./RoomStore";

const details = { id: "r1", name: "Sala", gameMode: "CLASSIC", maxPlayers: 2 } as const;

let manager: RoomManager;

beforeEach(async () => {
	manager = new RoomManager(new MemoryRoomStore());
	await manager.create(details, null);
});

describe("RoomManager", () => {
	it("cria a sala vazia", async () => {
		expect(await manager.getState("r1")).toEqual({ ...details, hostId: null, players: [] });
	});

	it("dá um id diferente para cada jogador", async () => {
		const ana = await manager.join("r1", { nickname: "Ana" });
		const bia = await manager.join("r1", { nickname: "Bia" });

		expect(ana.playerId).not.toBe(bia.playerId);
		expect(bia.state).toMatchObject({
			hostId: ana.playerId,
			players: [
				{ id: ana.playerId, nickname: "Ana" },
				{ id: bia.playerId, nickname: "Bia" },
			],
		});
	});

	it("o token do jogador só sai para ele", async () => {
		const { playerToken, state } = await manager.join("r1", { nickname: "Ana" });

		expect(playerToken).toEqual(expect.any(String));
		expect(JSON.stringify(state)).not.toContain(playerToken);
	});

	it("não passa do limite com entradas ao mesmo tempo", async () => {
		const results = await Promise.allSettled(["Ana", "Bia", "Caio"].map((nickname) => manager.join("r1", { nickname })));

		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
		expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "ROOM_FULL" } });
		expect((await manager.getState("r1")).players).toHaveLength(2);
	});

	it("sair passa o dono e libera a vaga", async () => {
		const ana = await manager.join("r1", { nickname: "Ana" });
		const bia = await manager.join("r1", { nickname: "Bia" });

		expect(await manager.leave("r1", ana.playerId)).toMatchObject({ hostId: bia.playerId });

		await manager.join("r1", { nickname: "Caio" });

		expect((await manager.getState("r1")).players).toHaveLength(2);
	});

	it("uma sala não interfere na outra", async () => {
		await manager.create({ ...details, id: "r2" }, null);
		await manager.join("r1", { nickname: "Ana" });
		await manager.join("r2", { nickname: "Ana" });

		expect((await manager.getState("r1")).players).toHaveLength(1);
		expect((await manager.getState("r2")).players).toHaveLength(1);
	});

	it("recusa sala inexistente ou removida", async () => {
		await manager.remove("r1");
		const notFound = { code: "ROOM_NOT_FOUND" };

		await expect(manager.getState("r1")).rejects.toMatchObject(notFound);
		await expect(manager.join("r1", { nickname: "Ana" })).rejects.toMatchObject(notFound);
		await expect(manager.leave("nao-existe", "p1")).rejects.toMatchObject(notFound);
	});
});

describe("sala com senha", () => {
	let hostToken: string;

	beforeEach(async () => {
		({ hostToken } = await manager.create({ ...details, id: "privada" }, await hashPassword("segredo")));
	});

	it.each([undefined, "", "errada"])("recusa a senha: %s", async (password) => {
		await expect(manager.join("privada", { nickname: "Ana", password })).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
		expect((await manager.getState("privada")).players).toHaveLength(0);
	});

	it("aceita a senha certa", async () => {
		const { state } = await manager.join("privada", { nickname: "Ana", password: "segredo" });

		expect(state.players).toHaveLength(1);
	});

	it("o criador entra sem senha e vira dono mesmo chegando depois", async () => {
		await manager.join("privada", { nickname: "Bia", password: "segredo" });
		const ana = await manager.join("privada", { nickname: "Ana", hostToken });

		expect(ana.state.hostId).toBe(ana.playerId);
	});

	it("hostToken errado não dispensa a senha", async () => {
		await expect(manager.join("privada", { nickname: "Ana", hostToken: "outro" })).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
	});
});
