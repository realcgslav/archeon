// The guard on the server: the thing the project holds, with the tools allowed for good, and the gate its sessions'
// workers ask (`worker.ts`).
import { allow, arr, constant, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { type Allowed, allowedAt, sameTool, toolNamed } from "./allowed.ts";
import { AllowedTool, Gate, GuardKind } from "./contract.ts";
import type { Desk } from "./desk.ts";
import { archeonPlugin } from "./plugin.ts";
import { guardThere, homeOf, urlOf } from "./project.ts";

const AllowedTools = archeonPlugin.thingValue(GuardKind, "allowed-tools", {
	version: 1,
	schema: arr(AllowedTool),
	empty: [],
});
const ALLOWED_MAX = 200;

export function serveGuard(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, GuardKind, {
		values: [AllowedTools],
		implement: ({ thing, self }) => {
			const allowed = AllowedTools.at(self, thing);
			const without = (now: readonly Allowed[], tool: Allowed) => now.filter((one) => !sameTool(one, tool));
			return {
				on: () => constant(true),
				allowed: () => allowed.value,
				allow: async (tool, ctx) => {
					await allowed.update((now) => [...without(now, tool), tool].slice(-ALLOWED_MAX), ctx);
					return {};
				},
				revoke: async (tool, ctx) => {
					await allowed.update((now) => without(now, tool), ctx);
					return {};
				},
			};
		},
	});
}

export function serveGate(host: FacetHost<PiRoamPrincipal>, { asks, events, lang, news, outside, runs }: Desk): void {
	host.serve(
		Gate,
		({ session }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				step: async ({ step, label, reads }) => {
					// A conversation that judges news has no tools; should one come back, it doesn't run.
					if (news.judges(session)) return { outside: true, lang: lang(), home: "", mute: true };
					if (runs.follows(session))
						events.tell({ type: "step", step, ...(label === undefined ? {} : { label }) });
					const before = outside.has(session);
					if (reads === "yes" || (reads === "talks" && outside.elsewhere(session))) outside.came(session);
					return { outside: before, lang: lang(), home: homeOf(runtime.value), mute: false };
				},
				ask: async (call, ctx) => {
					let known: Allowed = { server: "", tool: call.tool, name: "" };
					let forGood = false;
					if (call.always)
						await runtime.value.host.root(async (root) => {
							const at = await guardThere(runtime.value, root);
							known = await toolNamed(call.tool, at.workspace, root);
							forGood = (await allowedAt(at, root)).some((one) => sameTool(one, known));
						}, ctx);
					const ask = { ...call, known, session, url: urlOf(runtime.value, session) };
					return { allowed: asks.ask(ask, forGood) };
				},
				done: async ({ question }) => {
					asks.drop(question);
					return null;
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("archeon: the session's own worker only"),
				),
		},
	);
}
