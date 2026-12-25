import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("senha da sala", () => {
	it("aceita a senha certa e recusa a errada", async () => {
		const hash = await hashPassword("segredo");

		expect(await verifyPassword("segredo", hash)).toBe(true);
		expect(await verifyPassword("Segredo", hash)).toBe(false);
		expect(await verifyPassword("", hash)).toBe(false);
	});

	it("não guarda a senha e gera um hash diferente a cada vez", async () => {
		const first = await hashPassword("segredo");
		const second = await hashPassword("segredo");

		expect(first).not.toContain("segredo");
		expect(first).not.toBe(second);
	});

	it.each(["", "segredo", "abc:def"])("recusa um valor guardado que não é hash: '%s'", async (stored) => {
		expect(await verifyPassword("segredo", stored)).toBe(false);
	});
});
