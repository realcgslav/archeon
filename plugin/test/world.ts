// A real Pi for the tests that need all of it: the plugin from a checkout in a temporary folder, a scripted model, and MCP
// servers. Everything it keeps lies in that folder, never in the person's own.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, beforeEach } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";

import { checkout, ROOT } from "./checkout.ts";

export { ROOT } from "./checkout.ts";

export type Event = Readonly<Record<string, unknown>> & { readonly type: string };

export let t: TestServer;
let owner: PagePerson;
export let folder: string;
let next = "";
export const seen: Event[] = [];

before(() => {
	// Everything the plugin keeps goes to a folder of the test's own, never to the person's.
	folder = checkout();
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
export /** What the route refuses with: its status and words. */
async function refusal(
	path: string,
	body: object,
): Promise<{ status: number; error: string; code: string; tools?: unknown }> {
	const answer = await fetch(`http://127.0.0.1:${t.port}/x/realcgslav.archeon/${path}`, {
		method: "POST",
		headers: { authorization: `Bearer ${tokenOf()}`, "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	if (answer.ok) throw new Error(`${path} wasn't refused: ${await answer.text()}`);
	return { status: answer.status, ...((await answer.json()) as { error: string; code: string }) };
}
export const tokenOf = () => readFileSync(join(folder, "CONFIG/archeon/token"), "utf8").trim();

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

/** Stops the server and starts it again on the same data. */
export async function restart(): Promise<void> {
	t = await t.restart(context);
	next = String(((await route("GET", "events")) as { next: number }).next);
}

/** Runs `fn` as the owner signed in on Pi's page. */
export const asOwner = async <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	(await t.client(owner, context)).root(fn, context);

/** What Pi's page does with `session`'s main conversation. */
export const onPage = <T>(
	session: string,
	fn: (conversation: Reference<typeof AgentConversation>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> =>
	asOwner(async (ctx) => {
		const held = await ctx.get(ThingsList, { workspace: session as WorkspaceId, kind: AgentKind.name, from: "" });
		const [row] = (await until(held.list, (list) => list.rows.length > 0, ctx)).rows;
		const agent = await ctx.get(AgentKind.contract, {
			workspace: session as WorkspaceId,
			thing: idOf(AgentKind, row!)!,
		});
		const main = (await until(agent.main, (key) => key !== null, ctx))!;
		return fn(await ctx.get(AgentConversation, { session: session as SessionId, conversation: main }), ctx);
	});

/** Everything in `session`'s main conversation, as Pi's page reads it. */
export const entriesOf = (session: string) =>
	onPage(session, async (conversation, ctx) => {
		const { items } = await withTicks(conversation, "read")!.entries({ order: "ascending", limit: 100 }, ctx);
		return JSON.stringify(items);
	});

/** Gives the Pi a model that answers `script`, and the connector Tracker. */
export async function withModel(script: Parameters<typeof testModelProvider>[1]["script"]): Promise<void> {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await testModelProvider(t, { workspace: pi, by: owner, script }, context);
	await withServer("Tracker", [join(ROOT, "test/tracker.mjs"), join(folder, "calls")]);
}

/** Adds an MCP server run by Node with `args`, and waits until it is connected. */
export async function withServer(name: string, args: string[], place?: WorkspaceId): Promise<void> {
	const pi = place ?? (await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx)));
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
		const one = connectors.findLast((each) => each.name === name);
		if (one?.status === "connected" && one.tools > 0) return;
		await new Promise((done) => setTimeout(done, 100));
	}
	throw new Error("the connector never connected");
}
export const calls = () =>
	existsSync(join(folder, "calls")) ? readFileSync(join(folder, "calls"), "utf8").trim() : "";
export const script = (code: string) => callAnswer("codemode", { code });
