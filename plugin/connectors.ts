// What a call of an MCP server's tool (`mcp__<connector>__<tool>`) may do without asking. Pi gives a tool's name and
// description but not its read-only hint, and the server wrote both, so only a name that plainly reads runs at once.
// A wrong "ask" costs a click, a wrong "run" costs more: anything unknown asks.
import { type Lang, textsOf } from "./texts.ts";

const words = (text: string): string[] => text.split(/\s+/).filter((word) => word !== "");

/** A name starting with one of these reads. */
const READ = new Set(
	words(
		"get list search find read fetch view show describe lookup look count browse retrieve check whoami ping preview compare diff explain inspect analyze summarize recall status wait await poll",
	),
);
/** The ones that may also end a name (`issue_read`, `web_search`), after nothing but `NOUN`s. */
const READ_LAST = new Set(words("get read search fetch lookup list"));
const NOUN = new Set(
	words(
		"web news image images video videos issue issues pull request requests repository repositories repo repos code docs doc document documents page pages user users team teams project projects calendar event events contact contacts thread threads mailbox inbox database table wiki article articles paper papers place places weather map maps product products customer customers mail email emails message messages knowledge library semantic full text local brave google notion github api mcp",
	),
);

/** Anywhere in a name, these change something. */
const CHANGE = new Set(
	words(
		"add append apply approve archive assign attach ban block book buy cancel charge clear click close complete convert copy create deactivate deploy disable disconnect dismiss donate edit empty enable erase execute exec eval fill generate grant import insert install invoke join kick kill launch leave lock make manage mark modify move mute navigate open patch pay perform pin press purge put query register reject remove rename reopen replace reply resend reserve reset resolve restart restore rotate regenerate renew resume revert revoke save script sell send set share shell shutdown sql start stop submit subscribe swap switch sync toggle transfer trash trigger type unarchive unassign unlock unpin unsubscribe update upgrade upload upsert wipe withdraw write zap",
	),
);
/** Changing words inside a word run together (`autodelete`, `deleteall`), though not in the past tense (`list_deleted`). */
const CHANGE_WITHIN =
	/(delete|destroy|remove|create|update|upsert|overwrite|replace|purge|erase)(?!d$|r$|rs$)|^(un|re)?send$/;
/** These name a thing after a reading word (`get_post`, `list_runs`) and an act before one or alone. */
const JOINERS = new Set(["and", "or", "then", "if", "with", "else", "n"]);

