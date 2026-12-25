import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "../lib/errors";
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

async function findRoom(params: unknown) {
	const { id } = RoomParamsSchema.parse(params);
	const room = await prisma.rooms.findUnique({ where: { id } });

	if (!room) {
		throw new AppError("ROOM_NOT_FOUND", "Sala não encontrada!");
	}

	return room;
}

export async function rooms(app: FastifyInstance) {
	app.get("/", async () => {
		const data = await prisma.rooms.findMany({
			where: {
				currentPlayersCount: {
					lt: 2,
				},
			},
		});

		return { message: "Sucesso ao buscar salas!", data };
	});

	app.post("/create", async (req) => {
		const { name, password, privacyRoom } = CreateRoomSchema.parse(req.body);

		const data = await prisma.rooms.create({
			data: {
				name,
				password: privacyRoom === "PRIVATE" ? password : "",
				privacyRoom,
			},
		});

		return { message: "Sala criada com sucesso!", data };
	});

	app.get("/getRoomById/:id", async (req) => {
		const data = await findRoom(req.params);

		return { message: "Sala encontrada!", data };
	});

	app.post("/joinRoomById/:id", async (req) => {
		const room = await findRoom(req.params);

		if (room.currentPlayersCount === room.maxPlayersCount) {
			throw new AppError("ROOM_FULL", "Sala cheia!");
		}

		if (room.privacyRoom === "PRIVATE") {
			throw new AppError("WRONG_PASSWORD", "Sala privada!");
		}

		await prisma.rooms.update({
			where: { id: room.id },
			data: {
				currentPlayersCount: room.currentPlayersCount + 1,
			},
		});

		return { message: "Juntou a sala com sucesso!", data: room };
	});

	app.post("/leaveRoomById/:id", async (req) => {
		const room = await findRoom(req.params);

		await prisma.rooms.update({
			where: { id: room.id },
			data: {
				currentPlayersCount: room.currentPlayersCount - 1,
			},
		});

		return { message: "Saiu da sala com sucesso!" };
	});
}
