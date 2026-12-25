import { beforeEach, describe, expect, it } from "vitest";
import { Room } from "./Room";

const ana = { id: "p1", nickname: "Ana" };
const bia = { id: "p2", nickname: "Bia" };
const caio = { id: "p3", nickname: "Caio" };

let room: Room;

beforeEach(() => {
	room = new Room({ id: "r1", name: "Sala", gameMode: "CLASSIC", maxPlayers: 3 });
});

describe("entrar", () => {
	it("começa vazia e sem dono", () => {
		expect(room.isEmpty).toBe(true);
		expect(room.getState()).toEqual({ id: "r1", name: "Sala", gameMode: "CLASSIC", maxPlayers: 3, hostId: null, players: [] });
	});

	it("o primeiro a entrar vira dono e continua sendo", () => {
		room.join(ana);
		room.join(bia);

		expect(room.getState()).toMatchObject({ hostId: "p1", players: [ana, bia] });
	});

	it("recusa quando está cheia e não altera a sala", () => {
		room.join(ana);
		room.join(bia);
		room.join(caio);

		expect(room.isFull).toBe(true);
		expect(() => room.join({ id: "p4", nickname: "Davi" })).toThrow(expect.objectContaining({ code: "ROOM_FULL" }));
		expect(room.getState().players).toEqual([ana, bia, caio]);
	});

	it.each(["Ana", "ANA", "  ana "])("recusa nickname repetido: '%s'", (nickname) => {
		room.join(ana);

		expect(() => room.join({ id: "p2", nickname })).toThrow(expect.objectContaining({ code: "NICKNAME_TAKEN" }));
		expect(room.getState().players).toEqual([ana]);
	});

	it("tira os espaços das pontas do nickname", () => {
		room.join({ id: "p1", nickname: "  Ana  " });

		expect(room.getState().players).toEqual([ana]);
	});
});

describe("sair", () => {
	it("libera a vaga e o nickname", () => {
		room.join(ana);
		room.join(bia);
		room.join(caio);
		room.leave("p2");
		room.join({ id: "p4", nickname: "Bia" });

		expect(room.getState().players.map((player) => player.id)).toEqual(["p1", "p3", "p4"]);
	});

	it("passa o dono para o jogador mais antigo", () => {
		room.join(ana);
		room.join(bia);
		room.join(caio);
		room.leave("p1");

		expect(room.getState().hostId).toBe("p2");
	});

	it("mantém o dono quando outro jogador sai", () => {
		room.join(ana);
		room.join(bia);
		room.leave("p2");

		expect(room.getState().hostId).toBe("p1");
	});

	it("sair duas vezes não tira mais ninguém", () => {
		room.join(ana);
		room.join(bia);
		room.leave("p1");
		room.leave("p1");

		expect(room.getState()).toMatchObject({ hostId: "p2", players: [bia] });
	});

	it("fica sem dono quando esvazia, e o próximo a entrar assume", () => {
		room.join(ana);
		room.leave("p1");

		expect(room.isEmpty).toBe(true);
		expect(room.getState().hostId).toBeNull();

		room.join(bia);

		expect(room.getState().hostId).toBe("p2");
	});
});

it("alterar o estado devolvido não altera a sala", () => {
	room.join(ana);
	const state = room.getState();
	state.players[0].nickname = "Outro";
	state.players.pop();

	expect(room.getState().players).toEqual([ana]);
});
