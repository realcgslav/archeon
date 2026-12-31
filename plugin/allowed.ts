// The tools the person allowed for good: a value of the guard, so it is seen and taken back in Pi's Settings. A tool is
// known by its MCP server's id in Pi and its name there: another server given the same name inherits nothing.
import { createHash } from "node:crypto";
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
	type Ctx,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	type Static,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { type AllowedTool, GuardKind } from "./contract.ts";
import { CONFIG, readJson } from "./paths.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Allowed = Static<typeof AllowedTool>;
/** The guard of the project, by its place. */
export type GuardAt = { readonly workspace: WorkspaceId; readonly thing: IdOf<typeof GuardKind> };

/** A server's name as Pi puts it into its tools' names (`plugins/mcp/code-mode-tools.ts`). */
const partOf = (name: string): string =>
	name
		.replace(/[^A-Za-z0-9]+/g, "_")
		.replace(/^_|_$/g, "")
		.slice(0, 30)
		.replace(/_$/, "") || "server";

/** The servers that reach `workspace`, each with what its tools' names start with there, as Pi names them. */
async function serversAt(workspace: WorkspaceId, root: Root) {
	const held = await root.get(ThingsList, { workspace, kind: McpServerKind.name, from: "" });
	const { rows } = await until(held.list, () => true, root);
	const servers: { id: string; name: string; plain: string }[] = [];
	for (const row of rows) {
		const thing = idOf(McpServerKind, row);
		if (thing === undefined || row.hidden || !row.available) continue;
		const server = withTicks(await root.get(McpServerKind.contract, { workspace, thing }), "read");
		const alias = server === undefined ? "" : await until(server.alias, () => true, root);
		servers.push({ id: thing, name: row.name, plain: partOf(alias || row.name) });
	}
	// Of several with one name the nearest, listed last, keeps it; each other gets a short hash of its id.
	const nearest = new Map(servers.map(({ plain, id }) => [plain, id]));
	const taken = new Set(nearest.keys());
	return servers.map(({ id, name, plain }) => {
		if (nearest.get(plain) === id) return { id, name, part: plain };
		const hash = createHash("sha256").update(id).digest("hex");
		let length = 6;
		while (taken.has(`${plain}_${hash.slice(0, length)}`)) length += 2;
		const part = `${plain}_${hash.slice(0, length)}`;
		taken.add(part);
		return { id, name, part };
	});
}

/** The tool behind the name an agent calls it by; `server` is `""` for one that is no server's in Pi. */
export async function toolNamed(tool: string, workspace: WorkspaceId, root: Root): Promise<Allowed> {
	if (tool.startsWith("mcp__"))
		for (const { id, name, part } of await serversAt(workspace, root))
			if (tool.startsWith(`mcp__${part}__`)) return { server: id, tool: tool.slice(part.length + 7), name };
	return { server: "", tool, name: "" };
}

export const sameTool = (one: Allowed, other: Allowed): boolean =>
	one.server === other.server && one.tool === other.tool;

async function edited(at: GuardAt, root: Root) {
	const guard = withTicks(await root.get(GuardKind.contract, at), "edit");
	if (guard === undefined) throw new Error("archeon: may not edit the guard");
	return guard;
}

export const allowedAt = async (at: GuardAt, root: Root): Promise<readonly Allowed[]> =>
	until((await edited(at, root)).allowed, () => true, root);

export const allowForGood = async (at: GuardAt, tool: Allowed, root: Root): Promise<void> => {
	await (await edited(at, root)).allow(tool, root);
};

/** Takes over the list 0.1 kept in a file, once; the file stays beside it under another name. */
export async function takeOver(at: GuardAt, root: Root): Promise<void> {
	const file = join(CONFIG, "allowed.json");
	if (!existsSync(file)) return;
	const found = readJson(file);
	for (const tool of Array.isArray(found) ? found : [])
		if (typeof tool === "string" && tool.length <= 200) {
			const named = await toolNamed(tool, at.workspace, root);
			// A server that is gone takes its yes with it.
			if (!tool.startsWith("mcp__") || named.server !== "") await allowForGood(at, named, root);
		}
	renameSync(file, `${file}.old`);
}
