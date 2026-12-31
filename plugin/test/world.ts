// A real Pi for the tests that need all of it: the plugin from a checkout in a temporary folder, a scripted model, and MCP
// servers. Everything it keeps lies in that folder, never in the person's own.
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	callAnswer,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

export type Event = Readonly<Record<string, unknown>> & { readonly type: string };

export let t: TestServer;
let owner: PagePerson;
export let folder: string;
let next = "";
export const seen: Event[] = [];

before(() => {
	// Everything the plugin keeps goes to a folder of the test's own, never to the person's.
	folder = mkdtempSync(join(tmpdir(), "archeon-server-"));
	process.env.HOME = folder;
	for (const name of ["CONFIG", "DATA", "STATE", "CACHE"]) process.env[`XDG_${name}_HOME`] = join(folder, name);
	for (const name of ["agent", "bin", "tools", "plugin"])
		mkdirSync(join(folder, "checkout", name), { recursive: true });
	mkdirSync(join(folder, "CONFIG/archeon"), { recursive: true });
	// A copy without `node_modules`: the Pi Roam these tests run lies there, and a plugin may not copy from its own.
	for (const file of readdirSync(ROOT))
		if (/\.(ts|json)$/.test(file)) copyFileSync(join(ROOT, file), join(folder, "checkout/plugin", file));
	writeFileSync(join(folder, "checkout/agent/AGENTS.md"), "# Archeon\n");
	writeFileSync(join(folder, "checkout/bin/archeon"), '#!/bin/sh\necho "real $*"\n', { mode: 0o755 });
	writeFileSync(join(folder, "checkout/tools/sandbox"), '#!/bin/sh\necho "sandbox $1: $2"\n', { mode: 0o755 });
	writeFileSync(join(folder, "CONFIG/archeon/config.json"), JSON.stringify({ home: join(folder, "checkout") }));
});
after(() => rmSync(folder, { recursive: true, force: true }));

beforeEach(async () => {
	rmSync(join(folder, "STATE"), { recursive: true, force: true });
	rmSync(join(folder, "CONFIG/archeon/allowed.json"), { force: true });
	rmSync(join(folder, "calls"), { force: true });
	rmSync(join(folder, "DATA"), { recursive: true, force: true });
	seen.length = 0;
	t = await testServer({ plugins: [join(folder, "checkout/plugin"), TEST_MODEL_PROVIDER], idleMs: 60_000 }, context);
	owner = await machineOwner(t, context);
	next = String(((await route("GET", "events")) as { next: number }).next);
});
afterEach(() => t.close(context));

export async function route(method: string, path: string, body?: unknown, token = tokenOf()): Promise<unknown> {
	const answer = await fetch(`http://127.0.0.1:${t.port}/x/realcgslav.archeon/${path}`, {
		method,
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	if (!answer.ok) throw new Error(`${path}: ${answer.status} ${await answer.text()}`);
	return answer.json();
}
const tokenOf = () => readFileSync(join(folder, "CONFIG/archeon/token"), "utf8").trim();

/** The next event of `type`, those before it kept in `seen`. */
export async function event(type: string, more = ""): Promise<Event> {
	for (let left = 30; left > 0; left--) {
		const { next: now, events } = (await route("GET", `events?after=${next}${more}`)) as {
			next: number;
			events: Event[];
		};
		next = String(now);
		seen.push(...events);
		const found = seen.findIndex((one) => one.type === type);
		if (found >= 0) return seen.splice(0, found + 1).at(-1)!;
	}
	throw new Error(`no ${type}: ${JSON.stringify(seen)} ${JSON.stringify(t.errors)}`);
}

export const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> => t.host.root(fn, context);

/** Gives the Pi a model that answers `script`, and the connector Tracker. */
export async function withModel(script: Parameters<typeof testModelProvider>[1]["script"]): Promise<void> {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await testModelProvider(t, { workspace: pi, by: owner, script }, context);
	await withServer("Tracker", [join(ROOT, "test/tracker.mjs"), join(folder, "calls")]);
}

/** Adds an MCP server run by Node with `args`, and waits until it is connected. */
export async function withServer(name: string, args: string[]): Promise<void> {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await asServer(async (ctx) =>
		makeThing(
			await ctx.get(Things, {}),
			McpServerKind,
			{
				workspace: pi,
				name,
				input: { transport: { kind: "stdio", command: process.execPath, args } },
				by: { kind: "person", person: owner.person },
			},
			ctx,
		),
	);
	for (let left = 100; left > 0; left--) {
		const { connectors } = (await route("GET", "connectors")) as {
			connectors: { name: string; status: string; tools: number }[];
		};
		const one = connectors.find((each) => each.name === name);
		if (one?.status === "connected" && one.tools > 0) return;
		await new Promise((done) => setTimeout(done, 100));
	}
	throw new Error("the connector never connected");
}
export const calls = () =>
	existsSync(join(folder, "calls")) ? readFileSync(join(folder, "calls"), "utf8").trim() : "";
export const script = (code: string) => callAnswer("codemode", { code });
