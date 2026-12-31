// The one conversation the desktop talks in: sending what the person said, and starting over when it is old or long.

import { join } from "node:path";
import {
	type Ctx,
	idOf,
	type JsonValue,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { takeOver } from "./allowed.ts";
import { fields } from "./json.ts";
import { modelOf } from "./model-choice.ts";
import { idOfModel } from "./models.ts";
import { readJson, STATE, writePrivate } from "./paths.ts";
import { guard, nameOf, projectMade, talks } from "./project.ts";
import { filesOf, textOf } from "./prompt.ts";
import { contextOf } from "./talks.ts";
import { type Lang, textsOf } from "./texts.ts";

const TALKS = join(STATE, "talks.json");

/** What the desktop talks in: the one conversation for everything, when he last wrote to it, and the model it runs on. */
type Kept = { chat?: string | undefined; lastAt?: number; model?: string | undefined; asked?: boolean };

/** What is kept once he asked to start over: the next message begins a conversation that knows he asked. */
export const FRESH: Kept = { chat: undefined, model: undefined, asked: true };

/** A conversation starts over after this long or this much context, though never in the middle of an exchange. */
const DAY = 24 * 3600_000;

const CONTEXT_MAX = 400_000;

const PAUSE = 15 * 60_000;

/** Up to this much context the dearer model looks at windows and files: past it, reading all of it again costs too much. */
const CONTEXT_DEAR = 80_000;

/** When a session was made: its id is a UUIDv7, which starts with the time. */
const madeAt = (session: string): number => Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16);

/** Runs the conversation on `model` from its next turn. */
async function setModel(session: SessionId, model: ModelChoice, root: Ctx<PiRoamPrincipal>): Promise<void> {
	const held = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(held.list, () => true, root);
	const thing = rows.map((row) => idOf(AgentKind, row)).find((id) => id !== undefined);
	if (thing === undefined) throw new Error("archeon: the conversation has no agent");
	const agent = withTicks(await root.get(AgentKind.contract, { workspace: session, thing }), "configure");
	if (agent === undefined) throw new Error("archeon: may not choose the model");
	const conversation = (await until(agent.main, (key) => key !== null, root))!;
	await agent.setModel({ conversation, model }, root);
}

/** Sends what the desktop said to the right session (made when needed); its id, `undefined` without any model. */
export async function say(
	runtime: ServerRuntime,
	body: Readonly<Record<string, JsonValue>>,
	lang: Lang,
	/** Called with the session before anything is sent to it. */
	before: (session: SessionId) => void,
	ctx: Ctx,
): Promise<SessionId | undefined> {
	const requestId = uuidv7();
	return runtime.host.root(async (root) => {
		const things = await root.get(Things, {});
		const person = await things.owner({}, root);
		const author = { kind: "person", person, name: await nameOf(person, root) } as const;
		const workspace = (await projectMade(runtime, root)).project as WorkspaceId;
		await takeOver(await guard(things, workspace, person, root), root);
		const window = body.window === undefined ? undefined : fields(body.window);
		const now = Date.now();
		// The file is the truth: it may have been changed since.
		const kept = readKept();
		const files = filesOf(body);
		const chat = window === undefined && files.length === 0;
		const earlier = kept.chat as SessionId | undefined;
		// Archived or removed since: a new one.
		let session = (await talks(runtime, root)).some(({ id }) => id === earlier) ? earlier : undefined;
		const tokens =
			session === undefined
				? 0
				: await contextOf(session, root).catch((error) => {
						console.error("archeon: the conversation's length is unknown", error);
						return 0;
					});
		const old = session !== undefined && now - madeAt(session) > DAY && now - (kept.lastAt ?? 0) > PAUSE;
		if (old || tokens > CONTEXT_MAX) session = undefined;
		const model = await modelOf(
			chat || tokens <= CONTEXT_DEAR || session === undefined ? body.model : body.chatModel,
			chat,
			workspace,
			root,
		);
		if (model === undefined) return undefined;
		const chosen = idOfModel(model.provider, model.model);
		const send = async (to: SessionId) => {
			before(to);
			return (await root.get(SessionControl, { session: to })).send(
				{
					text: textOf(body, window, to, to === earlier ? undefined : kept.asked === true ? "asked" : "yes"),
					// The token is the machine user's own (0600), as the owner's link is.
					author,
					requestId,
					whenBusy: "steer",
				},
				root,
			);
		};
		if (session !== undefined) {
			if (kept.model !== chosen) {
				await setModel(session, model, root).catch((error) =>
					console.error("archeon: choosing the model failed", error),
				);
			}
			// The same id both times: a message that arrived though its answer was lost isn't placed twice.
			await send(session).catch(() => send(session!));
			keep(kept, { lastAt: now, model: chosen });
			return session;
		}
		const name = `${textsOf(lang).talk} ${new Date().toLocaleDateString(lang === "pl" ? "pl" : "en-CA")}`;
		const by = { kind: "person", person } as const;
		const made = await makeWorkspace(things, SessionWorkspace, { workspace, name, input: { model }, by }, root);
		session = sessionOf(made.workspace);
		await send(session);
		keep(kept, { chat: session, lastAt: now, model: chosen, asked: false });
		return session;
	}, ctx);
}

export const readKept = (): Kept => {
	const found = readJson(TALKS);
	return typeof found === "object" && found !== null ? (found as Kept) : {};
};

export function keep(kept: Kept, change: Kept): void {
	Object.assign(kept, change);
	writePrivate(TALKS, JSON.stringify(kept));
}
