// Watchers: how to tell news in a connector's answers. A watcher is a small recipe (JSON, checked here): which reading
// tool to call, and where the items and their sender, subject and text are in its answer. This file only reads recipes
// and answers; `news.ts` runs them. Answers hold what strangers wrote, so nothing here runs a pattern a recipe or an
// answer brings (no regular expressions from outside), and every text is cut.
import { onlyReads, wordsOf } from "./connectors.ts";

/** Pi gives up on an MCP call after 30 s. */
export const WAIT_S = 22;
const MINUTES_MIN = 3;
const SEEN_MAX = 1_000;
const ANSWER_MAX = 4_000_000;
const ITEMS_MAX = 100;

type Json = unknown;
type Fields = { readonly from?: string; readonly subject?: string; readonly text?: string; readonly date?: string };

export type Recipe = {
	/** The connector's name in Pi, and the server's id there: another server given that name later isn't asked. */
	readonly connector: string;
	readonly server?: string;
	readonly tool: string;
	readonly arguments: Readonly<Record<string, Json>>;
	/** `wait`: the tool holds the call until something arrives. `check`: asked every `minutes`. */
	readonly mode: "wait" | "check";
	readonly minutes?: number;
	/** The argument saying how many seconds to wait. */
	readonly seconds?: string;
	/** The argument that takes up where the last answer ended, and where the answer says that. */
	readonly cursor?: { readonly argument: string; readonly path?: string; readonly line?: string };
	/** `list` and paths into each item for a JSON answer, or a `line` such as `[{id}] {date} | {from} | {subject}`. */
	readonly items: Fields & {
		readonly list?: string;
		readonly id?: string;
		readonly labels?: string;
		readonly line?: string;
	};
	/** A second tool that reads one item by its id. */
	readonly read?: Fields & {
		readonly tool: string;
		readonly argument: string;
		readonly arguments?: Readonly<Record<string, Json>>;
	};
	/** Which end of the list new items come at. */
	readonly order?: "newest" | "oldest";
	/** Items carrying one of these labels, or lines containing one, aren't worth a look. */
	readonly skip?: readonly string[];
};

export type Item = {
	readonly id: string;
	readonly from: string;
	readonly subject: string;
	readonly text: string;
	readonly date: string;
};

const NAME = /^[\w.-]{1,128}$/;
export const WATCHER_NAME = /^[a-z\d][a-z\d-]{0,39}$/;
/** A watcher's file name from its connector's name. */
export const watcherName = (connector: string): string =>
	wordsOf(connector.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""))
		.join("-")
		.replace(/[^a-z\d-]/g, "")
		.slice(0, 40)
		.replace(/^-+|-+$/g, "") || "news";

