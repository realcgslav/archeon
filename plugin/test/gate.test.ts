// What the gate promises, on a real Pi: a question lasts as long as the call behind it, wherever it is answered, and a
// yes holds for what was shown and nothing else.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { request as ask } from "node:http";
import { join } from "node:path";
import { it } from "node:test";
import {
	idOf,
	type Reference,
	Request,
	RequestInbox,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { GuardKind } from "../contract.ts";
import { archeonPlugin } from "../plugin.ts";
import {
	asOwner,
	asServer,
	calls,
	entriesOf,
	event,
	folder,
	onPage,
	ROOT,
	restart,
	route,
	script,
	seen,
	t,
	tokenOf,
	withModel,
	withServer,
} from "./world.ts";

const create = (title: string) =>
	script(`return await tools.mcp__Tracker__create_issue({ title: ${JSON.stringify(title)} })`);
const say = async (text: string): Promise<string> =>
	((await route("POST", "say", { text })) as { session: string }).session;
const answer = (question: unknown, more: object = {}) =>
	route("POST", "answer", { request: question, allow: true, ...more });
const open = async () => ((await route("GET", "events")) as { events: { request: string }[] }).events;
const fromPage = (session: string, text: string) =>
	onPage(session, (conversation, ctx) =>
		withTicks(conversation, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx),
	);
const inbox = () =>
	asOwner(async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows);
type Edited = NonNullable<ReturnType<typeof edited>>;
const edited = (guard: Reference<typeof GuardKind.contract>) => withTicks(guard, "edit");
const guards = (project: WorkspaceId) =>
	asServer(async (ctx) => {
		const held = await ctx.get(ThingsList, { workspace: project, kind: GuardKind.name, from: "" });
		return (await until(held.list, () => true, ctx)).rows.map((row) => idOf(GuardKind, row)!);
	});
/** The question in Pi's Inbox, which comes a moment after the desktop's. */
async function asked() {
	await eventually(async () => (await inbox()).length === 1, "came to the Inbox");
	return (await inbox())[0]!;
}
async function eventually(done: () => Promise<boolean> | boolean, what: string): Promise<void> {
	for (let left = 100; left > 0; left--) {
		if (await done()) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`never ${what}`);
}

it("lets a yes for the whole task end with its run, also one started on Pi's page", async () => {
	await withModel([create("1"), create("2"), "First.", create("3"), create("4"), "Second.", create("5"), "Third."]);
	const session = await say("go");
	await answer((await event("ask")).request, { all: true });
	await event("answer");
	assert.equal(calls().split("\n").length, 2);
	await fromPage(session, "more");
	const again = await event("ask");
	assert.equal(again.command, "Title: 3");
	await answer(again.request, { all: true });
	await eventually(() => calls().split("\n").length === 4, "ran the rest of the run");
	await fromPage(session, "and more");
	assert.equal((await event("ask")).command, "Title: 5");
	assert.equal(calls().split("\n").length, 4);
});

it("asks again for the very same call", async () => {
	await withModel([create("1"), create("1"), "Done."]);
	await say("go");
	const first = await event("ask");
	await answer(first.request);
	const second = await event("ask");
	assert.equal(second.command, first.command);
	assert.notEqual(second.request, first.request);
	assert.equal(calls(), "create_issue");
	// An answer to a question that is settled does nothing.
	await assert.rejects(answer(first.request, { all: true }), /404/);
	assert.equal(calls(), "create_issue");
});

it("ends a question when its run is stopped in Pi", async () => {
	await withModel([create("1"), "Done."]);
	const session = await say("go");
	await event("ask");
	assert.equal((await open()).length, 1);
	await asked();
	await onPage(session, (conversation, ctx) => withTicks(conversation, "stop")!.abort(ctx));
	await event("settled");
	assert.deepEqual(await open(), []);
	await eventually(async () => (await inbox()).length === 0, "left the Inbox");
	assert.equal(calls(), "");
});

it("takes the answer in Pi too, and takes the desktop's question back", async () => {
	await withModel([create("1"), create("2"), "Done."]);
	const session = await say("go");
	const { request } = await event("ask");
	const row = await asked();
	await asOwner(async (ctx) =>
		(await ctx.get(Request, { request: row.request })).answer!({ answer: { allow: true } }, ctx),
	);
	assert.equal((await event("settled")).request, request);
	await event("ask");
	assert.equal(calls(), "create_issue");
	const other = await asked();
	await asOwner(async (ctx) => (await ctx.get(Request, { request: other.request })).decline!({}, ctx));
	assert.equal((await event("answer")).text, "Done.");
	assert.equal(calls(), "create_issue");
	assert.match(await entriesOf(session), /The user said no to this/);
});

it("keeps a question over a restart, and runs what was approved after it", async () => {
	await withModel([create("1"), "Done."]);
	const session = await say("go");
	const { request } = await event("ask");
	await restart();
	assert.deepEqual(
		(await open()).map((one) => one.request),
		[request],
	);
	await answer(request);
	assert.equal((await event("answer")).text, "Done.");
	assert.equal(calls(), "create_issue", (await entriesOf(session)).slice(-1300));
	assert.deepEqual(await open(), []);
});

it("puts a removed guard back before the next message", async () => {
	await withModel(["Hi.", create("1"), "Done."]);
	await say("hi");
	await event("answer");
	const { project } = (await route("POST", "setup", {})) as { project: WorkspaceId };
	const [guard] = await guards(project);
	await asServer(async (ctx) => (await ctx.get(Things, {})).remove({ thing: guard! }, ctx));
	assert.deepEqual(await guards(project), []);
	await say("go");
	assert.equal((await event("ask")).command, "Title: 1");
	assert.equal((await guards(project)).length, 1);
});

it("begins one conversation for two messages at once", async () => {
	await withModel(["One."]);
	const [first, second] = await Promise.all([say("a"), say("b")]);
	assert.equal(first, second);
});

it("takes over the old list of allowed tools once, but never for what sends", async () => {
	const file = join(folder, "CONFIG/archeon/allowed.json");
	writeFileSync(
		file,
		'["mcp__Tracker__create_issue", "mcp__Tracker__send_message", "mcp__Gone__create_x", "bash", 7]',
	);
	await withModel([create("1"), script("return await tools.mcp__Tracker__send_message({ body: 'x' })"), "Done."]);
	await say("go");
	// The first ran at once; sending asks whatever the list says.
	assert.equal((await event("ask")).kind, "send");
	assert.equal(calls(), "create_issue");
	assert.ok(!existsSync(file) && existsSync(`${file}.old`));
	const { allowed } = (await route("GET", "connectors")) as { allowed: string[] };
	assert.deepEqual(allowed, ["Tracker: create_issue", "Tracker: send_message", "bash"]);
});

it("keeps a yes for good for one server, not for its name, until it is taken back in Pi", async () => {
	await withModel([create("1"), "One.", create("2"), "Two.", create("3"), "Three."]);
	await say("go");
	await answer((await event("ask")).request, { always: true });
	await event("answer");
	const { project } = (await route("POST", "setup", {})) as { project: WorkspaceId };
	const [thing] = await guards(project);
	const guard = <T>(fn: (guard: Edited, ctx: Parameters<Parameters<typeof asOwner>[0]>[0]) => Promise<T>) =>
		asOwner(async (ctx) =>
			fn(withTicks(await ctx.get(GuardKind.contract, { workspace: project, thing: thing! }), "edit")!, ctx),
		);
	const [tool] = await guard((edit, ctx) => until(edit.allowed, () => true, ctx));
	assert.deepEqual([tool!.tool, tool!.name], ["create_issue", "Tracker"]);
	// Another server takes the name over: the yes was for the first one.
	await withServer("Tracker", [join(ROOT, "test/tracker.mjs"), join(folder, "calls")], project);
	await say("again");
	const { request } = await event("ask");
	assert.equal(calls(), "create_issue");
	await answer(request, { always: true });
	await event("answer");
	const both = await guard((edit, ctx) => until(edit.allowed, () => true, ctx));
	assert.equal(new Set(both.map(({ server }) => server)).size, 2);
	await guard(async (edit, ctx) => {
		for (const one of both) await edit.revoke(one, ctx);
	});
	await say("once more");
	assert.equal((await event("ask")).command, "Title: 3");
});

it("shows a long text whole, and refuses one nobody would read", async () => {
	const bash = (length: number) =>
		script(`return await tools.bash({ command: "# CHANGE: x\\n: " + "a".repeat(${length}) + " end" })`);
	await withModel([bash(45_000), bash(60_000), "Done."]);
	const session = await say("go");
	const { command, request } = await event("ask");
	assert.equal(command, `: ${"a".repeat(45_000)} end`);
	await answer(request);
	await event("answer");
	assert.ok(!seen.some(({ type }) => type === "ask"));
	assert.match(await entriesOf(session), /Too long to show the user whole/);
});

it("answers programs on this machine alone, and no web page", async () => {
	const status = (headers: Record<string, string>, method = "POST") =>
		new Promise<number>((done, fail) => {
			const sent = ask(
				{ host: "127.0.0.1", port: t.port, path: "/x/realcgslav.archeon/setup", method, headers },
				(got) => {
					assert.equal(got.headers["access-control-allow-origin"], undefined);
					got.resume();
					done(got.statusCode!);
				},
			);
			sent.on("error", fail);
			sent.end(method === "POST" ? "{}" : undefined);
		});
	const good = { authorization: `Bearer ${tokenOf()}`, "content-type": "application/json" };
	assert.equal(await status(good), 200);
	assert.equal(await status({ ...good, "content-type": "application/json; charset=utf-8" }), 200);
	const others: Record<string, string>[] = [
		{ authorization: "" },
		{ "content-type": "text/plain" },
		{ "content-type": "application/x-www-form-urlencoded" },
		{ origin: "https://evil.example" },
		{ origin: "null" },
		{ origin: `http://127.0.0.1:${t.port}` },
		{ "sec-fetch-site": "cross-site" },
		{ host: "evil.example" },
		{ host: "127.0.0.1.evil.example" },
	];
	for (const bad of others) assert.ok((await status({ ...good, ...bad })) >= 400, JSON.stringify(bad));
	assert.ok(
		(await status({ origin: "https://evil.example", "access-control-request-method": "POST" }, "OPTIONS")) >= 400,
	);
});

it("places a message once, though it is sent again after its answer was lost", async () => {
	await withModel(["One.", "Two."]);
	const session = (await say("first")) as SessionId;
	await event("answer");
	const message = {
		text: "again and again",
		author: { kind: "plugin", plugin: archeonPlugin.name, name: "test" },
		requestId: uuidv7(),
		whenBusy: "steer",
	} as const;
	for (const _time of [1, 2])
		await asServer(async (ctx) => (await ctx.get(SessionControl, { session })).send(message, ctx));
	await eventually(async () => (await entriesOf(session)).includes("Two."), "answered");
	assert.equal((await entriesOf(session)).split("again and again").length, 2);
});

it("names the event it would remove, or says that it can't", async () => {
	const program = `#!/bin/sh
case "$*" in
"calendar show cal/one") printf '%s\\n' '{"title":"Pottery\\ncourse","from":"2027-03-12 18:00","to":"2027-03-12 20:00","calendar":"Family","repeats":true}' ;;
"calendar show"*) echo "There is no such id." >&2; exit 1 ;;
*) echo "$*" >> ${folder}/calls ;;
esac
`;
	writeFileSync(join(folder, "checkout/bin/archeon"), program, { mode: 0o755 });
	const remove = (id: string) => callAnswer("bash", { command: `archeon calendar remove ${id}` });
	await withModel([remove("cal/one"), remove("cal/gone"), "Done."]);
	await say("go");
	const named = await event("ask");
	assert.equal(named.why, "Remove this event from the calendar?");
	assert.equal(
		named.command,
		"Pottery course\nFriday, 12 March 2027, 18:00\n– Friday, 12 March 2027, 20:00\n\nCalendar: Family\nIt repeats: all its dates go.",
	);
	await answer(named.request);
	const unknown = await event("ask");
	assert.match(String(unknown.command), /couldn't look this event up.*cal\/gone/);
	await answer(unknown.request, { allow: false });
	await event("answer");
	assert.equal(calls(), "calendar remove cal/one");
});
