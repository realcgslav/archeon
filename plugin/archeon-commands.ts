// His own program's verbs (`archeon desk …`, `archeon calendar add …`): which run at once, and what the others ask.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Ask } from "./ask.ts";
import { linesOf } from "./connectors.ts";
import { absolute, followed, HOME } from "./paths.ts";
import { secret } from "./secrets.ts";
import { GLOB } from "./shell.ts";
import { type Lang, textsOf } from "./texts.ts";

/** An `archeon …` command: free, a question, or `undefined`: nothing the gate knows. */
export function archeonCall(args: readonly string[], lang: Lang, outside: boolean): "free" | Ask | undefined {
	const texts = textsOf(lang);
	const [tool = "", ...rest] = args;
	if (args.some((arg) => GLOB.test(arg))) return undefined;
	const verb = rest[0] ?? "";
	const free = (yes: boolean) => (yes ? ("free" as const) : undefined);
	switch (tool) {
		case "version":
		case "doctor":
			return free(rest.length === 0);
		// It writes and deletes in the memory folder only. Passwords don't belong there.
		case "memory":
			return free(
				/^(start|search|topic|save|forget|tidy)$/.test(verb) &&
					!(verb === "save" && rest.some((arg) => secret(arg))),
			);
		case "talks":
			return free(/^(list|day|search|show)$/.test(verb));
		// Its own list, which the desktop reads.
		case "remind":
			return free(/^(in|at|list|remove)$/.test(verb));
		case "music":
			return free(
				/^(now|play|pause|next|back)?$/.test(verb) &&
					rest
						.slice(1)
						.every((arg) =>
							/^(spotify:(playlist|track|album|artist|episode|show):\w+|https:\/\/open\.spotify\.com\/[\w\-/]+(\?[\w=&-]*)?)$/.test(
								arg,
							),
						),
			);
		// An installed app by its name, nothing else.
		case "open":
			return free(rest.length > 0 && rest.every((arg) => /^[\p{L}\d][\p{L}\d .+_-]*$/u.test(arg)));
		case "calendar":
			if (/^(|list|\d{1,3}( ids)?|ids)$/.test(rest.join(" "))) return "free";
			if (verb === "add") return newEvent(rest.slice(1), lang);
			if (verb === "remove" && rest.length === 2)
				return { kind: "change", what: "", why: texts.removeEvent, serious: true, events: [rest[1]!] };
			return verb === "show" && rest.length === 2 ? "free" : undefined;
		// Windows and switches of the desktop: all of it can be taken back, but for these.
		case "desk": {
			const said = rest.filter((arg) => arg !== "--wait");
			const [act = "", ...what] = said;
			const why =
				act === "close"
					? texts.desk.close(what.join(" "))
					: act === "sleep"
						? texts.desk.sleep
						: act === "wifi" && what[0] !== "on"
							? texts.desk.wifi
							: undefined;
			return why === undefined ? "free" : { kind: "desk", what: said.join(" "), why, serious: false };
		}
		case "app":
			return inApp(rest, lang);
		case "watcher":
			return watcherCall(rest, lang, outside);
		case "connector":
			return connectorCommand(rest, lang);
		case "mail":
			if (/^(|status|accounts)$/.test(rest.join(" "))) return "free";
			if (rest.join(" ") === "remove")
				return { kind: "connector", what: "Mail", why: texts.connectorRemove("Mail"), serious: false };
			return rest.join(" ") === "setup"
				? { kind: "connector", what: texts.mailSetupMore, why: texts.mailSetup, serious: false }
				: undefined;
		default:
			return undefined;
	}
}

