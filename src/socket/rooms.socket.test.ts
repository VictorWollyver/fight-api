import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { type Socket, io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app";
import type { ClientToServerEvents, ServerToClientEvents } from "./events";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

vi.mock("../lib/prisma", () => {
	const saved: { id: string }[] = [];

	return {
		prisma: {
			rooms: {
				create: async ({ data }: { data: object }) => {
					const room = { id: crypto.randomUUID(), gameMode: "CLASSIC", maxPlayersCount: 2, ...data };
					saved.push(room);

					return room;
				},
				findMany: async () => saved,
				findUnique: async ({ where }: { where: { id: string } }) => saved.find((room) => room.id === where.id) ?? null,
			},
		},
	};
});

let app: FastifyInstance;
let clients: Client[];

beforeEach(async () => {
	clients = [];
	app = buildApp();
	await app.listen({ port: 0, host: "127.0.0.1" });
});

afterEach(async () => {
	for (const client of clients) {
		client.disconnect();
	}

	await app.close();
});

async function connect() {
	const { port } = app.server.address() as AddressInfo;
	const client: Client = io(`http://127.0.0.1:${port}`, { transports: ["websocket"], forceNew: true, reconnection: false });
	clients.push(client);
	await new Promise<void>((resolve, reject) => {
		client.once("connect", resolve);
		client.once("connect_error", reject);
	});

	return client;
}

async function createRoom(password?: string): Promise<{ roomId: string; hostToken: string }> {
	const response = await app.inject({ method: "POST", url: "/rooms", payload: { name: "Sala", password, privacyRoom: password ? "PRIVATE" : "PUBLIC" } });
	const { data, hostToken } = response.json();

	return { roomId: data.id, hostToken };
}

const join = (client: Client, payload: unknown) => client.timeout(3000).emitWithAck("room:join", payload);
async function playersCount(roomId: string) {
	const response = await app.inject({ method: "GET", url: `/rooms/${roomId}` });

	return response.json().data.playersCount;
}

async function listedRooms(): Promise<string[]> {
	const response = await app.inject({ method: "GET", url: "/rooms" });

	return response.json().data.map((room: { id: string }) => room.id);
}

const nextState = (client: Client) => new Promise((resolve) => client.once("room:state", resolve));

describe("room:join", () => {
	it("os dois jogadores se veem, e quem está fora não recebe nada", async () => {
		const { roomId } = await createRoom();
		const [ana, bia, outsider] = await Promise.all([connect(), connect(), connect()]);
		const received = vi.fn();
		outsider.onAny(received);

		const anaJoined = await join(ana, { roomId, nickname: "Ana" });
		const update = nextState(ana);
		const biaJoined = await join(bia, { roomId, nickname: "Bia" });

		if (!anaJoined.ok || !biaJoined.ok) {
			throw new Error("Os dois deveriam ter entrado");
		}

		expect(biaJoined.state).toMatchObject({
			id: roomId,
			hostId: anaJoined.playerId,
			players: [
				{ id: anaJoined.playerId, nickname: "Ana" },
				{ id: biaJoined.playerId, nickname: "Bia" },
			],
		});
		expect(await update).toEqual(biaJoined.state);

		await join(outsider, { roomId, nickname: "Caio" });
		expect(received).not.toHaveBeenCalled();
	});

	it("confere a senha e deixa tentar de novo", async () => {
		const { roomId } = await createRoom("segredo");
		const bia = await connect();

		expect(await join(bia, { roomId, nickname: "Bia", password: "errada" })).toEqual({ ok: false, code: "WRONG_PASSWORD", message: "Senha incorreta!" });
		expect(await join(bia, { roomId, nickname: "Bia", password: "segredo" })).toMatchObject({ ok: true });
	});

	it("o criador entra como dono sem a senha", async () => {
		const { roomId, hostToken } = await createRoom("segredo");
		const [ana, bia] = await Promise.all([connect(), connect()]);
		await join(bia, { roomId, nickname: "Bia", password: "segredo" });
		const joined = await join(ana, { roomId, nickname: "Ana", hostToken });

		expect(joined).toMatchObject({ ok: true, state: { hostId: joined.ok && joined.playerId } });
		expect(JSON.stringify(joined)).not.toContain(hostToken);
	});

	it("recusa sala cheia, sala inexistente e nickname repetido", async () => {
		const { roomId } = await createRoom();
		const [ana, bia, caio] = await Promise.all([connect(), connect(), connect()]);
		await join(ana, { roomId, nickname: "Ana" });

		expect(await join(bia, { roomId, nickname: "ana" })).toMatchObject({ ok: false, code: "NICKNAME_TAKEN" });
		expect(await join(bia, { roomId, nickname: "Bia" })).toMatchObject({ ok: true });
		expect(await join(caio, { roomId, nickname: "Caio" })).toMatchObject({ ok: false, code: "ROOM_FULL" });
		expect(await join(caio, { roomId: "nao-existe", nickname: "Caio" })).toMatchObject({ ok: false, code: "ROOM_NOT_FOUND" });
	});

	it("a mesma conexão não ocupa duas vagas", async () => {
		const { roomId } = await createRoom();
		const ana = await connect();
		const responses = await Promise.all([join(ana, { roomId, nickname: "Ana" }), join(ana, { roomId, nickname: "Outra" })]);

		expect(responses[0]).toMatchObject({ ok: true, state: { players: [{ nickname: "Ana" }] } });
		expect(responses[1]).toMatchObject({ ok: false, code: "ALREADY_IN_ROOM" });
	});

	it.each([
		["sem dados", undefined, "Informe a sala e o nickname"],
		["nickname só com espaços", { roomId: "r1", nickname: "   " }, "O nickname é obrigatório"],
		["nickname longo", { roomId: "r1", nickname: "a".repeat(17) }, "O nickname pode ter no máximo 16 caracteres"],
	])("recusa %s", async (_caso, payload, message) => {
		const client = await connect();

		expect(await join(client, payload)).toEqual({ ok: false, code: "INVALID_INPUT", message });
	});

	it("ignora pedido sem função de resposta e segue funcionando", async () => {
		const { roomId } = await createRoom();
		const ana = await connect();
		(ana as Socket).emit("room:join", { roomId, nickname: "Ana" });

		expect(await join(ana, { roomId, nickname: "Ana" })).toMatchObject({ ok: true });
	});
});

describe("sair da sala", () => {
	async function fullRoom() {
		const { roomId } = await createRoom();
		const [ana, bia] = await Promise.all([connect(), connect()]);
		await join(ana, { roomId, nickname: "Ana" });
		const biaJoined = await join(bia, { roomId, nickname: "Bia" });

		return { roomId, ana, bia, biaId: biaJoined.ok && biaJoined.playerId };
	}

	it("sala cheia sai da lista e volta quando abre vaga", async () => {
		const { roomId, ana, bia } = await fullRoom();

		expect(await playersCount(roomId)).toBe(2);
		expect(await listedRooms()).not.toContain(roomId);

		const update = nextState(bia);
		ana.emit("room:leave");
		await update;

		expect(await playersCount(roomId)).toBe(1);
		expect(await listedRooms()).toContain(roomId);
	});

	it("fechar a aba libera a vaga e passa o dono", async () => {
		const { roomId, ana, bia, biaId } = await fullRoom();
		const update = nextState(bia);
		ana.disconnect();

		expect(await update).toMatchObject({ hostId: biaId, players: [{ id: biaId, nickname: "Bia" }] });
		expect(await playersCount(roomId)).toBe(1);
	});

	it("sair duas vezes e fechar a aba libera uma vaga só", async () => {
		const { roomId, ana, bia } = await fullRoom();
		const states = vi.fn();
		bia.on("room:state", states);
		ana.emit("room:leave");
		ana.emit("room:leave");
		ana.disconnect();

		await vi.waitFor(async () => expect(await playersCount(roomId)).toBe(1));
		await join(bia, {});

		expect(await playersCount(roomId)).toBe(1);
		expect(states).toHaveBeenCalledOnce();
	});

	it("quem saiu para de receber a sala e pode entrar de novo", async () => {
		const { roomId, ana, bia } = await fullRoom();
		const update = nextState(bia);
		ana.emit("room:leave");
		await update;
		const received = vi.fn();
		ana.on("room:state", received);
		bia.emit("room:leave");
		await vi.waitFor(async () => expect(await playersCount(roomId)).toBe(0));
		expect(await join(ana, {})).toMatchObject({ ok: false });
		expect(received).not.toHaveBeenCalled();

		expect(await join(ana, { roomId, nickname: "Ana" })).toMatchObject({ ok: true });
	});

	it("fechar a aba no meio da entrada não prende a vaga", async () => {
		const { roomId } = await createRoom("segredo");
		const [ana, bia] = await Promise.all([connect(), connect()]);
		await join(bia, { roomId, nickname: "Bia", password: "segredo" });
		const states: number[] = [];
		bia.on("room:state", (state) => states.push(state.players.length));
		ana.emit("room:join", { roomId, nickname: "Ana", password: "segredo" }, () => {});
		await new Promise((resolve) => setTimeout(resolve, 5));
		ana.disconnect();

		await vi.waitFor(() => expect(states).toEqual([2, 1]));
		expect(await playersCount(roomId)).toBe(1);
	});
});

describe("partida pelo socket", () => {
	it("dois clientes jogam até o fim e recebem o mesmo resultado", async () => {
		await app.close();
		app = buildApp({ timings: { countdownMs: 50, durationMs: 300, finishedMs: 50, scoreIntervalMs: 50 } });
		await app.listen({ port: 0, host: "127.0.0.1" });
		const { roomId } = await createRoom();
		const [ana, bia, outsider] = await Promise.all([connect(), connect(), connect()]);
		const received = vi.fn();
		outsider.onAny(received);
		const anaJoined = await join(ana, { roomId, nickname: "Ana" });
		await join(bia, { roomId, nickname: "Bia" });

		const started = Promise.all([ana, bia].map((client) => new Promise((resolve) => client.once("match:start", resolve))));
		const ended = Promise.all([ana, bia].map((client) => new Promise((resolve) => client.once("match:end", resolve))));

		ana.emit("match:click");
		(ana as Socket).emit("player:ready", { ready: "sim" });
		ana.emit("player:ready", { ready: true });
		bia.emit("player:ready", { ready: true });
		await started;

		for (let index = 0; index < 20; index++) {
			ana.emit("match:click");
			outsider.emit("match:click");
		}

		bia.emit("match:click");
		const [anaResult, biaResult] = await ended;

		expect(anaResult).toEqual(biaResult);
		expect(anaResult).toMatchObject({ winnerId: anaJoined.ok && anaJoined.playerId, reason: "TIME_UP", results: [{ clicks: 20 }, { clicks: 1 }] });
		expect(received).not.toHaveBeenCalled();
	});
});
