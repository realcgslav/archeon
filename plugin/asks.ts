// The questions the desktop is asked, on the server. They are kept in a file, so a reload or a restart loses none: the
// calls behind them stay parked on their session's worker.
import { join } from "node:path";
import type { JsonValue, SessionId, Static } from "@earendil-works/pi-roam/v1";
import { type Allowed, sameTool } from "./allowed.ts";
import { ASK_KINDS, type GateCall } from "./contract.ts";
import type { outsiders } from "./outside.ts";
import { readJson, STATE, writePrivate } from "./paths.ts";

type Call = Static<typeof GateCall>;
/** `known`: the tool a yes for good would be kept for. */
export type Ask = Call & { readonly session: SessionId; readonly url: string; readonly known: Allowed };
export type Said = { readonly allow: boolean; readonly all: boolean; readonly always: boolean };

const QUESTIONS = join(STATE, "questions.json");
/** One left behind by a session that is gone. */
const OLD = 7 * 24 * 3600_000;

type Kept = Ask & { readonly at: number };

const isKept = (value: unknown): value is Kept =>
	typeof value === "object" &&
	value !== null &&
	["question", "task", "session", "tool", "what", "why", "url"].every(
		(key) => typeof (value as Record<string, unknown>)[key] === "string",
	) &&
	ASK_KINDS.includes((value as Kept).kind) &&
	Array.isArray((value as Kept).hosts) &&
	typeof (value as Kept).known === "object" &&
	Number((value as Kept).at) > Date.now() - OLD;

/** The open questions, by id. */
export function questions(
	tell: (event: { readonly type: string; readonly [key: string]: JsonValue }) => void,
	online: Pick<ReturnType<typeof outsiders>, "allow" | "allowed">,
) {
	const found = readJson(QUESTIONS);
	const open = new Map<string, Kept>(
		(Array.isArray(found) ? found : []).filter(isKept).map((ask) => [ask.question, ask]),
	);
	/** The run of a session the person said yes to as a whole. */
	const whole = new Map<string, string>();
	const keep = () => writePrivate(QUESTIONS, JSON.stringify([...open.values()]));
	const drop = (question: string): void => {
		if (!open.delete(question)) return;
		keep();
		tell({ type: "settled", request: question });
	};
	/** Whether an earlier yes holds for `ask` too: for its hosts in this conversation, or for its run as a whole. */
	const covered = ({ session, run, serious, hosts }: Ask): boolean =>
		online.allowed(session, hosts) || (!serious && run !== "" && whole.get(session) === run);
	const eventOf = ({ question, kind, what, tool, serious, why, url, always }: Ask) => ({
		type: "ask",
		request: question,
		kind,
		command: what,
		tool,
		serious,
		why,
		url,
		...(always ? { always } : {}),
	});
	return {
		/** Whether the person said yes to `ask` already (`forGood`: to its tool); else it is shown, once. */
		ask: (ask: Ask, forGood: boolean): boolean => {
			if (forGood || covered(ask)) {
				drop(ask.question);
				return true;
			}
			if (!open.has(ask.question)) {
				open.set(ask.question, { ...ask, at: Date.now() });
				keep();
				tell(eventOf(ask));
			}
			return false;
		},
		get: (question: string): Ask | undefined => open.get(question),
		/**
		 * Takes the person's answer to `ask`: what it lets run from now on, and the open questions it answers with it.
		 * "For the whole task" holds for that run alone, and for nothing serious.
		 */
		answered: (ask: Ask, { allow, all, always }: Said): Ask[] => {
			if (allow && all && !ask.serious && ask.run !== "") whole.set(ask.session, ask.run);
			if (allow) online.allow(ask.session, ask.hosts);
			const others = allow
				? [...open.values()].filter(
						(other) =>
							other !== ask &&
							(covered(other) || (always && ask.always && other.always && sameTool(other.known, ask.known))),
					)
				: [];
			return [ask, ...others];
		},
		drop,
		/** New words from the person, a stop, or the session's end: the yes for the whole task is over. */
		newTask: (session: string): void => void whole.delete(session),
		/** The session is gone, and its questions with it. */
		forget: (session: string): void => {
			whole.delete(session);
			for (const ask of [...open.values()]) if (ask.session === session) drop(ask.question);
		},
		of: (session: string): Ask[] => [...open.values()].filter((ask) => ask.session === session),
		events: () => [...open.values()].map(eventOf),
	};
}
