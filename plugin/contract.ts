// Archeon's contract: the guard thing (held by the sessions of the Archeon project, it installs the gate on their tool
// calls) and the gate's server object, which asks the creature on the desktop.
import { admin, bool, method, obj, oneOf, opt, Server, SessionId, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { archeonPlugin } from "./plugin.ts";

/** The guard: while a session holds one, its calls that change something wait for a yes from the desktop. */
export const GuardKind = archeonPlugin.thing("guard", {
	version: 1,
	make: { atLeast: admin },
	state: { on: bool() },
	ticks: { read: { label: messages.message("tickRead"), gives: ["on"], atLeast: viewer } },
});

/** What a question is about: how the desktop draws it. */
export const AskKind = oneOf("command", "change", "event", "send", "desk", "file", "connector", "app");

/** What the gate asks: one tool call, by its id, with what the person reads. */
export const GateCall = obj({
	call: str({ max: 400 }),
	kind: AskKind,
	what: str({ max: 60_000 }),
	tool: str({ max: 200 }),
	serious: bool(),
	why: str({ max: 400 }),
	always: bool(),
});

/** What the desktop talks in. */
export const Lang = oneOf("en", "pl");

/** The gate of session `session`: `check` answers at once or within some seconds (`wait`: ask again). */
export const Gate = archeonPlugin.remote("gate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/**
		 * Tells the desktop what the session does now, for its status. `reads`: the call brings in what others wrote.
		 * Answers what the gate decides by: whether that happened in the last minutes, in any session of his, the
		 * language, whether no tool may run here (`mute`), and the folder Archeon is installed in (`""`: unknown).
		 */
		step: method(
			obj({ step: str({ max: 20 }), label: opt(str({ max: 80 })), reads: bool() }),
			obj({ outside: bool(), lang: Lang, home: str(), mute: bool() }),
		),
		check: method(GateCall, obj({ verdict: oneOf("allow", "deny", "wait") })),
	},
});