const isObject = (value: Json): value is Record<string, Json> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** `value` as a recipe, or what is wrong with it, in words he can act on. */
export function recipeOf(value: Json): Recipe | string {
	if (!isObject(value)) return "the recipe must be a JSON object";
	const known = "connector server tool arguments mode minutes seconds cursor items read order skip".split(" ");
	const more = (part: Json, names: string): string | undefined =>
		isObject(part) ? Object.keys(part).find((key) => !names.split(" ").includes(key)) : undefined;
	const extra =
		more(value, known.join(" ")) ??
		more(value.items, "list id from subject text date labels line") ??
		more(value.cursor, "argument path line") ??
		more(value.read, "tool argument arguments from subject text date");
	if (extra !== undefined) return `unknown field "${extra.slice(0, 40)}"; known: ${known.join(", ")}`;
	const {
		connector,
		server,
		tool,
		arguments: given = {},
		mode,
		minutes,
		seconds,
		cursor,
		items,
		read,
		order,
		skip,
	} = value;
	if (typeof connector !== "string" || connector === "" || connector.length > 200) return "connector: its name in Pi";
	if (server !== undefined && (typeof server !== "string" || server.length > 100)) return "server: leave it out";
	if (typeof tool !== "string" || !NAME.test(tool)) return "tool: the tool's own name, without mcp__…";
	if (!isObject(given) || JSON.stringify(given).length > 4_000) return "arguments: a small object";
	if (!onlyReads(connector, tool, given)) return `${tool} doesn't plainly only read, so it can't be watched`;
	if (mode !== "wait" && mode !== "check") return 'mode: "wait" or "check"';
	if (mode === "check" && !(typeof minutes === "number" && minutes >= MINUTES_MIN && minutes <= 1440))
		return `minutes: ${MINUTES_MIN} to 1440`;
	if (seconds !== undefined && !(typeof seconds === "string" && NAME.test(seconds)))
		return "seconds: the name of the argument";
	if (cursor !== undefined) {
		if (!isObject(cursor) || typeof cursor.argument !== "string" || !NAME.test(cursor.argument))
			return "cursor: { argument, path } or { argument, line }";
		if (pathOf(cursor.path) === undefined && !(typeof cursor.line === "string" && cursor.line.includes("{cursor}")))
			return 'cursor: a path into the answer, or a line such as "Cursor: {cursor}"';
	}
	if (!isObject(items)) return "items: where the news is in the answer";
	if (items.line !== undefined) {
		if (typeof items.line !== "string" || templateOf(items.line) === undefined)
			return 'items.line: such as "[{id}] {date} | {from} | {subject}", with text between the fields';
	} else if (pathOf(items.list ?? "") === undefined || pathOf(items.id) === undefined)
		return "items: list and id, paths into the answer (or line)";
	const paths = (from: Record<string, Json>, names: string) =>
		names.split(" ").find((name) => from[name] !== undefined && pathOf(from[name]) === undefined);
	const wrong = items.line === undefined ? paths(items, "from subject text date labels") : undefined;
	if (wrong !== undefined) return `items.${wrong}: a path such as "sender.email"`;
	if (read !== undefined) {
		if (!isObject(read) || typeof read.tool !== "string" || !NAME.test(read.tool)) return "read: { tool, argument }";
		if (typeof read.argument !== "string" || !NAME.test(read.argument)) return "read.argument: the id's argument";
		if (read.arguments !== undefined && !isObject(read.arguments)) return "read.arguments: an object";
		if (!onlyReads(connector, read.tool, { ...(read.arguments as object), [read.argument]: "x" }))
			return `${read.tool} doesn't plainly only read`;
		const bad = paths(read, "from subject text date");
		if (bad !== undefined) return `read.${bad}: a path into its answer`;
	}
	if (order !== undefined && order !== "newest" && order !== "oldest") return 'order: "newest" or "oldest" first';
	if (
		skip !== undefined &&
		!(Array.isArray(skip) && skip.length <= 30 && skip.every((word) => typeof word === "string" && word !== ""))
	)
		return "skip: a list of labels";
	return value as Recipe;
}

/** `a.b[Name].c` as its steps: `[Name]` is the element whose `name` is that, as mail headers are listed. */
function pathOf(path: Json): string[] | undefined {
	if (path === "") return [];
	if (typeof path !== "string" || path.length > 200) return undefined;
	const steps = path.match(/\[[^\]]{1,60}\]|[^.[\]]{1,80}/g) ?? [];
	return steps.length > 0 && steps.length <= 12 && steps.join("").length >= path.replaceAll(".", "").length
		? steps
		: undefined;
}

function at(value: Json, path: string | undefined): Json {
	const steps = pathOf(path);
	if (steps === undefined) return undefined;
	let now = value;
	for (const step of steps) {
		if (step.startsWith("[")) {
			const name = step.slice(1, -1).toLowerCase();
			if (!Array.isArray(now)) return undefined;
			const found = now.find((each) => isObject(each) && String(each.name ?? each.key ?? "").toLowerCase() === name);
			now = isObject(found) ? found.value : undefined;
		} else if (typeof now === "object" && now !== null && Object.hasOwn(now, step))
			now = (now as Record<string, Json>)[step];
		else return undefined;
	}
	return now;
}