/** `archeon watcher …`: he reads one real answer to try a recipe; what he watches from then on is the person's yes. */
function watcherCall([verb = "", ...rest]: readonly string[], lang: Lang, outside: boolean): "free" | Ask | undefined {
	const texts = textsOf(lang);
	if (verb === "list" && rest.length === 0) return "free";
	if (verb === "remove" && rest.length === 1) return "free";
	if (verb !== "try" && verb !== "add") return undefined;
	const flags: Record<string, string> = {};
	const plain: string[] = [];
	for (let i = 0; i < rest.length; i++) {
		if (rest[i] === "--recipe" || rest[i] === "--name") flags[rest[i]!] = rest[++i] ?? "";
		else plain.push(rest[i]!);
	}
	const [connector = "", ...more] = plain;
	if (connector === "" || connector.startsWith("-") || more.length > 0) return undefined;
	let recipe: unknown;
	try {
		recipe = JSON.parse(flags["--recipe"] ?? "{}");
	} catch {
		return undefined;
	}
	if (typeof recipe !== "object" || recipe === null || Array.isArray(recipe)) return undefined;
	// The connector named on the command line is the one asked, whatever the recipe says.
	const what = linesOf({ ...(recipe as Record<string, unknown>), name: flags["--name"], connector });
	if (verb === "add") return { kind: "connector", what, why: texts.watch(connector), serious: false };
	// Its arguments go to the connector, so right after others' words they could carry something out.
	return outside && /\/\/|www\.|\.[a-z]{2,}[/?]/i.test(JSON.stringify(recipe))
		? { kind: "connector", what, why: texts.online, serious: true }
		: "free";
}

/** The longest program a bubble still shows whole. */
const PROGRAM_MAX = 45_000;

/** `archeon connector …`: a program he wrote runs outside the sandbox from then on, so the person reads all of it. */
function connectorCommand([verb = "", ...rest]: readonly string[], lang: Lang): "free" | Ask | undefined {
	const texts = textsOf(lang);
	const [name = "", file = "", ...more] = rest;
	const named = /^[\p{L}\d][\p{L}\d ._-]{0,59}$/u.test(name);
	if (verb === "list" && rest.length === 0) return "free";
	// Runs the program in the sandbox, and only asks it which tools it has.
	if (verb === "test" && rest.length === 1 && !secret(name)) return "free";
	// A password dialog of the system's: what is typed goes to the keyring, never here.
	if (verb === "secret" && named && /^[\w.-]{1,60}$/.test(file) && more.length === 0) return "free";
	if (verb === "remove" && named && file === "")
		return { kind: "connector", what: name, why: texts.connectorRemove(name), serious: false };
	if (verb !== "add" || !named || more.length > 0 || !/\.(py|m?js)$/.test(file) || secret(file)) return undefined;
	let code: string;
	try {
		code = readFileSync(followed(absolute(file, HOME)), "utf8");
	} catch {
		return undefined;
	}
	if (code.length > PROGRAM_MAX) return undefined;
	return {
		kind: "connector",
		what: `${texts.connectorAddMore}\n\n${code}`,
		why: texts.connectorAdd(name),
		serious: true,
		bound: ["archeon", "connector", "add", name, file, "--sha256", createHash("sha256").update(code).digest("hex")],
	};
}

/** What can't be taken back, on a button or in a menu, in English. */
const FINAL_EN = [
	"send",
	"submit",
	"post",
	"publish",
	"share",
	"reply",
	"forward",
	"delete",
	"remove",
	"erase",
	"discard",
	"trash",
	"empty",
	"purge",
	"format",
	"reset",
	"buy",
	"pay",
	"order",
	"purchase",
	"checkout",
	"subscribe",
	"donate",
	"transfer",
	"withdraw",
	"sign",
	"accept",
	"agree",
	"confirm",
	"approve",
	"install",
	"uninstall",
	"quit",
	String.raw`shut\s?down`,
	"power off",
	"log ?out",
	"overwrite",
	"replace all",
];

/** And in Polish, by the beginnings of words. */
const FINAL_PL = [
	"wyślij",
	"opublikuj",
	"udostępnij",
	"odpowiedz",
	"przekaż",
	"usuń",
	"skasuj",
	"wyrzuć",
	"opróżnij",
	"wymaż",
	"odrzuć",
	"sformatuj",
	"kup",
	"zapłać",
	"zapłac",
	"zamów",
	"zamaw",
	"przelej",
	"przelew",
	"subskrybuj",
	"podpisz",
	"akceptuj",
	"zgadzam",
	"potwierdź",
	"zatwierdź",
	"zainstaluj",
	"odinstaluj",
	"wyloguj",
	"wyłącz",
	"zastąp",
];

const FINAL_BUTTON = new RegExp(String.raw`\b(${FINAL_EN.join("|")})|(${FINAL_PL.join("|")})`, "iu");

