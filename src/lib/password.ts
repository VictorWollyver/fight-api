import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify<string, Buffer, number, Buffer>(scrypt);

const SALT_BYTES = 16;
const HASH_BYTES = 64;

export async function hashPassword(password: string) {
	const salt = randomBytes(SALT_BYTES);
	const hash = await scryptAsync(password, salt, HASH_BYTES);

	return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
	const [salt, hash] = storedHash.split(":").map((part) => Buffer.from(part, "hex"));

	if (!salt?.length || hash?.length !== HASH_BYTES) {
		return false;
	}

	return timingSafeEqual(await scryptAsync(password, salt, HASH_BYTES), hash);
}
