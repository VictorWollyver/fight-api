import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app";

describe("GET /health", () => {
	const app = buildApp();

	afterEach(() => app.close());

	it("responde ok sem abrir porta", async () => {
		const response = await app.inject({ method: "GET", url: "/health" });

		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ ok: true });
		expect(app.server.listening).toBe(false);
	});
});
