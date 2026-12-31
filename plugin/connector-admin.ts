// His connectors in Pi: which MCP servers reach him, and adding one to his project or taking it out.

import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import {
	type Ctx,
	idOf,
	type JsonValue,
	type PiRoamPrincipal,
	ThingsList,
	until,
	type Watchable,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { word } from "./json.ts";
import { CONNECTORS, followed, writePrivate } from "./paths.ts";
import { placeOf, projectOf } from "./project.ts";
import { Refused } from "./refused.ts";
import { watcherName } from "./watchers.ts";

/** The MCP servers whose tools reach his sessions. Those of an `mcp.json` a worker reads are not here. */
export async function connectors(root: Ctx<PiRoamPrincipal>): Promise<JsonValue[]> {
	const workspace = await placeOf(root);
	const own = await projectOf(root);
	const held = await root.get(ThingsList, { workspace, kind: McpServerKind.name, from: "" });
	const { rows } = await until(held.list, () => true, root);
	return Promise.all(
		rows
			.filter((row) => !row.hidden)
			.map(async (row) => {
				const where = own !== undefined && (row.from ?? workspace) === own ? "archeon" : "global";
				const failed = { name: row.name, status: "failed", tools: 0, where };
				const thing = idOf(McpServerKind, row);
				if (thing === undefined || !row.available) return failed;
				try {
					const server = withTicks(await root.get(McpServerKind.contract, { workspace, thing }), "read");
					if (server === undefined) return failed;
					// A server nobody uses connects only while somebody looks, so the first look waits for it.
					const status = await settled(
						server.status,
						(now) => now.kind !== "connecting" || now.problem !== null,
						root,
					);
					const tools = await settled(server.tools, (now) => now.length > 0 || status.kind !== "connected", root);
					return { name: row.name, status: status.kind, tools: tools.length, where };
				} catch (error) {
					console.error("archeon: reading a connector failed", error);
					return failed;
				}
			}),
	);
}

/** The value once `enough`, or as it is after some seconds. */
async function settled<T>(value: Watchable<T>, enough: (now: T) => boolean, root: Ctx<PiRoamPrincipal>): Promise<T> {
	const inTime = withAbortSignal(AbortSignal.timeout(8_000), root);
	return until(value, enough, inTime).catch(() => until(value, () => true, root));
}

/**
 * Adds, updates or removes a stdio MCP server in his project: a program given by its full path, or one he wrote, whose
 * text is kept in the connectors folder when it is the very text the person said yes to (`sha256`).
 */
export async function connector(
	body: Readonly<Record<string, JsonValue>>,
	workspace: WorkspaceId,
	root: Ctx<PiRoamPrincipal>,
): Promise<JsonValue> {
	const name = word(body.name, 60).trim();
	const part = watcherName(name);
	if (!/^[\p{L}\d][\p{L}\d ._-]*$/u.test(name)) throw new Refused("unusable", "name: letters, digits and spaces");
	const things = await root.get(Things, {});
	const held = await root.get(ThingsList, { workspace, kind: McpServerKind.name, from: "here" });
	const { rows } = await until(held.list, () => true, root);
	const row = rows.find((one) => one.name.trim().toLowerCase() === name.toLowerCase());
	const thing = row === undefined ? undefined : idOf(McpServerKind, row);
	// Names that end up as the same letters (or as none) must not share a folder: one would replace the other's program.
	const sum = createHash("sha256").update(name.toLowerCase()).digest("hex").slice(0, 8);
	const folder = join(CONNECTORS, part === name.toLowerCase() ? part : `${part}-${sum}`);
	if (body.remove === true) {
		if (thing === undefined) throw new Refused("not-found", `no connector "${name}" in his project`);
		await things.remove({ thing }, root);
		rmSync(folder, { recursive: true, force: true });
		return { ok: true };
	}
	let command = typeof body.command === "string" ? body.command : "";
	let args = Array.isArray(body.args) ? body.args.filter((arg) => typeof arg === "string") : [];
	if (typeof body.code === "string") {
		const kind = body.language === "js" ? "js" : body.language === "py" ? "py" : undefined;
		if (kind === undefined) throw new Refused("bad-request", "language: py or js");
		if (createHash("sha256").update(body.code).digest("hex") !== body.sha256)
			throw new Refused("changed", "the program changed since it was shown: add it again");
		const file = join(folder, kind === "js" ? "server.mjs" : "server.py");
		if (!followed(file).startsWith(`${followed(CONNECTORS)}/`))
			throw new Refused("unusable", "the connectors folder leads elsewhere");
		rmSync(folder, { recursive: true, force: true });
		writePrivate(file, body.code);
		command = kind === "js" ? process.execPath : "python3";
		args = [file];
	} else if (!isAbsolute(command)) throw new Refused("unusable", "command: a full path");
	const transport = { kind: "stdio" as const, command, args };
	let made = thing;
	if (made === undefined)
		({ thing: made } = await makeThing(
			things,
			McpServerKind,
			{ workspace, name, input: { transport }, by: { kind: "person", person: await things.owner({}, root) } },
			root,
		));
	const server = withTicks(await root.get(McpServerKind.contract, { workspace, thing: made }), "configure");
	if (server === undefined) throw new Refused("unavailable", "may not configure the connector");
	if (thing !== undefined) {
		await server.setTransport({ transport }, root);
		// The same program in the same place, with new text in it.
		await server.reconnect(root);
	}
	const status = await settled(server.status, (now) => now.kind !== "connecting" || now.problem !== null, root);
	const tools = await settled(server.tools, (now) => now.length > 0 || status.kind !== "connected", root);
	return { ok: true, status: status.kind, tools: tools.map((tool) => tool.name) };
}
