import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app";

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() }));

vi.mock("../lib/prisma", () => ({ prisma: { rooms: db } }));

const room = { id: "r1", name: "Sala", password: "", privacyRoom: "PUBLIC", gameMode: "CLASSIC", maxPlayersCount: 2, currentPlayersCount: 1 };

let app: FastifyInstance;

beforeEach(() => {
	vi.resetAllMocks();
	app = buildApp();
});

afterEach(() => app.close());

describe("POST /rooms/create", () => {
	const create = (payload?: object) => app.inject({ method: "POST", url: "/rooms/create", payload });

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
		const response = await app.inject({ method: "POST", url: "/rooms/create", headers: { "content-type": "application/json" }, payload: "{" });

		expect(response.statusCode).toBe(400);
		expect(response.json()).toEqual({ code: "INVALID_INPUT", message: "Requisição inválida!" });
	});

	it("aceita nome com 20 caracteres", async () => {
		db.create.mockResolvedValue(room);

		const response = await create({ name: "a".repeat(20), password: null, privacyRoom: "PUBLIC" });

		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ message: "Sala criada com sucesso!", data: room });
	});
});

describe("sala inexistente", () => {
	it.each([
		["GET", "/rooms/getRoomById/nao-existe"],
		["POST", "/rooms/joinRoomById/nao-existe"],
		["POST", "/rooms/leaveRoomById/nao-existe"],
	] as const)("%s %s responde 404", async (method, url) => {
		db.findUnique.mockResolvedValue(null);

		const response = await app.inject({ method, url });

		expect(response.statusCode).toBe(404);
		expect(response.json()).toEqual({ code: "ROOM_NOT_FOUND", message: "Sala não encontrada!" });
		expect(db.update).not.toHaveBeenCalled();
	});
});

describe("POST /rooms/joinRoomById/:id", () => {
	const join = () => app.inject({ method: "POST", url: "/rooms/joinRoomById/r1" });

	it("entra na sala pública com vaga", async () => {
		db.findUnique.mockResolvedValue(room);

		const response = await join();

		expect(response.statusCode).toBe(200);
		expect(db.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { currentPlayersCount: 2 } });
	});

	it("recusa sala cheia com 409", async () => {
		db.findUnique.mockResolvedValue({ ...room, currentPlayersCount: 2 });

		const response = await join();

		expect(response.statusCode).toBe(409);
		expect(response.json()).toEqual({ code: "ROOM_FULL", message: "Sala cheia!" });
	});

	it("recusa sala privada com 401", async () => {
		db.findUnique.mockResolvedValue({ ...room, privacyRoom: "PRIVATE" });

		const response = await join();

		expect(response.statusCode).toBe(401);
		expect(response.json()).toEqual({ code: "WRONG_PASSWORD", message: "Sala privada!" });
		expect(db.update).not.toHaveBeenCalled();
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
