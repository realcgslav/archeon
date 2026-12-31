// On a session's worker: while the session holds a guard, every tool call goes through `decide`, also those a script
// makes in code mode and a subagent's, and one that changes something waits for the desktop's yes. Anything unexpected
// refuses the call.
import { contribute, defineFacet, type JsonValue, type SessionId, withTicks } from "@earendil-works/pi-roam/v1";
import { chord, hook, ToolTask, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate, GuardKind } from "./contract.ts";
import { archeonPlugin } from "./plugin.ts";
import { decide, readsOthers, stepOf } from "./rules.ts";

type JsonObject = { [key: string]: JsonValue };

const WHAT_MAX = 50_000;
const REFUSED =
	"The user said no to this on the desktop. Don't retry it or work around it: ask what they want instead.";

export default defineFacet((host) => {
	contribute(host, archeonPlugin.id("guarding"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const hooks = [gate(session)];
		thingHarness(self, GuardKind, (things) =>
			things.some((held) => withTicks(held.ref, "read") !== undefined) ? { hooks } : {},
		);
	});
});

function gate(session: SessionId) {
	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			const args = call.arguments as Readonly<Record<string, unknown>>;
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
			const run =
				decision.command === undefined
					? undefined
					: { arguments: { ...call.arguments, command: decision.command } as JsonObject };
			if (!decision.ask) return run;
			if (decision.what.length > WHAT_MAX)
				return { block: "Too long to show the user whole: split it into smaller steps." };
			const asked = {
				call: `${api.taskId}:${call.id}`,
				kind: decision.kind,
				tool: call.name,
				what: decision.what,
				why: decision.why.slice(0, 400),
				serious: decision.serious,
				always: decision.always === true,
			};
			for (;;) {
				const { verdict } = await chord(
					async (ctx) => (await ctx.get(Gate, { session })).check(asked, ctx),
					context,
				);
				if (verdict === "allow") return run;
				if (verdict === "deny") return { block: REFUSED };
			}
		},
	});
}
