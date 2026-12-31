// Everything the server knows while it runs, in one place: what the desktop hears, the open questions, the conversations
// with strangers' words, the runs it follows and the news. The routes and the gate work on it.
import { existsSync } from "node:fs";
import type { Ctx, SessionId } from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { type Ask, questions } from "./asks.ts";
import { Answers } from "./contract.ts";
import { readKept } from "./conversation.ts";
import { feed } from "./feed.ts";
import { modelOf } from "./model-choice.ts";
import { newsroom } from "./news.ts";
import { OUTSIDE, outsiders } from "./outside.ts";
import { guardThere, personOf } from "./project.ts";
import { runs } from "./runs.ts";
import { forgetTalk } from "./talks.ts";
import type { Lang } from "./texts.ts";

/** `runtime`: the server's own values, there once it has started. */
export function desk(runtime: () => ServerRuntime) {
	let lang: Lang = "en";
	const events = feed();
	const outside = outsiders();
	// A conversation from before this was kept may hold anything.
	const { chat } = readKept();
	if (chat !== undefined && !existsSync(OUTSIDE)) outside.came(chat);
	const asks = questions(events.tell, outside);
	const going = runs(
		events.tell,
		() => lang,
		(session) => asks.newTask(session),
	);
	const news = newsroom({
		runtime,
		tell: (items) => events.tell({ type: "news", items }),
		place: async (root) => ({
			workspace: (await guardThere(runtime(), root)).workspace,
			person: await personOf(root),
		}),
		model: (asked, workspace, root) => modelOf(asked, true, workspace, root),
	});
	return {
		events,
		outside,
		asks,
		runs: going,
		news,
		lang: (): Lang => lang,
		speak: (said: Lang): void => {
			lang = said;
		},
		/** Brings the person's answer to the call that waits for it, starting its session's worker when it sleeps. */
		give: async (ask: Ask, allow: boolean, ctx: Ctx): Promise<void> => {
			const { session, question, task } = ask;
			await runtime().host.root(
				async (root) => (await root.get(Answers, { session })).give({ question, task, allow }, root),
				ctx,
			);
			asks.drop(question);
			// Followed anew after a restart, when nobody follows the run that goes on now.
			going.follow(runtime(), session, allow);
		},
		/** A conversation was deleted in Pi: nothing of it stays here. */
		forget: (session: SessionId): void => {
			asks.forget(session);
			outside.forget(session);
			forgetTalk(session);
		},
	};
}
export type Desk = ReturnType<typeof desk>;
