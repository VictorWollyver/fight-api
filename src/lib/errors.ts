import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";

const STATUS_BY_CODE = {
	INVALID_INPUT: 400,
	WRONG_PASSWORD: 401,
	ROOM_NOT_FOUND: 404,
	NOT_FOUND: 404,
	ROOM_FULL: 409,
	NICKNAME_TAKEN: 409,
	ALREADY_IN_ROOM: 409,
	MATCH_IN_PROGRESS: 409,
	INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof STATUS_BY_CODE;

export class AppError extends Error {
	constructor(
		readonly code: ErrorCode,
		message: string,
	) {
		super(message);
		this.name = "AppError";
	}
}

function toAppError(error: unknown) {
	if (error instanceof AppError) {
		return error;
	}

	if (error instanceof ZodError) {
		return new AppError("INVALID_INPUT", error.issues[0].message);
	}

	if (error instanceof Error && "statusCode" in error && Number(error.statusCode) >= 400 && Number(error.statusCode) < 500) {
		return new AppError("INVALID_INPUT", "Requisição inválida!");
	}

	return new AppError("INTERNAL_ERROR", "Erro inesperado! Tente novamente.");
}

export function toErrorBody(error: unknown) {
	const { code, message } = toAppError(error);

	if (code === "INTERNAL_ERROR") {
		console.error(error);
	}

	return { code, message };
}

export function registerErrorHandlers(app: FastifyInstance) {
	app.setErrorHandler((error, _req, res) => {
		const body = toErrorBody(error);

		return res.status(STATUS_BY_CODE[body.code]).send(body);
	});

	app.setNotFoundHandler((_req, res) => {
		return res.status(404).send({ code: "NOT_FOUND", message: "Rota não encontrada!" });
	});
}