/** `[{id}] {date} | {from}` as texts and fields in turn; `undefined`: two fields touch, or there is no id. */
function templateOf(line: string): string[] | undefined {
	if (line.length > 300) return undefined;
	const parts = line.split(/\{(id|from|subject|date|text|cursor|_)\}/);
	const touching = parts.some((part, i) => i % 2 === 0 && i > 0 && i < parts.length - 1 && part === "");
	return parts.length < 3 || touching || !(line.includes("{id}") || line.includes("{cursor}")) ? undefined : parts;
}

/** `line` taken apart by `template`, left to right, so it takes no longer than the line is; the last field takes the rest. */
export function matched(line: string, template: string): Record<string, string> | undefined {
	const parts = templateOf(template);
	if (parts === undefined || !line.startsWith(parts[0]!)) return undefined;
	const found: Record<string, string> = {};
	let from = parts[0]!.length;
	for (let i = 1; i < parts.length; i += 2) {
		const after = parts[i + 1]!;
		const end = after === "" ? line.length : line.indexOf(after, from);
		if (end < 0) return undefined;
		found[parts[i]!] = line.slice(from, end).trim();
		from = end + after.length;
	}
	return found;
}

/** A text from outside as plain words: no markup, nothing invisible, cut. */
export function plainText(text: string, max: number): string {
	let cut = text.slice(0, 40_000);
	if (/<(html|body|div|p|br|table|span|style)\b/i.test(cut))
		cut = cut
			.replace(/<(style|script|head|title)\b[^<>]*>[^<]*/gi, " ")
			.replace(/<(br|\/p|\/div|\/tr|\/li)\b[^<>]*>/gi, "\n")
			.replace(/<[^<>]*>/g, " ")
			.replace(/&nbsp;/g, " ")
			.replace(/&amp;/g, "&");
	return cut
		.replace(/[[\p{Cc}\p{Cf}\u2028\u2029]--[\n\t]]/gv, "")
		.replace(/</g, "‹")
		.replace(/>/g, "›")
		.replace(/[ \t\u00a0]+/g, " ")
		.replace(/ ?\n[ \n]*\n/g, "\n\n")
		.trim()
		.slice(0, max);
}

/** One value as text: a person's name and address, a list of them, a number. */
function said(value: Json, depth = 0): string {
	if (typeof value === "string" || typeof value === "number") return String(value);
	if (depth > 3) return "";
	if (Array.isArray(value))
		return value
			.slice(0, 5)
			.map((each) => said(each, depth + 1))
			.filter(Boolean)
			.join(", ");
	if (!isObject(value)) return "";
	if (value.emailAddress !== undefined) return said(value.emailAddress, depth + 1);
	const name = value.name ?? value.displayName ?? value.login ?? value.username;
	const address = value.email ?? value.address;
	if (typeof name === "string" && typeof address === "string") return name === "" ? address : `${name} <${address}>`;
	return said(name ?? address ?? value.content ?? value.text ?? value.plain, depth + 1);
}

/** A tool's answer: its text, and its data when it has any. */
export type Answer = { readonly failed: boolean; readonly text: string; readonly data?: Json };

