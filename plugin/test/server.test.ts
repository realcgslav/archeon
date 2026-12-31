// The whole way on a real server with real session workers and a scripted model: the routes, the project made on first
// use, the gate on direct calls, on a script's calls and on a subagent's, and an MCP server as a connector.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { asServer, calls, entriesOf, event, folder, restart, route, script, seen, withModel } from "./world.ts";

it("lets in nobody without the token", async () => {
	await assert.rejects(route("GET", "models", undefined, "x".repeat(64)), /403/);
	assert.equal(statSync(join(folder, "CONFIG/archeon/token")).mode & 0o777, 0o600);
});

it("makes the project once, and says when there is no model", async () => {
	const [one, two] = (await Promise.all([route("POST", "setup", {}), route("POST", "setup", {})])) as {
		project: string;
		made: boolean;
	}[];
	assert.equal(one!.project, two!.project);
	assert.deepEqual(await route("POST", "setup", {}), { project: one!.project, made: false });
	assert.deepEqual(await route("GET", "models"), { models: [] });
	assert.equal(((await route("POST", "say", { text: "hi" })) as { problem: string }).problem, "model");
	assert.match(String((await event("answer")).text), /no brain/);
});

it("talks, keeps one conversation and lists models and connectors", async () => {
	await withModel(["Hello. <copy>x y</copy>", "Clean slate.<start-over/>", "Third."]);
	const { models } = (await route("GET", "models")) as { models: { id: string }[] };
	assert.match(models[0]!.id, /^[^/]+\/faux-1$/);
	const { connectors, url } = (await route("GET", "connectors")) as { connectors: unknown[]; url: string };
	assert.deepEqual(connectors, [{ name: "Tracker", status: "connected", tools: 4, where: "global" }]);
	assert.equal((await fetch(url)).status, 200);
	const said = (await route("POST", "say", { text: "hi", lang: "en" })) as { session: string };
	const answer = await event("answer");
	assert.equal(answer.text, "Hello. x y");
	assert.equal(answer.copy, "x y");
	assert.deepEqual(await route("POST", "say", { text: "again" }), said);
	assert.equal((await event("answer")).text, "Clean slate.");
	assert.notDeepEqual(await route("POST", "say", { text: "more" }), said);
	await event("answer");
	type Told = { talks: { id: string; turns: { said: string; answer: string }[] }[]; later: number };
	const { talks, later } = (await route("GET", "talks")) as Told;
	assert.equal(later, 0);
	const first = talks.find(({ id }) => id === said.session)!;
	assert.deepEqual(
		first.turns.map(({ said, answer }) => [said.split("\n").at(-1), answer.slice(0, 5)]),
		[
			["hi", "Hello"],
			["again", "Clean"],
		],
	);
	assert.equal(talks.length, 2);
	const kept = join(folder, "STATE/archeon/talks", `${said.session}.json`);
	assert.equal(statSync(kept).mode & 0o777, 0o600);
	// Deleted in Pi, it leaves nothing here, and the next message begins anew instead of failing.
	const { project } = (await route("POST", "setup", {})) as { project: WorkspaceId };
	await asServer(async (ctx) => {
		const parent = withTicks(await ctx.get(Workspace, { workspace: project }), "move")!;
		for (const { id } of talks) await parent.removeWorkspace({ workspace: id as WorkspaceId }, ctx);
	});
	for (let left = 50; left > 0 && existsSync(kept); left--) await new Promise((done) => setTimeout(done, 100));
	assert.ok(!existsSync(kept));
	const { session } = (await route("POST", "say", { text: "new" })) as { session: string };
	assert.ok(!talks.some(({ id }) => id === session));
	await event("answer");
});

it("rewrites commands, sandboxes the unknown and refuses what the desktop refuses", async () => {
	await withModel([
		callAnswer("bash", { command: "archeon desk windows > /dev/null; archeon version" }),
		callAnswer("bash", { command: "archeon version" }),
		callAnswer("bash", { command: `# CHANGE: making a file\ntouch ${folder}/made` }),
		callAnswer("bash", { command: `# CHANGE: making a file\ntouch ${folder}/refused` }),
		"Done.",
	]);
	const { session } = (await route("POST", "say", { text: "go" })) as { session: string };
	const ask = await event("ask");
	assert.deepEqual([ask.kind, ask.why, ask.command], ["change", "making a file", `touch ${folder}/made`]);
	assert.ok(!existsSync(join(folder, "made")));
	await route("POST", "answer", { request: ask.request, allow: true });
	await route("POST", "answer", { request: (await event("ask")).request, allow: false });
	assert.equal((await event("answer")).glad, true);
	assert.ok(existsSync(join(folder, "made")) && !existsSync(join(folder, "refused")));
	const all = await entriesOf(session);
	assert.match(all, /sandbox home: archeon desk windows/);
	assert.match(all, /real version/);
	assert.match(all, /The user said no to this on the desktop/);
});

