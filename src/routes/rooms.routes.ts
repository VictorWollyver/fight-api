import type { rooms as RoomRecord } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RoomManager } from "../class/RoomManager";
import { AppError } from "../lib/errors";
import { hashPassword } from "../lib/password";
import { prisma } from "../lib/prisma";

const CreateRoomSchema = z
	.object(
		{
			name: z.string({ message: "O nome da sala é obrigatório" }).min(1, { message: "O nome precisa ter pelo menos 1 caractere" }).max(20, { message: "O nome pode ter no máximo 20 caracteres" }),
			password: z.string({ message: "A senha precisa ser um texto" }).optional().nullable(),
			privacyRoom: z.enum(["PUBLIC", "PRIVATE"], {
				message: "A propriedade 'privacyRoom' precisa ser 'PUBLIC' ou 'PRIVATE'",
			}),
		},
		{ message: "Informe os dados da sala" },
	)
	.refine((room) => room.privacyRoom === "PUBLIC" || room.password, { message: "É necessário informar a senha!" });

const RoomParamsSchema = z.object({ id: z.string() });

function toRoomSummary(room: RoomRecord, playersCount: number) {
	return {
		id: room.id,
		name: room.name,
		hasPassword: Boolean(room.password),
		gameMode: room.gameMode,
		playersCount,
		maxPlayers: room.maxPlayersCount,
	};
}

export async function rooms(app: FastifyInstance, { roomManager }: { roomManager: RoomManager }) {
	app.get("/", async () => {
		const savedRooms = await prisma.rooms.findMany();
		const summaries = await Promise.all(
			savedRooms.map(async (room) => {
				const playersCount = await roomManager.countPlayers(room.id);

				return playersCount === undefined ? null : toRoomSummary(room, playersCount);
			}),
		);

		return { data: summaries.filter((room) => room !== null && room.playersCount < room.maxPlayers) };
	});

	app.post("/", async (req, res) => {
		const { name, password, privacyRoom } = CreateRoomSchema.parse(req.body);

		const passwordHash = privacyRoom === "PRIVATE" && password ? await hashPassword(password) : null;

		const room = await prisma.rooms.create({
			data: {
				name,
				password: passwordHash,
				privacyRoom,
			},
		});

		const { hostToken } = await roomManager.create({ id: room.id, name: room.name, gameMode: room.gameMode, maxPlayers: room.maxPlayersCount }, passwordHash);

		return res.status(201).send({ data: toRoomSummary(room, 0), hostToken });
	});

	app.get("/:id", async (req) => {
		const { id } = RoomParamsSchema.parse(req.params);
		const [room, playersCount] = await Promise.all([prisma.rooms.findUnique({ where: { id } }), roomManager.countPlayers(id)]);

		if (!room || playersCount === undefined) {
			throw new AppError("ROOM_NOT_FOUND", "Sala não encontrada!");
		}

		return { data: toRoomSummary(room, playersCount) };
	});
}
