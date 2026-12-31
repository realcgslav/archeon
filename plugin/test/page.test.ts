// What a person sees of Archeon on Pi's page, in a real browser: his question under the waiting call, and what he may do
// without asking in the guard's Settings. Needs a Chromium (`CHROMIUM_BIN`); without one it is skipped.
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { GuardKind } from "../contract.ts";
import { checkout } from "./checkout.ts";

let folder: string;
let page: OpenedPage;
before(async () => {
	folder = checkout();
	if (BROWSER_SKIP !== false) return;
	const plugins = [join(folder, "checkout/plugin"), TEST_MODEL_PROVIDER];
	page = await openPage({ plugins, as: owner, viewport: DESKTOP, idleMs: 60_000 }, context);
});
after(async () => {
	await page?.close(context);
	rmSync(folder, { recursive: true, force: true });
});

const post = async (path: string, body: object) => {
	const token = readFileSync(join(folder, "CONFIG/archeon/token"), "utf8").trim();
	const answer = await fetch(`${page.origin}/x/realcgslav.archeon/${path}`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	return (await answer.json()) as Record<string, string>;
};
const has = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;

it(
	"shows the question whole under the waiting call, and runs it after a yes there",
	{ skip: BROWSER_SKIP },
	async () => {
		const made = join(folder, "made");
		await page.server.host.root(async (root) => {
			const pi = await (await root.get(Things, {})).pi({}, root);
			const script = [
				callAnswer("bash", { command: `# CHANGE: making a file\ntouch ${made}\ntrue the-end` }),
				"Done.",
			];
			await testModelProvider(page.server, { workspace: pi, by: page.as, script }, context);
		}, context);
		const { session } = await post("say", { text: "go" });
		await page.open(`/at/w/${session}`);
		await page.browser.wait(has("making a file"));
		assert.ok(
			await page.browser.text("body").then((text) => text.includes(`touch ${made}`) && text.includes("the-end")),
		);
		if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "question.png"));
		assert.ok(!existsSync(made));
		await page.browser.wait(
			`(() => { const yes = [...document.querySelectorAll("button")].find((one) => /^(yes|allow)$/i.test(one.innerText.trim())); yes?.click(); return yes !== undefined; })()`,
		);
		await page.browser.wait(has("Done."));
		assert.ok(existsSync(made));
	},
);

it("lists what is allowed for good in the guard's Settings, and takes it back", { skip: BROWSER_SKIP }, async () => {
	const { project } = await post("setup", {});
	const at = { workspace: project as WorkspaceId };
	const thing = await page.server.host.root(async (root) => {
		const held = await root.get(ThingsList, { ...at, kind: GuardKind.name, from: "" });
		const [row] = (await until(held.list, ({ rows }) => rows.length > 0, root)).rows;
		const thing = idOf(GuardKind, row!)!;
		const guard = withTicks(await root.get(GuardKind.contract, { ...at, thing }), "edit")!;
		await guard.allow({ server: "s1", tool: "create_issue", name: "Tracker" }, root);
		return thing;
	}, context);
	await page.open(`/at/w/${project}/t/${thing}/settings`);
	await page.browser.wait(has("Tracker: create_issue"));
	if (process.env.SHOTS) await page.browser.screenshot(join(process.env.SHOTS, "guard.png"));
	await page.browser.click("[data-archeon-allowed] button");
	await page.browser.wait(has("Archeon asks before anything is changed"));
	assert.ok(!(await page.browser.text("[data-archeon-allowed]")).includes("create_issue"));
});