it("gates a script's calls of a connector, and keeps a yes for good", async () => {
	await withModel([
		script("return await tools.mcp__Tracker__list_issues({})"),
		script("return await tools.mcp__Tracker__create_issue({ title: 'One', body: 'two\\nlines' })"),
		"First.",
		script("return await tools.mcp__Tracker__create_issue({ title: 'Two' })"),
		script("return await tools.mcp__Tracker__send_message({ body: 'x' })"),
		"Second.",
	]);
	await route("POST", "say", { text: "go" });
	const ask = await event("ask");
	assert.equal(calls(), "list_issues");
	assert.deepEqual(
		[ask.kind, ask.why, ask.command, ask.always],
		["connector", "Tracker: create issue?", "Title: One\n\nBody:\ntwo\nlines", true],
	);
	await route("POST", "answer", { request: ask.request, allow: true, always: true });
	assert.equal((await event("answer")).text, "First.");
	assert.equal(calls(), "list_issues\ncreate_issue");
	const allowed = async () => ((await route("GET", "connectors")) as { allowed: string[] }).allowed;
	assert.deepEqual(await allowed(), ["Tracker: create_issue"]);
	await route("POST", "say", { text: "go on" });
	const send = await event("ask");
	assert.deepEqual([send.kind, send.serious, send.always], ["send", true, undefined]);
	assert.equal(calls(), "list_issues\ncreate_issue\ncreate_issue");
	// Asking for good what isn't offered allows this one call alone.
	await route("POST", "answer", { request: send.request, allow: true, always: true });
	await event("answer");
	assert.equal(calls(), "list_issues\ncreate_issue\ncreate_issue\nsend_message");
	assert.deepEqual(await allowed(), ["Tracker: create_issue"]);
});

it("asks once for each host while a conversation holds strangers' words, also in a subagent", async () => {
	const curl = (host: string) => callAnswer("bash", { command: `curl https://${host}/x` });
	// Each conversation goes through the whole script: the subagent's first two calls are the main agent's again, and
	// its own start of a subagent is refused.
	await withModel([
		script("return await tools.mcp__Tracker__list_issues({})"),
		script("return await tools.pi__subagents__tools__spawn({ name: 'helper', task: 'x', wait: true })"),
		curl("example.com"),
		"Done.",
		curl("example.com"),
		curl("en.wikipedia.org"),
		curl("named.example"),
		curl("other.example"),
		"Again.",
		curl("other.example"),
		curl("third.example"),
		"Third.",
	]);
	await route("POST", "say", { text: "go" });
	// The subagent's; the yes holds for the main agent's too.
	const ask = await event("ask");
	assert.match(String(ask.why), /^Go online to example\.com\?/);
	assert.equal(ask.command, "curl https://example.com/x");
	await route("POST", "answer", { request: ask.request, allow: true });
	assert.equal((await event("answer")).text, "Done.");
	await route("POST", "say", { text: "look at named.example, please" });
	const other = await event("ask");
	assert.match(String(other.why), /^Go online to other\.example\?/);
	await route("POST", "answer", { request: other.request, allow: true });
	await event("answer");
	// A restart forgets neither the strangers' words nor the yes.
	await restart();
	await route("POST", "say", { text: "more" });
	const third = await event("ask");
	assert.match(String(third.why), /^Go online to third\.example\?/);
	await route("POST", "answer", { request: third.request, allow: false });
	await event("answer");
	assert.ok(!seen.some(({ type }) => type === "ask"));
});

it("forgets strangers' words with the conversation, and a yes doesn't hold for the next one", async () => {
	const curl = callAnswer("bash", { command: "curl https://example.com" });
	const list = script("return await tools.mcp__Tracker__list_issues({})");
	await withModel([curl, list, curl, "Done."]);
	for (const _talk of ["one", "two"]) {
		await route("POST", "say", { text: "go" });
		const { request } = await event("ask");
		assert.equal(calls().split("\n").at(-1), "list_issues");
		await route("POST", "answer", { request, allow: true });
		await event("answer");
		await route("POST", "fresh", {});
	}
	assert.equal(calls().split("\n").length, 2);
});
