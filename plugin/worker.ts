// On a session's worker: while the session holds a guard, every tool call goes through `decide`, also those a script
// makes in code mode and a subagent's. One that asks is parked, as Pi's docs say a gate does (pi:harness, "Hooks while
// held"): its question goes to the desktop and to Pi, and whichever is answered first wakes the call. A parked call
// survives a reload and a restart, and its gate runs again from the top at every wake. A gate that fails refuses the
// call. Without a guard there is no gate: the server puts it back before every message.
import { createHash } from "node:crypto";
import {
	allow,
	bool,
	type Context,
	constant,
	contribute,
	defineFacet,
	deny,
	type JsonValue,
	obj,
	type RequestId,
	type SessionId,
	SessionRequestWrites,
	type Static,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineSignal,
	type HookApi,
	hook,
	LiveDoc,
	RequestSettled,
	raiseAsAgents,
	type SignalKey,
	type TaskId,
	type ToolHookCall,
	ToolTask,
	WorkerRuntime,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import {
	type OpenHarness,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { eventNamed } from "./calendar.ts";
import { cut } from "./connectors.ts";
import { Answers, Gate, type GateCall, GuardKind, Question, WHAT_MAX } from "./contract.ts";
import { archeonPlugin } from "./plugin.ts";
import { decide } from "./rules.ts";
import { readsOthers, stepOf } from "./steps.ts";

type JsonObject = { [key: string]: JsonValue };

const REFUSED =
	"The user said no to this on the desktop. Don't retry it or work around it: ask what they want instead.";

/** The desktop's answer, delivered to the parked call's task under the question's id. */
const Answered = defineSignal({ name: archeonPlugin.id("answered"), version: 1, schema: obj({ allow: bool() }) });

/** What a parked call keeps: what the person is shown, and exactly what a yes lets run. */
type Asked = { readonly shown: Static<typeof GateCall>; readonly run: JsonObject };
const ASKED = archeonPlugin.id("asked");
/** The same question in Pi. */
const CARD = archeonPlugin.id("card");
/** Tried again after this long when the server was away while the question was on its way. */
const AGAIN = 5_000;

export default defineFacet((host) => {
	contribute(host, archeonPlugin.id("guarding"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const harness = self.registry(SessionHarness);
		const settings = self.registry(SessionSettings);
		/** The main agent's run now going, by what started it. */
		const runNow = async (context: Context): Promise<string> => {
			const known = settings.value;
			if (harness.value === undefined || known?.known !== true) return "";
			const live = await harness.value.durable.snapshot(LiveDoc, conversationId(known.main), context);
			return live?.run === undefined ? "" : String(live.run.first ?? "");
		};
		const hooks = [gate(session, runNow)];
		thingHarness(self, GuardKind, (things) =>
			things.some((held) => withTicks(held.ref, "read") !== undefined) ? { hooks } : {},
		);
	});
	host.serve(
		Answers,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			return {
				give: async ({ question, task, allow }, ctx) => {
					const open = (await until(harness, (found) => found !== undefined, ctx)) as OpenHarness;
					await open.ready(ctx);
					const sent = await open.durable.signal(Number(task) as TaskId, Answered, question, { allow }, ctx);
					return sent === "delivered" || sent === "duplicate";
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("archeon: the server only brings answers")),
		},
	);
});

function gate(session: SessionId, runNow: (context: Context) => Promise<string>) {
	const done = (question: string, context: Context) =>
		chord(async (ctx) => (await ctx.get(Gate, { session })).done({ question }, ctx), context).catch(() => null);

	/** The person's answer to a question asked before, given on the desktop or in Pi; `undefined`: none yet. */
	const answer = async (question: string, api: HookApi, context: Context): Promise<boolean | undefined> => {
		const told = await api.readSignal(Answered, question, context);
		if (told?.kind === "value") return told.value.allow;
		const card = await api.memo<RequestId>(CARD, context);
		const settled = card === undefined ? undefined : await api.readSignal(RequestSettled, card, context);
		if (settled?.kind !== "value") return undefined;
		const { status, result } = settled.value;
		return status === "resolved" && (result as { allow?: unknown } | undefined)?.allow === true;
	};

	/** Runs, refuses or parks the call `asked` is about. */
	const settle = async ({ shown, run }: Asked, call: ToolHookCall, api: HookApi, context: Context) => {
		const { question, kind, what, why } = shown;
		const pass = { arguments: run };
		const said = await answer(question, api, context);
		if (said !== undefined) return said ? pass : { block: REFUSED };
		const signals: SignalKey<unknown>[] = [Answered.key(question)];
		try {
			const { allowed } = await chord(async (ctx) => (await ctx.get(Gate, { session })).ask(shown, ctx), context);
			if (allowed) return pass;
			const from = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
			const card = await raiseAsAgents(
				Question,
				{ input: { kind, what, why }, why },
				withRequestInvocation(from, context),
			);
			await api.memo<RequestId>(CARD, card.request, context);
			signals.push(RequestSettled.key(card.request));
			return { sleep: { signals } };
		} catch {
			// The server is away, as while it restarts: the call waits for it, never runs without it. By the clock alone: a
			// signal's key that a deadline passed can't be waited for again.
			return { sleep: { until: api.now() + AGAIN } };
		}
	};

	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			const args = call.arguments as Readonly<Record<string, unknown>>;
			// Of the task and everything it runs with, so a yes never holds for another call or other arguments.
			const question = createHash("sha256")
				.update(JSON.stringify([session, String(api.taskId), call.name, call.arguments]))
				.digest("hex")
				.slice(0, 32);
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked !== undefined)
				return asked.shown.question === question
					? settle(asked, call, api, context)
					: { block: "The call changed after the user was asked about it." };
			// What the decision goes by comes from the server, so without it the call fails.
			const around = await chord(
				async (ctx) =>
					(await ctx.get(Gate, { session })).step(
						{ ...stepOf(call.name, args), reads: readsOthers(call.name, args) },
						ctx,
					),
				context,
			);
			if (around.mute) return { block: "There are no tools in this conversation. Answer from what you were given." };
			const decision = decide(call.name, args, around);
			if ("block" in decision) return { block: decision.block };
			const run = {
				...call.arguments,
				...(decision.command === undefined ? {} : { command: decision.command }),
				...("path" in decision && decision.path !== undefined ? { path: decision.path } : {}),
			} as JsonObject;
			if (!decision.ask) return { arguments: run };
			const events = await Promise.all(
				(decision.events ?? []).map((id) => eventNamed(id, around.home, around.lang)),
			);
			const what = [...events, decision.what].filter((part) => part !== "").join("\n\n");
			if (what.length > WHAT_MAX) return { block: "Too long to show the user whole: split it into smaller steps." };
			const shown = {
				question,
				task: String(api.taskId),
				run: await runNow(context),
				kind: decision.kind,
				what,
				why: cut(decision.why, 400),
				tool: call.name,
				serious: decision.serious,
				always: decision.always === true,
				hosts: [...(decision.hosts ?? [])],
			};
			return settle(await api.memo<Asked>(ASKED, { shown, run }, context), call, api, context);
		},
		// However the call ended, also refused or stopped: nobody is asked about it any more.
		afterTool: async (_call, _result, api, context) => {
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked !== undefined) await done(asked.shown.question, context);
			const card = await api.memo<RequestId>(CARD, context);
			if (card !== undefined) await withdraw(session, card, context);
			return undefined;
		},
	});
}

/** Takes the question back in Pi. One that can't be stays open there: the call is decided either way. */
async function withdraw(session: SessionId, request: RequestId, context: Context): Promise<void> {
	await chord(
		async (ctx) => (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx),
		context,
	).catch(() => null);
}