/** Keys that press what has the focus, or send what was typed. */
const PRESSING_KEY = /(^|\+)(return|enter|kp_enter|iso_enter|space|delete|kp_delete)$/i;

/** `archeon app …`: looking runs at once, what acts in an app asks. The desktop checks the real button again. */
function inApp(args: readonly string[], lang: Lang): "free" | Ask | undefined {
	const texts = textsOf(lang).app;
	const flags = new Map<string, string>();
	const plain: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const [, flag, value] = /^(--[a-z-]+)(?:=(.*))?$/s.exec(args[i]!) ?? [];
		if (flag === undefined) plain.push(args[i]!);
		else if (/^--(role|find|limit|in|nth|menu|field)$/.test(flag)) flags.set(flag, value ?? args[++i] ?? "");
		else if (/^--(all|final|may-disturb|replace|double|right)$/.test(flag)) flags.set(flag, "");
		else return undefined;
	}
	const [verb = "", window = "", ...rest] = plain;
	if (/^(list|tree|shot|scroll)$/.test(verb)) return "free";
	const menu = flags.get("--menu");
	const field = flags.get("--field");
	const what = rest.join(" ");
	let why: string;
	let body = what;
	let final = flags.has("--final") || flags.has("--may-disturb");
	if (verb === "press") {
		why = menu === undefined ? texts.press(what, window) : texts.menu(menu, window);
		body = [what, menu].filter(Boolean).join("\n");
		final ||= FINAL_BUTTON.test(`${what} ${menu ?? ""}`);
	} else if (verb === "type") {
		why = flags.has("--replace") ? texts.replace(window, field) : texts.type(window, field);
		// A line's end typed into a chat sends it.
		final ||= /\n\s*$/.test(what);
	} else if (verb === "set") why = texts.set(rest[0] ?? "", rest.slice(1).join(" "), window);
	else if (verb === "key") {
		why = texts.key(what, window);
		final ||= rest.some((key) => key.split(/\s+/).some((one) => PRESSING_KEY.test(one)));
	} else if (verb === "click") {
		why = texts.click(what, window);
		final = true;
	} else return undefined;
	// What else decides which thing it is.
	const which = ["--role", "--nth"].filter((flag) => flags.has(flag)).map((flag) => `${flag} ${flags.get(flag)}`);
	for (const flag of ["--double", "--right"]) if (flags.has(flag)) which.push(flag);
	if (which.length > 0) why += ` (${which.join(" ")})`;
	// The headline alone says where: one too long to show whole isn't asked.
	if (why.length > 300) return undefined;
	if (flags.has("--may-disturb")) why += ` ${texts.disturbs}`;
	return { kind: "app", what: body, why, serious: final };
}

/** `2027-03-12` or `2027-03-12 16:00` as people say it. */
export function dayOf(text: string, lang: Lang): string {
	const at = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(text);
	if (at === null || Number.isNaN(Date.parse(at[1]!))) return text;
	const date = new Date(`${at[1]}T12:00`).toLocaleDateString(lang === "pl" ? "pl" : "en-GB", {
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric",
	});
	return at[2] === undefined ? date : `${date}, ${at[2]}`;
}

/** A new event as the person should read it; `undefined`: not what the tool takes, so the bubble couldn't be trusted. */
function newEvent(args: readonly string[], lang: Lang): Ask | undefined {
	const texts = textsOf(lang);
	const more: Record<string, string> = {};
	const plain: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const option = args[i]!;
		if (!option.startsWith("--")) plain.push(option);
		else if (/^--(calendar|place|notes)$/.test(option) && more[option] === undefined) more[option] = args[++i] ?? "";
		else return undefined;
	}
	const [title = "", from = "", to, ...others] = plain;
	if (others.length > 0) return undefined;
	const line = (label: string, text: string | undefined) => (text ? `\n${label}: ${text}` : "");
	return {
		kind: "event",
		why: texts.addEvent,
		what: `${title}\n${dayOf(from, lang)}${to === undefined || to === from ? "" : `\n– ${dayOf(to, lang)}`}\n${line(texts.calendar, more["--calendar"] ?? texts.defaultCalendar)}${line(texts.place, more["--place"])}${line(texts.notes, more["--notes"])}`,
		serious: false,
	};
}