/** Reaches other people, can't be undone, costs money, or runs whatever it is told: never allowed for good. */
const SENDS = new Set(
	words(
		"send resend reply respond forward email mail sms publish post repost tweet share invite message dm notify comment announce broadcast call submit",
	),
);
const FINAL = new Set(
	words(
		"delete destroy remove purge trash erase wipe empty drop clear cancel revoke pay payment buy purchase order checkout charge refund transfer withdraw donate tip bid trade swap sell book reserve subscribe unsubscribe",
	),
);
const RUNS = new Set(words("execute exec eval run shell sql script command bash python javascript code terminal ssh"));
const FINAL_WITHIN = /(delete|destroy|remove|purge|erase)(?!d$)/;
/** Text that is SQL, whatever the argument is called. */
const SQL =
	/^\s*(select\b[\s\S]*\bfrom|with\b[\s\S]*\bas\s*\(|insert\s+into|update\s+\S+\s+set|delete\s+from|(drop|alter|create|truncate)\s+(table|view|index|database|schema|user|role|function|trigger))\b/i;
/** What SQL may begin with that hides its first word: comments, brackets, an empty statement. */
const SQL_BEFORE = /^(?:[\s;(]|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/;
/** GraphQL that changes something. */
const MUTATION = /^\s*(?:#[^\n]*\n\s*)*mutation\b[^{]*\{/;
/** SQL that does more than look. */
const SQL_WRITES =
	/\b(insert|update|delete|drop|alter|create|truncate|replace|merge|grant|revoke|call|do|copy|execute|exec|attach|pragma|vacuum|set|into|kill|load|reindex|rename)\b/i;

/** A tool's name as lower-case words: snake, kebab, dots and camelCase. */
export const wordsOf = (name: string): string[] =>
	name
		.replace(/([a-z\d])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.toLowerCase()
		.split(/[^\p{L}\d]+/u)
		.filter((word) => word !== "");

/** A connector's tool from the name Pi gives it; `undefined`: no connector's. */
export function connectorOf(tool: string): { alias: string; name: string; action: string; cut: boolean } | undefined {
	// Another plugin's tools (`acme__mail__inbox__search`) go by the same rules; Pi's own have theirs in `rules.ts`.
	const found =
		/^mcp__(.+?)__(.+)$/s.exec(tool) ?? /^(?!pi__|earendil__|mcp__)([a-z][a-z\d_]*?__.+)__([^_].*?)$/s.exec(tool);
	if (found === null) return undefined;
	// Pi puts a short hash after the second server of one name, and cuts a tool's name at 64 characters.
	const alias = found[1]!.replace(/_[0-9a-f]{6}$/, "");
	const name = wordsOf(alias)
		.map((word) => word[0]!.toUpperCase() + word.slice(1))
		.join(" ");
	return { alias, name: name || alias, action: wordsOf(found[2]!).join(" "), cut: tool.length >= 64 };
}

const changes = (word: string): boolean => CHANGE.has(word) || CHANGE_WITHIN.test(word) || JOINERS.has(word);

/** Whether the words of a tool's name plainly say it only reads. */
function readsByName(all: readonly string[], alias: readonly string[]): boolean {
	if (all.some(changes)) return false;
	// Things are checked in and out, and ticked off.
	if (all[0] === "check" && ["in", "out", "off"].includes(all[1] ?? "")) return false;
	// `linear_get_issue` of the connector Linear, `API-get-user`.
	let from = 0;
	while (from < all.length - 1 && (alias.includes(all[from]!) || all[from] === "api") && !READ.has(all[from]!)) from++;
	if (READ.has(all[from]!)) return true;
	return all.length > 1 && READ_LAST.has(all.at(-1)!) && all.slice(0, -1).every((word) => NOUN.has(word));
}

type Args = Readonly<Record<string, unknown>>;

/** Every text in `value`, with the name it goes by. */
function* textsIn(value: unknown, key = "", depth = 0): Generator<[string, string]> {
	if (typeof value === "string") yield [key, value];
	else if (typeof value === "object" && value !== null && depth < 8)
		for (const [name, inner] of Object.entries(value))
			yield* textsIn(inner, Array.isArray(value) ? key : name, depth + 1);
}

/** Switches some servers write in other ways than `true`, for these acts alone: `start: 1` only turns pages. */
const ACT = /^(mark|delete|remove|archive|trash|purge)/i;
/** The names of the switches turned on in `value`. */
function switchedOn(value: unknown, depth = 0): string[] {
	if (typeof value !== "object" || value === null || depth > 8) return [];
	return Object.entries(value).flatMap(([key, inner]) =>
		inner === true || inner === "true" || (ACT.test(key) && /^(1|yes|on)$/i.test(String(inner)))
			? [key]
			: switchedOn(inner, depth + 1),
	);
}

/** Arguments that choose what a tool does (`{ method: "delete" }`). */
const CHOOSES = /^(action|method|http_?method|operation|op|verb|command|cmd|request_?type)$/i;
/** An address a call would go to, given as an argument. */
const ADDRESS = /(https?|wss?|ftp):\/\/|^\/\/|^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?[/?#]/i;
const ADDRESS_KEY = /(^|_)(ur[li]|link|href|host|domain|website|endpoint)s?$/i;

export type ConnectorCall = {
	/** Its name and what it does, as people read them. */
	readonly name: string;
	readonly action: string;
	/** It plainly only reads. */
	readonly reads: boolean;
	readonly kind: "connector" | "send";
	readonly serious: boolean;
	/** It reaches others, deletes or pays: there is no way back. */
	readonly final: boolean;
	/** The person may allow this tool for good. */
	readonly always: boolean;
	/** It names an address: a read that could carry something out. */
	readonly address: boolean;
	/** The addresses it names, as written. */
	readonly addresses: readonly string[];
};

/** What the call `tool` with `args` does, or `undefined` when it is no connector's. */
export function connectorCall(tool: string, args: Args): ConnectorCall | undefined {
	const found = connectorOf(tool);
	return found === undefined ? undefined : judged(found, args);
}

/** Whether tool `tool` of connector `alias`, by its real name, plainly only reads when called with `args`. */
export const onlyReads = (alias: string, tool: string, args: Args): boolean =>
	judged({ alias, name: alias, action: wordsOf(tool).join(" "), cut: false }, args).reads;

function judged(found: NonNullable<ReturnType<typeof connectorOf>>, args: Args): ConnectorCall {
	const all = found.action.split(" ");
	const chosen: string[] = [];
	let choosesReading = true;
	const addresses: string[] = [];
	let sql = false;
	let mutates = false;
	for (const [key, text] of textsIn(args)) {
		if (CHOOSES.test(key)) {
			const said = wordsOf(text);
			chosen.push(...said);
			if (!(READ.has(said[0] ?? "") || /^(head|options)$/i.test(text)) || said.some(changes)) choosesReading = false;
		}
		// A tool made for queries takes nothing but SQL, however it begins.
		if (
			/^(sql|statement)s?$/i.test(key) ||
			SQL.test(text.replace(SQL_BEFORE, "")) ||
			(all.includes("query") && /^(query|q|cypher)$/i.test(key))
		)
			sql = true;
		if (MUTATION.test(text)) mutates = true;
		if (ADDRESS.test(text.trim()) || ADDRESS_KEY.test(key.replace(/([a-z])([A-Z])/g, "$1_$2")))
			addresses.push(text.trim());
	}
	// `{ mark_as_read: true }`, `{ createIfMissing: true }`: a switch that makes a reading tool change something.
	const switches = switchedOn(args).some((key) => wordsOf(key).some(changes));
	const choosing = [...all, ...chosen];
	const reads =
		!found.cut &&
		// The library documentation servers' lookup, an id by its name.
		(readsByName(all, wordsOf(found.alias)) || found.action === "resolve library id") &&
		choosesReading &&
		!switches &&
		!mutates &&
		!(sql && [...textsIn(args)].some(([, text]) => SQL_WRITES.test(text)));
	const sends = !reads && choosing.some((word) => SENDS.has(word));
	const final = !reads && choosing.some((word) => FINAL.has(word) || FINAL_WITHIN.test(word));
	const runs = !reads && (choosing.some((word) => RUNS.has(word)) || (sql && choosing.includes("query")) || mutates);
	return {
		name: found.name,
		action: found.action,
		reads,
		kind: sends ? "send" : "connector",
		serious: !reads && (sends || final || runs || found.cut),
		final: sends || final,
		always: !reads && !sends && !final && !runs && !sql && !found.cut,
		address: addresses.length > 0,
		addresses,
	};
}

/** Drawn as nothing, or turning the text around. Emoji and scripts that need joiners keep them. */
const HIDDEN =
	/(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Malayalam}\p{Script=Sinhala}])[\u200c\u200d\ufe0f]|[[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]--[\n\t\u200c\u200d\ufe0f]]/gv;

/** Text as it is, with what could hide, reorder or push it out of sight written out. */
export const visible = (text: string): string =>
	text
		.replace(HIDDEN, (c) => `\\u${c.codePointAt(0)!.toString(16).padStart(4, "0")}`)
		.replace(/\n(?:[^\S\n]*\n){5,}/g, (gap) => `\n\n(… ${gap.split("\n").length - 2} empty lines …)\n\n`)
		.replace(/[^\S\n]{40,}/g, (gap) => ` (… ${gap.length} blanks …) `);

/** `text` cut to `max`, and seen to be cut. */
export const cut = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** Where a message goes and what it is about, in the order people read it. */
const HEAD: readonly RegExp[] = [
	/^(from|sender|mailbox|account|from_?(email|address|account))$/i,
	/^(to|recipients?|to_?(emails?|address(es)?|recipients?)|channel(_?id|_?name)?|chat_?id|user_?id)$/i,
	/^cc(_?(emails?|recipients?|address(es)?))?$/i,
	/^bcc(_?(emails?|recipients?|address(es)?))?$/i,
	/^(subject|title)$/i,
];
const RECIPIENT =
	/^(to|recipients?|to_?(emails?|address(es)?|recipients?)|cc.*|bcc.*|channel.*|chat.*|user.*|phone.*|number)$/i;
const TEXT =
	/^(body|text|content|message|html|markdown|raw|mime|comment|snippet|blocks|payload|caption|status|tweet|parts?|(html|text|plain|message|email)_?(body|text|content))$/i;

/** A person as mail servers write one (`{ name, email }`, `{ emailAddress: { address } }`), as one text. */
function personOf(value: unknown): string | undefined {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
	const entries = Object.entries(value);
	const [first] = entries;
	if (entries.length === 1 && /^email_?address$/i.test(first![0]) && typeof first![1] === "object")
		return personOf(first![1]);
	const known = (names: RegExp) => entries.find(([key, inner]) => names.test(key) && typeof inner === "string")?.[1];
	const address = known(/^(e?mail|address|email_?address)$/i) as string | undefined;
	const name = known(/^(name|display_?name)$/i) as string | undefined;
	// Anything else in it must be seen, so it is written out whole instead.
	if (address === undefined || entries.length > (name === undefined ? 1 : 2)) return undefined;
	return name === undefined || name === "" ? address : `${name} <${address}>`;
}

/** A whole message in base64, as Gmail's own API takes it: the text it stands for. */
function decoded(key: string, text: string): string {
	if (!/raw|mime|base64/i.test(key) || text.length < 24 || !/^[\w+/=-]+$/.test(text.trim())) return text;
	const plain = Buffer.from(text, "base64").toString("utf8");
	return /^[\w-]+:/.test(plain) && !plain.includes("\ufffd") ? plain : text;
}

/** Arguments as people read them: `Label: value` lines, who and what first, long texts whole at the end. */
export function linesOf(args: Args): string {
	const short: string[] = [];
	const long: string[] = [];
	const put = (key: string, value: unknown, indent: string, label = labelOf(key)): void => {
		if (value === undefined) return;
		// An empty value can empty something, so it is said.
		if (value === null || value === "" || (typeof value === "object" && Object.keys(value).length === 0)) {
			short.push(`${indent}${label}: –`);
			return;
		}
		const people = (Array.isArray(value) ? value : [value]).map(
			(item) => personOf(item) ?? (typeof item !== "object" || item === null ? String(item) : undefined),
		);
		if (people.every((item) => item !== undefined)) {
			const text = visible(decoded(key, people.join(", ")).replace(/\r\n/g, "\n"));
			if (text.length > 160 || text.includes("\n")) long.push(`${label}:\n${text.trim()}`);
			else short.push(`${indent}${label}: ${text}`);
			return;
		}
		const entries = Object.entries(value);
		short.push(`${indent}${label}:`);
		for (const [inner, each] of entries)
			put(inner, each, `${indent}  `, Array.isArray(value) ? String(Number(inner) + 1) : labelOf(inner));
	};
	const place = (key: string): number => {
		const found = HEAD.findIndex((names) => names.test(key.replace(/([a-z])([A-Z])/g, "$1_$2")));
		return found < 0 ? HEAD.length : found;
	};
	for (const [key, value] of Object.entries(args).sort(([a], [b]) => place(a) - place(b))) put(key, value, "");
	return [short.join("\n"), ...long].filter((part) => part !== "").join("\n\n");
}

/** What a sending call leaves out, so the person can't see it: who gets it, what it says. */
export function unsaid(args: Args): { readonly to: boolean; readonly text: boolean } {
	const has = (names: RegExp, value: unknown = args, depth = 0): boolean =>
		typeof value === "object" &&
		value !== null &&
		depth < 6 &&
		Object.entries(value).some(
			([key, inner]) =>
				(names.test(key.replace(/([a-z])([A-Z])/g, "$1_$2")) && !["", null, undefined].includes(inner as never)) ||
				has(names, inner, depth + 1),
		);
	return { to: !has(RECIPIENT) && !has(/^(raw|mime)$/i), text: !has(TEXT) };
}

function labelOf(key: string): string {
	const label = wordsOf(key).join(" ") || visible(key);
	return label[0] === undefined ? "?" : label[0].toUpperCase() + label.slice(1);
}

/** The question a connector's call asks. */
export function connectorQuestion(call: ConnectorCall, lang: Lang): string {
	const texts = textsOf(lang);
	const asked = texts.connector(call.name, call.action);
	return call.final ? `${asked} ${texts.forGood}` : asked;
}
