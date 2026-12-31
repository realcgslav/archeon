// Archeon's contract: the guard thing (held by the sessions of the Archeon project, it installs the gate on their tool
// calls) and the gate's server object, which asks the creature on the desktop.
import {
	admin,
	arr,
	bool,
	method,
	obj,
	oneOf,
	opt,
	Server,
	Session,
	SessionId,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { archeonPlugin } from "./plugin.ts";

/** A tool allowed for good: its MCP server's id in Pi (`""`: none) and its name there; `name` is the server's, to read. */
export const AllowedTool = obj({ server: str({ max: 200 }), tool: str({ max: 200 }), name: str({ max: 200 }) });

/** The guard: while a session holds one, its calls that change something wait for a yes from the desktop. */
export const GuardKind = archeonPlugin
	.thing("guard", {
		version: 1,
		make: { atLeast: admin },
		state: { on: bool() },
		ticks: { read: { label: messages.message("tickRead"), gives: ["on"], atLeast: viewer } },
	})
	.evolve(
		(guard) =>
			guard
				.addState("allowed", arr(AllowedTool))
				.addMethod("allow", AllowedTool, obj({}))
				.addMethod("revoke", AllowedTool, obj({}))
				.addTick("edit", {
					label: messages.message("tickEdit"),
					gives: ["read", "allowed", "allow", "revoke"],
				}),
		// Never the agents: they would allow themselves.
		{ for: { edit: "people" }, atLeast: { edit: admin } },
	);

/** What a question is about: how the desktop draws it. */
export const ASK_KINDS = ["command", "change", "event", "send", "desk", "file", "connector", "app"] as const;
export const AskKind = oneOf(...ASK_KINDS);

/** The longest text a person is asked about; a longer one is refused, as nobody would read it whole. */
export const WHAT_MAX = 50_000;

/** What a person reads before a call runs: `why` the headline, `what` the body, whole. */
const ASKED = { kind: AskKind, what: str({ max: 60_000 }), why: str({ max: 400 }) };

/** One tool call that asks. */
export const GateCall = obj({
	/** The question's id: made of the call's task and everything it would run with. */
	question: str({ min: 1, max: 64 }),
	/** The task that waits for the answer. */
	task: str({ max: 40 }),
	/** The run the call belongs to (a subagent's: the main agent's), `""`: none known. */
	run: str({ max: 40 }),
	...ASKED,
	tool: str({ max: 200 }),
	serious: bool(),
	always: bool(),
	/** What it goes online to; a yes holds for these hosts in this conversation. */
	hosts: arr(str({ max: 255 }), { max: 50 }),
});

/** What the desktop talks in. */
export const Lang = oneOf("en", "pl");

/** The gate of session `session`, on the server. */
export const Gate = archeonPlugin.remote("gate", {
	version: 2,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/**
		 * Tells the desktop what the session does now, for its status. `reads`: the call brings in what others wrote, or
		 * what another conversation holds (`talks`). Answers what the gate decides by: whether that happened in this
		 * conversation before (`outside`), the language, whether no tool may run here (`mute`), and the folder Archeon is installed in (`""`: unknown).
		 */
		step: method(
			obj({ step: str({ max: 20 }), label: opt(str({ max: 80 })), reads: oneOf("yes", "no", "talks") }),
			obj({ outside: bool(), lang: Lang, home: str(), mute: bool() }),
		),
		/** Whether the person said yes to this already; else the desktop shows the question. Asking again changes nothing. */
		ask: method(GateCall, obj({ allowed: bool() })),
		/** The call ended, or was answered elsewhere: its question goes. */
		done: method(obj({ question: str({ max: 64 }) })),
	},
});

/** Where the desktop's answers reach the calls parked on session `session`'s worker. */
export const Answers = archeonPlugin.remote("answers", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/** Wakes the call with the person's answer; `false`: it is over. */
		give: method(obj({ question: str({ max: 64 }), task: str({ max: 40 }), allow: bool() }), bool()),
	},
});

/** The same question in Pi, under the parked call and in the Inbox. */
export const Question = archeonPlugin.request("question", {
	version: 1,
	input: obj(ASKED),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: admin },
	raisedBy: "agents",
	workerRaise: true,
	// The parked call learns the answer itself, so no turn starts for it.
	notice: false,
	title: messages.message("question"),
	describe: ({ why, what }) => (what === "" ? why : `${why}\n\n${what}`),
	waiting: "Waiting for the user's yes",
});
