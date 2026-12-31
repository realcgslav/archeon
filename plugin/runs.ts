// The runs the desktop follows: from the person's words until the answer, told as events.
import { BACKGROUND_CONTEXT, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { FRESH, keep, readKept } from "./conversation.ts";
import type { Feed } from "./feed.ts";
import { urlOf } from "./project.ts";
import { type Lang, textsOf } from "./texts.ts";

type Run = {
	/** The person stopped it: its end says nothing. */
	stopped: boolean;
	/** It changed something the person allowed: the creature cheers at its end. */
	changed: boolean;
};

export function runs(tell: Feed["tell"], lang: () => Lang, ended: (session: SessionId) => void) {
	const going = new Map<SessionId, Run>();
	return {
		follows: (session: SessionId): boolean => going.has(session),
		all: (): SessionId[] => [...going.keys()],
		/** Follows `session` until its run ends, unless it is followed already. */
		follow: (runtime: ServerRuntime, session: SessionId, changed = false): void => {
			const there = going.get(session);
			if (there !== undefined) {
				there.changed ||= changed;
				return;
			}
			const run = { stopped: false, changed };
			going.set(session, run);
			tell({ type: "state", working: true });
			void untilAnswer(runtime, session, run, tell, lang()).finally(() => {
				going.delete(session);
				ended(session);
			});
		},
		stopping: (session: SessionId): void => {
			const run = going.get(session);
			if (run !== undefined) run.stopped = true;
		},
	};
}

async function untilAnswer(
	runtime: ServerRuntime,
	session: SessionId,
	run: Run,
	tell: Feed["tell"],
	lang: Lang,
): Promise<void> {
	const since = Date.now();
	const url = urlOf(runtime, session);
	try {
		let idle = 0;
		for (let left = 6 * 3600; left > 0; left--) {
			await new Promise((done) => setTimeout(done, 700));
			const { state, answers } = await runtime.host.root(
				async (root) => (await root.get(SessionControl, { session })).answer({}, root),
				BACKGROUND_CONTEXT,
			);
			idle = state === "idle" ? idle + 1 : 0;
			if (idle >= 1 && run.stopped) {
				tell({ type: "state", working: false });
				return;
			}
			const answer = answers.at(-1);
			if (idle >= 1 && answer !== undefined && Number(answer.at) >= since - 1000) {
				tell({ type: "state", working: false });
				const { text: said, copy } = forClipboard(answer.text);
				// He asked for it in words only the agent understood.
				const text = said.replace(/\s*<start-over\s*\/>\s*/g, "");
				if (text !== said && readKept().chat === session) keep(readKept(), FRESH);
				tell({
					type: "answer",
					text: plain(text),
					...(copy === undefined ? {} : { copy }),
					url,
					glad: run.changed,
				});
				return;
			}
			// Idle for a while with nothing said: the run failed.
			if (idle > 12) break;
		}
		tell({ type: "state", working: false });
		tell({ type: "answer", text: textsOf(lang).broke, url });
	} catch (error) {
		console.error("archeon: watching a session failed", error);
		tell({ type: "state", working: false });
		tell({ type: "answer", text: textsOf(lang).lost, url });
	}
}

/** What the answer holds for the clipboard, between its marks, and the answer without the marks. */
function forClipboard(text: string): { text: string; copy?: string } {
	const found = /<copy>\n?([\s\S]*?)\n?<\/copy>/.exec(text);
	if (found === null) return { text };
	return { text: text.replace(found[0], found[1]!), copy: found[1]!.slice(0, 50_000) };
}

/** An answer as a speech bubble shows it: no Markdown marks. */
function plain(text: string): string {
	return text
		.replace(/```[a-z]*\n?/g, "")
		.replace(/\*\*(.+?)\*\*/g, "$1")
		.replace(/^#+\s+/gm, "")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_all, name, url) => (name === url ? url : `${name}: ${url}`))
		.trim()
		.slice(0, 8_000);
}
