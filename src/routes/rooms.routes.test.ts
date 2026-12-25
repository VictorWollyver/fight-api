import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app";
import { hashPassword, verifyPassword } from "../lib/password";

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), deleteMany: vi.fn() }));

vi.mock("../lib/prisma", () => ({ prisma: { rooms: db } }));

const room = { id: "r1", name: "Sala", password: "segredo", privacyRoom: "PRIVATE", gameMode: "CLASSIC", maxPlayersCount: 2 };
const summary = { id: "r1", name: "Sala", hasPassword: true, gameMode: "CLASSIC", playersCount: 0, maxPlayers: 2 };

let app: FastifyInstance;

beforeEach(() => {
	vi.resetAllMocks();
	app = buildApp();
});

afterEach(() => app.close());

async function openRoom(record: typeof room) {
	db.create.mockResolvedValue(record);
	await app.inject({ method: "POST", url: "/rooms", payload: { name: record.name, privacyRoom: "PUBLIC" } });
}

describe("GET /rooms", () => {
	it("lista em resumo só as salas que estão na memória", async () => {
		const publicRoom = { ...room, id: "r2", password: "", privacyRoom: "PUBLIC" };
		await openRoom(room);
		await openRoom(publicRoom);
		db.findMany.mockResolvedValue([room, publicRoom, { ...room, id: "de-antes-de-reiniciar" }]);

		const response = await app.inject({ method: "GET", url: "/rooms" });

		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ data: [summary, { ...summary, id: "r2", hasPassword: false }] });
	});
});

describe("GET /rooms/:id", () => {
	it("devolve o resumo da sala", async () => {
		await openRoom(room);
		db.findUnique.mockResolvedValue(room);

		const response = await app.inject({ method: "GET", url: "/rooms/r1" });

		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ data: summary });
		expect(db.findUnique).toHaveBeenCalledWith({ where: { id: "r1" } });
	});

	it("responde 404 para sala que não está na memória", async () => {
		db.findUnique.mockResolvedValue(room);

		const response = await app.inject({ method: "GET", url: "/rooms/r1" });

		expect(response.statusCode).toBe(404);
	});

	it("responde 404 para sala inexistente", async () => {
		db.findUnique.mockResolvedValue(null);

		const response = await app.inject({ method: "GET", url: "/rooms/nao-existe" });

		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({ code: "ROOM_NOT_FOUND", message: "Sala não encontrada!" });
	});
});

describe("POST /rooms", () => {
	const create = (payload?: object) => app.inject({ method: "POST", url: "/rooms", payload });

	it.each([
		["body ausente", undefined, "Informe os dados da sala"],
		["sem nome", { privacyRoom: "PUBLIC" }, "O nome da sala é obrigatório"],
		["nome vazio", { name: "", privacyRoom: "PUBLIC" }, "O nome precisa ter pelo menos 1 caractere"],
		["nome longo", { name: "a".repeat(21), privacyRoom: "PUBLIC" }, "O nome pode ter no máximo 20 caracteres"],
		["privada sem senha", { name: "Sala", privacyRoom: "PRIVATE" }, "É necessário informar a senha!"],
	])("recusa %s", async (_caso, payload, message) => {
		const response = await create(payload);

		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({ code: "INVALID_INPUT", message });
		expect(db.create).not.toHaveBeenCalled();
	});

	it("recusa JSON quebrado", async () => {
		const response = await app.inject({ method: "POST", url: "/rooms", headers: { "content-type": "application/json" }, payload: "{" });

		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({ code: "INVALID_INPUT", message: "Requisição inválida!" });
	});

	it("aceita nome com 20 caracteres", async () => {
		db.create.mockResolvedValue(room);

		const response = await create({ name: "a".repeat(20), password: null, privacyRoom: "PUBLIC" });

		expect(response.statusCode).toBe(201);
		expect(response.json()).toEqual({ data: summary, hostToken: expect.any(String) });
	});
});

describe("sala vazia", () => {
	it("some da memória e do banco depois de 60 s", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

		try {
			await openRoom(room);
			db.findUnique.mockResolvedValue(room);
			await vi.advanceTimersByTimeAsync(60_000);

			const response = await app.inject({ method: "GET", url: "/rooms/r1" });

			expect(response.statusCode).toBe(404);
			expect(db.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: "r1" } });
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("senha da sala", () => {
	it("guarda só o hash ao criar sala privada", async () => {
		db.create.mockResolvedValue(room);

		await app.inject({ method: "POST", url: "/rooms", payload: { name: "Sala", password: "segredo", privacyRoom: "PRIVATE" } });

		const { password } = db.create.mock.calls[0][0].data;

		expect(password).not.toContain("segredo");
		expect(await verifyPassword("segredo", password)).toBe(true);
	});

	it("não guarda senha em sala pública", async () => {
		db.create.mockResolvedValue(room);

		await app.inject({ method: "POST", url: "/rooms", payload: { name: "Sala", password: "segredo", privacyRoom: "PUBLIC" } });

		expect(db.create.mock.calls[0][0].data.password).toBeNull();
	});

	it("não aparece em nenhuma resposta", async () => {
		const password = await hashPassword("segredo");
		const privateRoom = { ...room, password };
		await openRoom(privateRoom);
		db.findMany.mockResolvedValue([privateRoom]);
		db.findUnique.mockResolvedValue(privateRoom);
		db.create.mockResolvedValue(privateRoom);

		const responses = await Promise.all([app.inject({ method: "GET", url: "/rooms" }), app.inject({ method: "GET", url: "/rooms/r1" }), app.inject({ method: "POST", url: "/rooms", payload: { name: "Sala", password: "segredo", privacyRoom: "PRIVATE" } })]);

		for (const { body } of responses) {
			expect(body).toContain('"hasPassword":true');
			expect(body).not.toContain('"password"');
			expect(body).not.toContain("segredo");
			expect(body).not.toContain(password);
		}
	});
});

describe("erros gerais", () => {
	it("não mostra o detalhe de um erro inesperado", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		db.findMany.mockRejectedValue(new Error("detalhe interno do banco"));

		const response = await app.inject({ method: "GET", url: "/rooms" });

		expect(response.statusCode).toBe(500);
		expect(response.json()).toEqual({ code: "INTERNAL_ERROR", message: "Erro inesperado! Tente novamente." });
		expect(log).toHaveBeenCalledOnce();
	});

	it("responde rota inexistente no mesmo formato", async () => {
		const response = await app.inject({ method: "GET", url: "/nada" });

		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({ code: "NOT_FOUND", message: "Rota não encontrada!" });
	});
});
