import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notify } from "./MatchRunner";
import { RoomManager } from "./RoomManager";
import { MemoryRoomStore } from "./RoomStore";

const notify = vi.fn();
let manager: RoomManager;
let ana: string;
let bia: string;

const phase = async () => (await manager.getState("r1")).phase;
const eventsNamed = (name: string) => notify.mock.calls.filter(([, event]) => event === name).map(([, , payload]) => payload);

async function click(playerId: string, times: number) {
	for (let index = 0; index < times; index++) {
		await manager.click("r1", playerId);
	}
}

async function bothReady() {
	await manager.setReady("r1", ana, true);
	await manager.setReady("r1", bia, true);
}

async function startPlaying() {
	await bothReady();
	await vi.advanceTimersByTimeAsync(3_000);
}

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
	notify.mockClear();
	manager = new RoomManager(new MemoryRoomStore(), { notify: notify as Notify });
	await manager.create({ id: "r1", name: "Sala", gameMode: "CLASSIC", maxPlayers: 2 }, null);
	ana = (await manager.join("r1", { nickname: "Ana" })).playerId;
	bia = (await manager.join("r1", { nickname: "Bia" })).playerId;
});

afterEach(() => {
	vi.useRealTimers();
});

describe("pronto", () => {
	it("só começa quando todos estão prontos", async () => {
		await manager.setReady("r1", ana, true);
		expect(await phase()).toBe("LOBBY");

		await manager.setReady("r1", bia, true);
		expect(await phase()).toBe("COUNTDOWN");
		expect(eventsNamed("match:countdown")).toEqual([{ remainingMs: 3_000 }]);
	});

	it("não começa com um jogador só", async () => {
		await manager.leave("r1", bia);
		await manager.setReady("r1", ana, true);
		await vi.advanceTimersByTimeAsync(20_000);

		expect(await phase()).toBe("LOBBY");
	});

	it("dá para desistir do pronto, e sair cancela o de quem ficou", async () => {
		await manager.setReady("r1", ana, true);
		await manager.setReady("r1", ana, false);
		await manager.setReady("r1", bia, true);
		expect(await phase()).toBe("LOBBY");

		await manager.leave("r1", ana);
		expect((await manager.getState("r1")).players).toMatchObject([{ id: bia, ready: false }]);
	});
});

describe("ciclo da partida", () => {
	it("passa por todas as fases no tempo certo", async () => {
		await bothReady();
		await vi.advanceTimersByTimeAsync(2_999);
		expect(await phase()).toBe("COUNTDOWN");

		await vi.advanceTimersByTimeAsync(1);
		expect(await phase()).toBe("PLAYING");
		expect(eventsNamed("match:start")).toEqual([{ durationMs: 10_000 }]);

		await vi.advanceTimersByTimeAsync(9_999);
		expect(await phase()).toBe("PLAYING");

		await vi.advanceTimersByTimeAsync(1);
		expect(await phase()).toBe("FINISHED");

		await vi.advanceTimersByTimeAsync(1_000);
		expect(await manager.getState("r1")).toMatchObject({ phase: "LOBBY", players: [{ ready: false }, { ready: false }] });
	});

	it("permite revanche com o placar zerado", async () => {
		await startPlaying();
		await click(ana, 5);
		await vi.advanceTimersByTimeAsync(11_000);
		await startPlaying();
		await click(bia, 1);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(eventsNamed("match:end")[1]).toMatchObject({
			winnerId: bia,
			results: [
				{ playerId: ana, clicks: 0 },
				{ playerId: bia, clicks: 1 },
			],
		});
	});

	it("não deixa entrar no meio da partida em sala com vaga", async () => {
		await manager.create({ id: "r2", name: "Trio", gameMode: "CLASSIC", maxPlayers: 3 }, null);
		const first = await manager.join("r2", { nickname: "Ana" });
		const second = await manager.join("r2", { nickname: "Bia" });
		await manager.setReady("r2", first.playerId, true);
		await manager.setReady("r2", second.playerId, true);

		await expect(manager.join("r2", { nickname: "Caio" })).rejects.toMatchObject({ code: "MATCH_IN_PROGRESS" });
	});
});

describe("saída durante a partida", () => {
	it("na contagem, volta para o lobby e a partida não começa", async () => {
		await bothReady();
		await manager.leave("r1", bia);
		expect(await manager.getState("r1")).toMatchObject({ phase: "LOBBY", players: [{ id: ana, ready: false }] });

		await vi.advanceTimersByTimeAsync(20_000);
		expect(await phase()).toBe("LOBBY");
		expect(eventsNamed("match:start")).toHaveLength(0);
	});

	it("jogando, quem ficou vence mesmo com menos cliques", async () => {
		await startPlaying();
		await click(bia, 8);
		await click(ana, 2);
		await vi.advanceTimersByTimeAsync(4_000);
		await manager.leave("r1", bia);

		expect(eventsNamed("match:end")).toEqual([
			{
				winnerId: ana,
				reason: "PLAYER_LEFT",
				results: [
					{ playerId: ana, nickname: "Ana", clicks: 2, cps: 0.5 },
					{ playerId: bia, nickname: "Bia", clicks: 8, cps: 2 },
				],
			},
		]);

		await vi.advanceTimersByTimeAsync(20_000);
		expect(eventsNamed("match:end")).toHaveLength(1);
		expect(await phase()).toBe("LOBBY");
	});

	it("no resultado, a sala volta para o lobby", async () => {
		await startPlaying();
		await vi.advanceTimersByTimeAsync(10_000);
		await manager.leave("r1", bia);
		await vi.advanceTimersByTimeAsync(1_000);

		expect(await phase()).toBe("LOBBY");
	});

	it("todos saem: a sala fica livre para uma nova partida", async () => {
		await startPlaying();
		await manager.leave("r1", ana);
		await manager.leave("r1", bia);

		expect(await manager.getState("r1")).toMatchObject({ phase: "LOBBY", players: [] });
	});
});

describe("cliques", () => {
	it("só contam durante a partida e de quem está na sala", async () => {
		await click(ana, 3);
		await bothReady();
		await click(ana, 3);
		await vi.advanceTimersByTimeAsync(3_000);
		await click(ana, 4);
		await click("estranho", 10);
		await vi.advanceTimersByTimeAsync(10_000);
		await click(ana, 3);

		expect(eventsNamed("match:end")).toEqual([
			{
				winnerId: ana,
				reason: "TIME_UP",
				results: [
					{ playerId: ana, nickname: "Ana", clicks: 4, cps: 0.4 },
					{ playerId: bia, nickname: "Bia", clicks: 0, cps: 0 },
				],
			},
		]);
		expect((await manager.getState("r1")).players[0].score).toBe(4);
	});

	it("empate não tem vencedor", async () => {
		await startPlaying();
		await click(ana, 3);
		await click(bia, 3);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(eventsNamed("match:end")[0]).toMatchObject({ winnerId: null });
	});

	it("envia o placar no máximo 10 vezes por segundo", async () => {
		await startPlaying();
		await click(ana, 50);
		await vi.advanceTimersByTimeAsync(1_000);
		const scores = eventsNamed("match:score");

		expect(scores).toHaveLength(10);
		expect(scores.at(-1)).toEqual({ scores: { [ana]: 50, [bia]: 0 }, remainingMs: 9_000 });
	});
});
