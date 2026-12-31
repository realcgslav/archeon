// Who may use the routes: a program of this user's on this machine, with the token only they can read.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HttpRequest } from "@earendil-works/pi-roam/v1/server";
import { CONFIG, writePrivate } from "./paths.ts";

/** The desktop's token, made once, readable by this user alone. */
export function ownToken(): string {
	const file = join(CONFIG, "token");
	try {
		const found = readFileSync(file, "utf8").trim();
		if (found.length >= 32) return found;
	} catch {
		// None yet.
	}
	const made = randomBytes(32).toString("hex");
	writePrivate(file, `${made}\n`);
	return made;
}

/**
 * Whether a request comes from a program on this machine: asked for by a local name, and by no web page. A browser names
 * the page that asks (`Origin`, `Sec-Fetch-Site`), and what isn't sent as JSON a form could have sent.
 */
export function ownRequest(request: HttpRequest): boolean {
	const { hostname } = new URL(request.origin);
	return (
		["127.0.0.1", "localhost", "[::1]"].includes(hostname) &&
		request.headers.get("origin") === null &&
		request.headers.get("sec-fetch-site") === null &&
		(request.method === "GET" || /^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? ""))
	);
}

export function isToken(header: string | null, token: string): boolean {
	const given = createHash("sha256")
		.update(header ?? "")
		.digest();
	return timingSafeEqual(given, createHash("sha256").update(`Bearer ${token}`).digest());
}