export function answerOf(value: Json): Answer {
	if (!isObject(value)) return { failed: true, text: "" };
	const text = Array.isArray(value.content)
		? value.content
				.map((part) => (isObject(part) && typeof part.text === "string" ? part.text : ""))
				.join("\n")
				.slice(0, ANSWER_MAX)
		: "";
	const failed = value.isError === true;
	if (typeof value.structuredContent === "object" && value.structuredContent !== null)
		return { failed, text, data: value.structuredContent };
	if (/^\s*[[{]/.test(text))
		try {
			return { failed, text, data: JSON.parse(text) };
		} catch {
			// Text that only looks like JSON.
		}
	return { failed, text };
}

/** The news in an answer, in its order. */
export function itemsOf(recipe: Recipe, answer: Answer): Item[] {
	const { items, skip = [] } = recipe;
	const make = (id: string, from: string, subject: string, text: string, date: string): Item[] =>
		id === "" || id.length > 500
			? []
			: [
					{
						id,
						from: plainText(from, 120).replace(/\n/g, " "),
						subject: plainText(subject, 200).replace(/\n/g, " "),
						text: plainText(text, 1_500),
						date: date.slice(0, 60),
					},
				];
	const skips = skip.map((word) => word.toLowerCase());
	if (items.line !== undefined)
		return answer.text
			.split("\n", 5_000)
			.filter((line) => !skips.some((word) => line.toLowerCase().includes(word)))
			.map((line) => matched(line.trim().slice(0, 4_000), items.line!))
			.filter((found) => found !== undefined)
			.flatMap(({ id = "", from = "", subject = "", text = "", date = "" }) => make(id, from, subject, text, date))
			.slice(0, ITEMS_MAX);
	const list = at(answer.data, items.list ?? "");
	if (!Array.isArray(list)) return [];
	return list
		.slice(0, ITEMS_MAX)
		.filter((each) => {
			const labels = items.labels === undefined ? [] : at(each, items.labels);
			return !(Array.isArray(labels) ? labels : [labels]).some((label) => skips.includes(said(label).toLowerCase()));
		})
		.flatMap((each) =>
			make(
				said(at(each, items.id)),
				said(at(each, items.from)),
				said(at(each, items.subject)),
				said(at(each, items.text)),
				said(at(each, items.date)),
			),
		);
}

/** `item` with what the second tool said about it. */
export function withRead(recipe: Recipe, item: Item, answer: Answer): Item {
	const { read } = recipe;
	if (read === undefined || answer.failed) return item;
	const take = (path: string | undefined, max: number) =>
		path === undefined ? "" : plainText(said(at(answer.data, path)), max);
	return {
		...item,
		from: item.from || take(read.from, 120).replace(/\n/g, " "),
		subject: item.subject || take(read.subject, 200).replace(/\n/g, " "),
		text: (read.text === undefined ? plainText(answer.text, 1_500) : take(read.text, 1_500)) || item.text,
		date: item.date || take(read.date, 60),
	};
}

/** Where the next call takes up; `undefined`: the answer doesn't say. */
export function cursorIn(recipe: Recipe, answer: Answer): string | undefined {
	const { cursor } = recipe;
	if (cursor === undefined) return undefined;
	const found =
		cursor.line === undefined
			? said(at(answer.data, cursor.path))
			: answer.text
					.split("\n")
					.map((line) => matched(line.trim(), cursor.line!)?.cursor)
					.find((each) => each !== undefined);
	return found === undefined || found === "" || found.length > 4_000 ? undefined : found;
}

/** What is kept between looks. */
export type Kept = {
	readonly seen?: readonly string[];
	/** The latest date of anything seen, as time. */
	readonly latest?: number;
	readonly cursor?: string;
	/** When it was last asked. */
	readonly at?: number;
	readonly problem?: string;
};

const DAY = 24 * 3600_000;

/** A date as servers write one: ISO, RFC 2822, or seconds or milliseconds since 1970. */
function timeOf(date: string): number | undefined {
	const number = /^\d{10}(\d{3})?$/.test(date) ? Number(date) * (date.length === 10 ? 1000 : 1) : Date.parse(date);
	return Number.isFinite(number) && number <= Date.now() + DAY ? number : undefined;
}

/**
 * What of `items` is new since `kept`, and what to keep. The first look only remembers. A list of the latest or unread
 * items shows old ones again once newer ones are gone from it, so one never seen counts only when it isn't clearly
 * older than what was seen: by its date, or without dates by its place behind something seen.
 */
export function newsIn(recipe: Recipe, kept: Kept, items: readonly Item[]): { news: Item[]; kept: Kept } {
	const seen = new Set(kept.seen);
	const first = kept.seen === undefined;
	const inOrder = recipe.order === "oldest" ? [...items].reverse() : items;
	const news: Item[] = [];
	let behind = false;
	let latest = kept.latest ?? 0;
	for (const item of inOrder) {
		const time = timeOf(item.date);
		if (seen.has(item.id)) behind = true;
		else if (!first && (time === undefined || kept.latest === undefined ? !behind : time > kept.latest - DAY))
			news.push(item);
		latest = Math.max(latest, time ?? 0);
		seen.delete(item.id);
		seen.add(item.id);
	}
	return {
		news: news.reverse(),
		kept: { ...kept, seen: [...seen].slice(-SEEN_MAX), ...(latest > 0 ? { latest } : {}) },
	};
}

/** A tool as the connector lists it. */
export type Listed = { readonly name: string; readonly description: string; readonly schema: Json };

const MAIL = /^(e?mails?|messages?|inbox|threads?|mailbox|gmail|conversations?)$/;
const properties = (schema: Json): Record<string, Json> =>
	isObject(schema) && isObject(schema.properties) ? schema.properties : {};
const required = (schema: Json): string[] =>
	isObject(schema) && Array.isArray(schema.required) ? schema.required.filter((name) => typeof name === "string") : [];
const named = (schema: Json, names: RegExp): string | undefined =>
	Object.keys(properties(schema)).find((name) => names.test(name));

type Guess = Pick<Recipe, "tool" | "arguments" | "mode" | "minutes" | "seconds" | "cursor">;

/** The tool of `tools` to watch by, with its arguments, by what tools are commonly called; without `items` yet. */
export function guessed(connector: string, tools: readonly Listed[]): Guess | undefined {
	const candidates = tools.flatMap((tool): (Guess & { score: number })[] => {
		const words = wordsOf(tool.name);
		const aboutMail = words.some((word) => MAIL.test(word));
		const waits = words.some((word) => word === "wait" || word === "poll") ? 20 : 0;
		const lists = words.some((word) => /^(search|list|find|query|get|fetch|read|unread|recent)$/.test(word)) ? 4 : 0;
		if (waits + lists === 0 || (!aboutMail && waits === 0)) return [];
		const { schema } = tool;
		const args: Record<string, Json> = {};
		const query = named(schema, /^(q|query|search|search_?query|filter)$/i);
		const gmail = /gmail|google/i.test(`${connector} ${tool.name} ${tool.description}`);
		if (query !== undefined && waits === 0) {
			// Only a server that says it takes Gmail's words gets them.
			if (gmail || /in:inbox|is:unread/.test(`${tool.description} ${JSON.stringify(properties(schema)[query])}`))
				args[query] = "in:inbox is:unread";
			else if (required(schema).includes(query)) return [];
		}
		const unread = named(schema, /^(unread(_?only)?|unseen|only_?unread|is_?unread)$/i);
		if (unread !== undefined) args[unread] = true;
		const most = named(schema, /^(max_?results|limit|page_?size|count|top|per_?page|n)$/i);
		if (most !== undefined && waits === 0) args[most] = 20;
		const seconds = named(schema, /^(seconds|timeout|timeout_?s(econds)?|wait_?seconds|max_?wait|wait)$/i);
		const cursor = named(schema, /^(cursor|since(_?token|_?id)?|after|sync_?token|history_?id|last_?id)$/i);
		const filled = new Set([...Object.keys(args), ...(waits > 0 ? [seconds, cursor] : [])]);
		if (required(schema).some((name) => !filled.has(name)) || !onlyReads(connector, tool.name, args)) return [];
		// One item's reader isn't a list.
		const one =
			words.some((word) => /^(message|email|mail|thread)$/.test(word)) && /^(get|read|fetch)$/.test(words[0]!);
		const score =
			waits +
			lists +
			(aboutMail ? 3 : 0) +
			(query === undefined ? 0 : 2) -
			(one && waits === 0 ? 6 : 0) +
			(words.includes("inbox") ? 1 : 0);
		const { name } = tool;
		return waits > 0
			? [
					{
						score,
						tool: name,
						arguments: args,
						mode: "wait" as const,
						...(seconds === undefined ? {} : { seconds }),
						...(cursor === undefined ? {} : { cursor: { argument: cursor, path: "cursor" } }),
					},
				]
			: [{ score, tool: name, arguments: args, mode: "check" as const, minutes: 5 }];
	});
	const [best] = candidates.sort((a, b) => b.score - a.score || a.tool.length - b.tool.length);
	if (best === undefined || best.score <= 0) return undefined;
	const { score: _score, ...recipe } = best;
	return recipe;
}

/** The tool that reads one item by its id, and the argument that takes it. */
export function readerOf(connector: string, tools: readonly Listed[]): Recipe["read"] | undefined {
	const [found] = tools
		.flatMap(({ name, schema }) => {
			const words = wordsOf(name);
			if (!/^(get|read|fetch)$/.test(words.find((word) => !wordsOf(connector).includes(word)) ?? "")) return [];
			if (!words.some((word) => /^(message|email|mail|thread)$/.test(word))) return [];
			const argument = named(schema, /^(message_?id|email_?id|mail_?id|id|uid)$/i) ?? named(schema, /^thread_?id$/i);
			if (argument === undefined || required(schema).some((other) => other !== argument)) return [];
			return onlyReads(connector, name, { [argument]: "x" }) ? [{ tool: name, argument }] : [];
		})
		.sort((a, b) => Number(/thread/i.test(a.tool)) - Number(/thread/i.test(b.tool)));
	return found;
}

const KEYS: Readonly<Record<"id" | "from" | "subject" | "text" | "date" | "labels", RegExp>> = {
	id: /^(id|uid|message_?id|email_?id|mail_?id)$/i,
	from: /^(from|sender|author|from_?(address|email|name))$/i,
	subject: /^(subject|title|topic)$/i,
	text: /^(snippet|preview|body_?preview|text|summary|body|plain_?text|excerpt|content)$/i,
	date: /^(date|received(_?at|_?date_?time)?|internal_?date|timestamp|sent_?at|created_?at|time)$/i,
	labels: /^(label_?ids|labels|categories|category|folders?)$/i,
};
/** Labels mail servers put on what no person wrote. */
const SKIP = [
	"CATEGORY_PROMOTIONS",
	"CATEGORY_SOCIAL",
	"CATEGORY_FORUMS",
	"SPAM",
	"TRASH",
	"promotions",
	"newsletters",
	"offers",
	"junk",
];

/** Where an object says the fields of an item: its own keys, or mail headers listed by name. */
function fieldsIn(value: Json): Record<string, string> {
	const found: Record<string, string> = {};
	const look = (inside: Json, before: string): void => {
		if (!isObject(inside)) return;
		for (const [field, names] of Object.entries(KEYS)) {
			const key = Object.keys(inside).find((name) => names.test(name) && pathOf(name)?.length === 1);
			// The first name in the pattern's order that is there, so a snippet goes before a body.
			if (key !== undefined && found[field] === undefined && inside[key] !== null) found[field] = `${before}${key}`;
		}
		for (const [key, inner] of Object.entries(inside))
			if (Array.isArray(inner) && inner.some((each) => isObject(each) && /^from$/i.test(String(each.name)))) {
				found.from ??= `${before}${key}[From]`;
				found.subject ??= `${before}${key}[Subject]`;
				found.date ??= `${before}${key}[Date]`;
			}
	};
	look(value, "");
	if (isObject(value)) for (const key of ["payload", "message", "email", "envelope"]) look(value[key], `${key}.`);
	return found;
}

/** Where an answer with nothing in it would have its items, by the usual names of their fields. */
export function usual(answer: Answer): Pick<Recipe, "items"> {
	const list = isObject(answer.data)
		? Object.entries(answer.data).find(
				([key, value]) =>
					Array.isArray(value) &&
					value.length === 0 &&
					/^(items|messages|e?mails|threads|results|data|news)$/i.test(key),
			)?.[0]
		: undefined;
	return { items: { list: list ?? "items", id: "id", from: "from", subject: "subject", text: "text", date: "date" } };
}

/** Where the items are in one real answer; `undefined`: nothing there looks like them (or it is empty). */
export function shapeOf(answer: Answer): Pick<Recipe, "items" | "skip" | "order"> | undefined {
	if (answer.data !== undefined) {
		const lists: [string, Json[]][] = [];
		const look = (value: Json, path: string, depth: number): void => {
			if (Array.isArray(value)) {
				if (value.length === 0 || isObject(value[0])) lists.push([path, value]);
			} else if (isObject(value) && depth < 4)
				for (const [key, inner] of Object.entries(value).slice(0, 50))
					if (pathOf(key)?.length === 1) look(inner, path === "" ? key : `${path}.${key}`, depth + 1);
		};
		look(answer.data, "", 0);
		for (const [list, values] of lists) {
			const found = fieldsIn(values[0]);
			if (found.id === undefined) continue;
			const { labels, ...rest } = found;
			return {
				items: { list, ...rest, ...(labels === undefined ? {} : { labels }) },
				...(labels === undefined ? {} : { skip: SKIP }),
				...orderOf(values.map((each) => said(at(each, found.date)))),
			};
		}
		return undefined;
	}
	const lines = answer.text
		.split("\n", 500)
		.map((line) => line.trim().slice(0, 2_000))
		.filter((line) => /^\[[^\]\s]{1,300}\] \S/.test(line));
	const [line] = lines;
	if (line === undefined) return undefined;
	const rest = line.slice(line.indexOf("] ") + 2);
	const separator = [" | ", " · ", " — ", " - ", "\t"].find((each) => rest.includes(each));
	if (separator === undefined) return undefined;
	const taken = new Set<string>();
	const parts = rest.split(separator).slice(0, 10);
	const labelled = parts.some((part) => /^(from|sender): /i.test(part));
	const fields = parts.map((part) => {
		const [, label] = /^(from|sender|subject|title|date|received|snippet|preview): /i.exec(part) ?? [];
		const field =
			label !== undefined
				? Object.entries(KEYS).find(([, names]) => names.test(label))?.[0]
				: /^\d{4}-\d\d-\d\d|^\w{3}, \d|^\d{10,13}$/.test(part)
					? "date"
					: labelled
						? undefined
						: ["from", "subject", "text"].find((each) => !taken.has(each));
		if (field === undefined || taken.has(field)) return "{_}";
		taken.add(field);
		return `${label === undefined ? "" : `${label}: `}{${field}}`;
	});
	const template = `[{id}] ${fields.join(separator)}`;
	const read = lines.map((each) => matched(each, template));
	return read.every((each) => each !== undefined)
		? { items: { line: template }, ...orderOf(read.map((each) => each?.date ?? "")) }
		: undefined;
}

function orderOf(dates: readonly string[]): { order?: "oldest" } {
	const times = dates.map(timeOf).filter((time) => time !== undefined);
	return times.length > 1 && times[0]! < times.at(-1)! ? { order: "oldest" } : {};
}

/** Where a waiting tool's answer says where to take up. */
export function cursorShape(argument: string, answer: Answer): Recipe["cursor"] | undefined {
	if (isObject(answer.data)) {
		const key = Object.keys(answer.data).find((name) =>
			/^(next_?)?(cursor|sync_?token|history_?id|token|since)$/i.test(name),
		);
		return key === undefined ? undefined : { argument, path: key };
	}
	const line = answer.text.split("\n").find((each) => /^\s*(next )?cursor: \S/i.test(each));
	return line === undefined
		? undefined
		: { argument, line: `${line.trim().slice(0, line.trim().indexOf(":") + 1)} {cursor}` };
}
