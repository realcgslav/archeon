// His earlier conversations as `archeon talks` reads them: what the person said, what he answered, what he ran. Read
// through Pi's own object for a conversation and kept in files of this user's, so a look at a whole year starts no
// session again. A conversation deleted in Pi takes its file with it.
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
	type Ctx,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { cut } from "./connectors.ts";
import { readJson, STATE, writePrivate } from "./paths.ts";

type Root = Ctx<PiRoamPrincipal>;
/** One exchange: an input and everything up to the next one. */
export type Turn = {
	/** When it was said, in seconds since 1970. */
	readonly at: number;
	readonly said: string;
	readonly answer: string;
	/** Each command or tool with its result. */
	readonly did: readonly (readonly [string, string])[];
};
/** A conversation as the project lists it: `touched` changes with every input and answer. */
export type Talk = { readonly id: string; readonly name: string; readonly touched: number };

const TALKS = join(STATE, "talks");
/** Conversations opened for one question: each may start a worker, so the rest wait for the next one. */
const AT_ONCE = 8;
const PAGES_MAX = 60;

type Entry = {
	readonly kind?: string;
	readonly model?: readonly {
		readonly content?: unknown;
		readonly timestamp?: number;
		readonly usage?: { readonly totalTokens?: number };
	}[];
};

const fileOf = (id: string): string => join(TALKS, `${id}.json`);

/** `session`'s main conversation, held as the server. */
async function mainOf(session: string, root: Root) {
	const workspace = session as WorkspaceId;
	const held = await root.get(ThingsList, { workspace, kind: AgentKind.name, from: "" });
	const { rows } = await until(held.list, () => true, root);
	const thing = rows.map((row) => idOf(AgentKind, row)).find((id) => id !== undefined);
	if (thing === undefined) throw new Error("archeon: the conversation has no agent");
	const agent = await root.get(AgentKind.contract, { workspace, thing });
	const conversation = (await until(agent.main, (key) => key !== null, root)) as ConversationKey;
	const read = withTicks(await root.get(AgentConversation, { session: session as SessionId, conversation }), "read");
	if (read === undefined) throw new Error("archeon: may not read the conversation");
	return read;
}

/** How much context the conversation holds, by its newest answer; 0 when there is none yet. */
export async function contextOf(session: string, root: Root): Promise<number> {
	const { items } = await (await mainOf(session, root)).entries({ order: "descending", limit: 20 }, root);
	for (const { kind, model } of items as Entry[]) {
		const used = kind === "pi.assistant" ? model?.[0]?.usage?.totalTokens : undefined;
		if (typeof used === "number" && used > 0) return used;
	}
	return 0;
}

const words = (content: unknown): string =>
	typeof content === "string"
		? content
		: (Array.isArray(content) ? content : [])
				.map((part) => (part?.type === "text" && typeof part.text === "string" ? part.text : ""))
				.filter((text) => text !== "")
				.join("\n");

/** The exchanges in a conversation's entries, oldest first. */
export function turnsOf(entries: readonly Entry[]): Turn[] {
	const turns: { at: number; said: string; answer: string; did: [string, string][] }[] = [];
	for (const { kind, model = [] } of entries)
		for (const { content, timestamp = 0 } of model) {
			if (kind === "pi.harness.input") {
				turns.push({ at: timestamp / 1000, said: cut(words(content), 6_000), answer: "", did: [] });
				continue;
			}
			const turn = turns.at(-1);
			if (turn === undefined) continue;
			if (kind === "pi.assistant") {
				turn.answer = cut(words(content).trim(), 4_000) || turn.answer;
				for (const part of Array.isArray(content) ? content : [])
					if (part?.type === "toolCall") {
						const args = part.arguments ?? {};
						turn.did.push([cut(String(args.command ?? args.path ?? JSON.stringify(args)), 1_500), ""]);
					}
			} else if (kind === "pi.tool-result") {
				const waiting = turn.did.find(([, result]) => result === "");
				if (waiting !== undefined) waiting[1] = cut(words(content).trim(), 900) || "(no text)";
			}
		}
	return turns;
}

async function read(session: string, root: Root): Promise<Turn[]> {
	const conversation = await mainOf(session, root);
	const all: unknown[] = [];
	let maxEntry: number | undefined;
	for (let page = 0; page < PAGES_MAX; page++) {
		const { items, more } = await conversation.entries(
			{ order: "descending", limit: 100, ...(maxEntry === undefined ? {} : { maxEntry: maxEntry as never }) },
			root,
		);
		const oldest = Math.min(...items.map((item) => Number((item as { id?: number }).id)));
		all.push(...items);
		if (!more || !Number.isFinite(oldest) || oldest <= 1) break;
		maxEntry = oldest - 1;
	}
	const inOrder = (all as (Entry & { id: number })[]).sort((a, b) => a.id - b.id);
	return turnsOf(inOrder);
}

type Kept = { readonly touched: number; readonly turns: readonly Turn[] };

/** Every conversation of `talks` with its exchanges; `later`: how many weren't read yet. */
export async function exchanges(
	talks: readonly Talk[],
	root: Root,
): Promise<{ talks: { id: string; name: string; turns: readonly Turn[] }[]; later: number }> {
	let opened = 0;
	let later = 0;
	const all: { id: string; name: string; turns: readonly Turn[] }[] = [];
	for (const { id, name, touched } of [...talks].sort((a, b) => b.touched - a.touched)) {
		const kept = readJson(fileOf(id)) as Kept | undefined;
		let turns = kept?.turns ?? [];
		if (kept?.touched !== touched) {
			if (opened++ < AT_ONCE)
				try {
					turns = await read(id, root);
					writePrivate(fileOf(id), JSON.stringify({ touched, turns } satisfies Kept));
				} catch (error) {
					console.error("archeon: reading a conversation failed", error);
					later++;
				}
			else later++;
		}
		all.push({ id, name, turns });
	}
	return { talks: all, later };
}

/** Deletes what is kept of `session`. */
export function forgetTalk(session: string): void {
	rmSync(fileOf(session), { force: true });
}

/** Deletes what is kept of conversations the project doesn't list any more. */
export function forgetOthers(there: readonly Talk[]): void {
	const ids = new Set(there.map(({ id }) => `${id}.json`));
	let files: string[] = [];
	try {
		files = readdirSync(TALKS);
	} catch {
		// None yet.
	}
	for (const file of files) if (!ids.has(file)) rmSync(join(TALKS, file), { force: true });
}
