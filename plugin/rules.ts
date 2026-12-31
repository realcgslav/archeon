// Which tool calls run without asking. Everything not recognised as harmless is asked about, or runs where it can't
// change anything (`tools/sandbox`): a wrong "ask" costs a click, a wrong "allow" costs more.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { connectorCall, connectorOf, connectorQuestion, linesOf, unsaid, visible, wordsOf } from "./connectors.ts";
import { absolute, followed, HOME, MEMORY, SCRATCH } from "./paths.ts";
import { type Lang, textsOf } from "./texts.ts";

export type AskKind = "command" | "change" | "event" | "send" | "desk" | "file" | "connector" | "app";
/** What to ask, in words the person reads: `why` the headline, `what` the body. */
export type Ask = {
	readonly kind: AskKind;
	readonly what: string;
	readonly why: string;
	/** Asked one by one, also after a yes for the whole task. */
	readonly serious: boolean;
	/** The person may allow this tool for good. */
	readonly always?: boolean;
	/** The words to run after a yes instead of the ones written: bound to what the person was shown. */
	readonly bound?: readonly string[];
};
/** What to do with a call: run it (`command`: as this command instead), ask first, or refuse. */
export type Decision =
	| { readonly ask: false; readonly command?: string }
	| ({ readonly ask: true; readonly command?: string } & Ask)
	| { readonly block: string };

export type Around = {
	/** Text others wrote was read just now, so what goes online could carry something out. */
	readonly outside?: boolean;
	readonly lang?: Lang;
	/** The folder Archeon is installed in; `""`: unknown. */
	readonly home?: string;
};

/** Pi's own tools that only read, only ask a person, or make something in his own conversation that is shown there. */
const FREE: readonly RegExp[] = [
	/^(codemode|handoff|reply)$/,
	/^pi__docs__tools__(list|read|config)$/,
	/^pi__context__tools__(search|read|config)$/,
	// Subagents live in this session, behind this same gate.
	/^pi__subagents__tools__(spawn|send|answer|update|stop|list|config)$/,
	/^pi__things__workspace__(workspaces|things|open|archived|preview_move|roles|candidates|groups|group|requests|request_schema)$/,
	/^pi__things__workspace__(ask|ask_elevation|drop_elevation|request|withdraw)$/,
	/^pi__sessions__(session|defaults)__config$/,
	/^pi__agent_to_agent__messages__(list|answer|config)$/,
	/^pi__mcp__(server|files)__config$/,
	/^pi__mcp__server__ask_sign_in$/,
	/^pi__providers__model_provider__models$/,
	/^pi__model_tools__tools__(models|classify|config)$/,
	/^pi__prompt__(instructions__read|agents_files__config|skills__config|templates__config)$/,
	/^pi__terminals__tools__(list|read|capture|config)$/,
	/^pi__ports__forwards__(list|config)$/,
	/^pi__vcs__tools__(comments|comment|reply|resolve|config)$/,
	/^pi__control__plugins__(list|errors|sources)$/,
	/^pi__(tools__coding|harness__codemode|harness__places|control__tools)__config$/,
];
/** What he makes for people in his own conversation: Pi keeps every version of documents and widgets. */
const MAKES =
	/^pi__(markdown_documents__document|html_widgets__widget|canvas__board)__(make|write|edit|read|draw|change|view|state|change_state|errors|frames)$/;

/** Paths whose content is asked about even to read; whatever `tools/sandbox` hides is here too. */
const SECRET =
	/(^|\/)(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.password-store|\.pki|keyrings|\.zen|\.mozilla|\.thunderbird|\.claude[^/]*|\.codex|\.gemini|\.copilot|\.pi|\.electrum|\.bitcoin|\.config\/(zen|mozilla|chromium|google-chrome[^/]*|BraveSoftware|microsoft-edge[^/]*|vivaldi|opera|epiphany|archeon|goa-1\.0|evolution|gh|glab-cli|hub|gcloud|rclone|op|sops|age|pi|discord|Slack|Signal|Element|spotify|1Password|Bitwarden|keepassxc|Claude[^/]*)|\.local\/(share|state)\/(pi|evolution|epiphany|kwalletd|TelegramDesktop)|\.cache\/(pi|evolution|zen|mozilla|chromium|google-chrome)|\.var\/app|\.git-credentials|\.netrc|\.npmrc|\.pypirc|\.pgpass|\.my\.cnf|\.?[a-z_]*history|shadow|gshadow|\.env[^/]*|environ|id_[a-z0-9]+|[^/]*\.(pem|key|kdbx|p12|pfx|jks|keystore|asc|gpg))(\/|$)|^\/snap(\/|$)|token|secret|passw|credential|cookies/i;

/** Whether `text`, a command's word or a path, leads to a secret, however it is spelled and through links too. */
export function secret(text: string, home = ""): boolean {
	const known = (path: string) => SECRET.test(path.startsWith(`${HOME}/`) ? path.slice(HOME.length) : path);
	if (known(text)) return true;
	const at = text.startsWith("-") ? text.indexOf("=") + 1 : 0;
	if (text.startsWith("-") && at === 0) return false;
	const full = absolute(text.slice(at), home === "" ? HOME : `${home}/agent`);
	return known(full) || known(followed(full));
}

/** Commands that only read, whatever their arguments, apart from those `BAD` names. */
const READS = new Set(
	"ls du df cat head tail wc grep stat file uname uptime free ps lsblk lscpu lspci lsusb sensors cal id whoami pwd echo which type ss cut tr uniq nl column true test basename dirname realpath readlink sleep tac comm diff cmp md5sum sha256sum pgrep pidof nproc findmnt lsmod find sort jq journalctl upower".split(
		" ",
	),
);

/** Commands that read only when all their arguments together look like this. */
const WHOLE: Readonly<Record<string, RegExp>> = {
	date: /^(\+[^\n]*)?$/,
	git: /^(status|log|rev-parse|ls-files)( |$)/,
	// The first word that is no option is the verb: `systemctl --failed stop x` stops.
	systemctl:
		/^((--user|--no-pager|--failed|--all|--full|-a|-l) ?)*((status|list-units|list-unit-files|list-timers|is-active|is-enabled|is-failed|show|cat)( |$)|$)/,
	pacman: /^-(Q[a-z]*|Ss|Si)( [^-]\S*)*$/,
	checkupdates: /^$/,
	coredumpctl: /^(list|info)?( [\w.-]+)*$/,
	flatpak: /^(list|info)( |$)/,
	// Both take any shortened verb (`nmcli device dis`), so every word is spelled out here.
	nmcli: /^(general|device)?( status| show( [\w.-]+)?)?$/,
	ip: /^(-(4|6|s|d|j|p|c|br|brief|color|stats|json) )*(a|addr|address|r|route|l|link)( show| list)?( dev [\w.-]+)?$/,
	bluetoothctl: /^(devices|show|info)( [\w:]+)?$/,
};

/** Arguments that make a reading command write, run something or read more than it names. */
const BAD: Readonly<Record<string, RegExp>> = {
	find: /^-(exec|execdir|ok|okdir|delete|fprint|fprintf|fprint0|fls|files0-from)$/,
	sort: /^-[a-zA-Z]*[oT]/,
	git: /^(-c|-C.*|-p|-O.*)$/,
	systemctl: /^-[HM]/,
	jq: /^(-[a-zA-Z]*f.*|-L.*|env|input_filename|.*\$ENV.*|.*\benv\b.*)$/,
	file: /^-[a-zA-Z]*[Cfm]/,
	diff: /^-[a-zA-Z]*[rN]/,
	journalctl: /^-[a-zA-Z]*[DFfM]/,
	upower: /^-[a-zA-Z]*[mw]/,
	ss: /^-[a-zA-Z]*[KDF]/,
	sensors: /^-[a-zA-Z]*[sc]/,
	uniq: /^[^-]/,
	grep: /^-[a-zA-Z]*[rRfd]/,
	ps: /^[^-]*e|^-[a-zA-Z]*E/,
	tail: /^-[a-zA-Z]*[fF]/,
};
/** The same as long options; programs take any beginning of one (`--outp=x`), so a beginning counts too. */
const BAD_LONG: Readonly<Record<string, string>> = {
	sort: "output compress-program files0-from temporary-directory",
	git: "output exec-path ext-diff textconv paginate git-dir work-tree patch config-env super-prefix",
	systemctl: "host machine root image now force",
	jq: "from-file library-path",
	file: "compile files-from magic-file",
	diff: "to-file from-file recursive new-file",
	journalctl:
		"vacuum-size vacuum-time vacuum-files rotate flush sync relinquish-var smart-relinquish-var setup-keys update-catalog cursor-file directory file root image machine follow",
	upower: "monitor monitor-detail wakeups",
	ss: "kill diag filter",
	sensors: "set config-file",
	grep: "recursive dereference-recursive file directories",
	du: "files0-from",
	wc: "files0-from",
	tail: "follow retry",
};

function isBad(name: string, arg: string): boolean {
	if (BAD[name]?.test(arg) === true) return true;
	if (!arg.startsWith("--") || arg === "--") return false;
	const long = arg.slice(2).split("=")[0]!;
	return (BAD_LONG[name] ?? "").split(" ").some((bad) => bad !== "" && bad.startsWith(long));
}

/** Commands that only name files, so a pattern can't pull a hidden file's content into view. */
const NAMES = new Set(["ls", "du", "stat"]);

/** Where curl may go without asking: weather only. */
const WEATHER = /^https:\/\/(wttr\.in|api\.open-meteo\.com|geocoding-api\.open-meteo\.com)\/[\w\-.~%/?&=,+:]{0,400}$/;

/** An unquoted `*`, `?` or `[`, which the shell replaces by file names: kept apart from a quoted one. */
const GLOB = /[\ue000-\ue002]/;
const GLOBS = "*?[";

/** `command` split into its simple commands' words, or `undefined` when it uses anything but words, quotes, `|`, `&&`, `||`, `;`. */
export function simpleCommands(command: string): string[][] | undefined {
	if (/[\ue000-\ue002]/.test(command)) return undefined;
	const text = command.replace(/^[ \t\n]+|[ \t\n]+$/g, "").replace(/ 2>(\/dev\/null|&1)(?=[ \t|;]|$)/g, " ");
	const all: string[][] = [[]];
	let word: string | undefined;
	for (let i = 0; i < text.length; i++) {
		const c = text[i]!;
		if (c === "'") {
			const end = text.indexOf("'", i + 1);
			if (end < 0) return undefined;
			word = (word ?? "") + text.slice(i + 1, end);
			i = end;
		} else if (c === '"') {
			const end = text.indexOf('"', i + 1);
			if (end < 0) return undefined;
			const inner = text.slice(i + 1, end);
			if (/[$`\\]/.test(inner)) return undefined;
			word = (word ?? "") + inner;
			i = end;
		} else if (/[$`\\<>(){}\n#]/.test(c) || (c === "!" && word === undefined)) {
			return undefined;
		} else if (c === "|" || c === ";" || c === "&") {
			if (c === "&" && text[i + 1] !== "&") return undefined;
			if (text[i + 1] === c && c !== ";") i++;
			if (word !== undefined) all.at(-1)!.push(word);
			word = undefined;
			all.push([]);
		} else if (c === " " || c === "\t") {
			if (word !== undefined) all.at(-1)!.push(word);
			word = undefined;
		} else if (/[\s\p{C}]/u.test(c)) {
			// Other blanks and invisible characters: the shell and this split would not agree.
			return undefined;
		} else {
			const glob = GLOBS.indexOf(c);
			word = (word ?? "") + (glob < 0 ? c : String.fromCharCode(0xe000 + glob));
		}
	}
	if (word !== undefined) all.at(-1)!.push(word);
	const said = all.filter((words) => words.length > 0);
	return said.length === 0 ? undefined : said;
}

/** Whether `text` names a folder. */
function isFolder(text: string, home: string): boolean {
	try {
		return statSync(absolute(text, home === "" ? HOME : `${home}/agent`)).isDirectory();
	} catch {
		return false;
	}
}

/** Whether a simple command only reads. */
function readsOnly([name, ...args]: readonly string[], home: string): boolean {
	if (name === undefined || GLOB.test(name)) return false;
	if (!NAMES.has(name) && args.some((arg) => GLOB.test(arg))) return false;
	if (args.some((arg) => isBad(name, arg) || secret(arg, home))) return false;
	// Two folders are compared file by file, so hidden files of the same name would come into view.
	if (name === "diff" && args.some((arg) => isFolder(arg, home))) return false;
	if (name === "curl")
		return (
			args.filter((arg) => WEATHER.test(arg)).length === 1 &&
			args.every((arg) => WEATHER.test(arg) || /^-(s|S|L|sS|sL|sSL|fsS|fsSL|m|G)$/.test(arg) || /^\d+$/.test(arg))
		);
	return READS.has(name) || WHOLE[name]?.test(args.join(" ")) === true;
}

/** An `archeon …` command: free, a question, or `undefined`: nothing the gate knows. */
function archeonCall(args: readonly string[], lang: Lang, outside: boolean): "free" | Ask | undefined {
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
			if (verb === "remove")
				return { kind: "change", what: rest.slice(1).join(" "), why: texts.removeEvent, serious: true };
			return undefined;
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

/** What can't be taken back, on a button or in a menu, in the languages apps here speak. */
const FINAL_BUTTON =
	/\b(send|submit|post|publish|share|reply|forward|delete|remove|erase|discard|trash|empty|purge|format|reset|buy|pay|order|purchase|checkout|subscribe|donate|transfer|withdraw|sign|accept|agree|confirm|approve|install|uninstall|quit|shut\s?down|power off|log ?out|overwrite|replace all)|(wyślij|opublikuj|udostępnij|odpowiedz|przekaż|usuń|skasuj|wyrzuć|opróżnij|wymaż|odrzuć|sformatuj|kup|zapłać|zapłac|zamów|zamaw|przelej|przelew|subskrybuj|podpisz|akceptuj|zgadzam|potwierdź|zatwierdź|zainstaluj|odinstaluj|wyloguj|wyłącz|zastąp)/iu;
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
	if (flags.has("--may-disturb")) why += ` ${texts.disturbs}`;
	return { kind: "app", what: body, why, serious: final };
}

/** A new event as the person should read it. */
function newEvent(args: readonly string[], lang: Lang): Ask {
	const texts = textsOf(lang);
	const more: Record<string, string> = {};
	const plain: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const option = /^(--[a-z]+)(?:=(.*))?$/s.exec(args[i]!);
		if (option !== null) more[option[1]!] = option[2] ?? args[++i] ?? "";
		else plain.push(args[i]!);
	}
	const day = (text: string) => {
		const at = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(text);
		if (at === null || Number.isNaN(Date.parse(at[1]!))) return text;
		const date = new Date(`${at[1]}T12:00`).toLocaleDateString(lang === "pl" ? "pl" : "en-GB", {
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric",
		});
		return at[2] === undefined ? date : `${date}, ${at[2]}`;
	};
	const [title = "", from = "", to, ...others] = plain;
	const known = ["--calendar", "--place", "--notes"];
	const line = (label: string, text: string | undefined) => (text ? `\n${label}: ${text}` : "");
	return {
		kind: "event",
		why: texts.addEvent,
		what: `${title}\n${day(from)}${to === undefined || to === from ? "" : `\n– ${day(to)}`}\n${line(texts.calendar, more["--calendar"] ?? texts.defaultCalendar)}${line(texts.place, more["--place"])}${line(texts.notes, more["--notes"])}${others.map((text) => `\n${text}`).join("")}${Object.entries(
			more,
		)
			.filter(([key]) => !known.includes(key))
			.map(([key, text]) => `\n${key} ${text}`)
			.join("")}`,
		serious: false,
	};
}

/**
 * The first line that marks a command as one that changes something, with what it does in the person's words. Only
 * blanks the shell knows may precede the `#`: after any other one the line would run instead of being a comment.
 */
const CHANGE = /^[ \t\n]*#[ \t]*CHANGE:?[ \t]*([^\n]*)\n([\s\S]+)$/;

/** This machine and its own network, where services take commands without a password. */
const LOCAL =
	/\blocalhost\b|\b127\.\d|\b0\.0\.0\.0\b|\b10\.\d+\.\d|\b192\.168\.|\b172\.(1[6-9]|2\d|3[01])\.|\b169\.254\.|\[[\da-f]*:|:\/\/(\d+|0x[\da-f]+)([:/?#.'"\s]|$)|\/dev\/(tcp|udp)|--(unix-socket|abstract-unix-socket|resolve|connect-to|config)\b|\.(local|localdomain|lan|home|internal|intranet|box)\b|\b(localtest\.me|lvh\.me|nip\.io|sslip\.io)\b|(^|\s)0(:\d+)?(\/|\s|$)/i;
const NET = /\b(curl|wget|dig|nslookup|host|ping)\b|https?:\/\//;

const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

/** Sites that only answer: what a command tells them reaches nobody who could have written what was read. */
const ANSWERS =
	/^https:\/\/((html|lite|duckduckgo)\.)?duckduckgo\.com\/|^https:\/\/(wttr\.in|api\.open-meteo\.com|geocoding-api\.open-meteo\.com|[a-z]{2,3}\.wikipedia\.org)\//;
const FILTERS = new Set(["grep", "head", "tail", "cut", "tr", "sort", "uniq", "wc", "jq", "echo"]);

/** Whether a command goes online only to such sites, with nothing else in it that could. */
function safeOnline(command: string): boolean {
	const all = simpleCommands(command);
	return (
		all?.every(([name, ...args]) =>
			name === "curl"
				? args.every(
						(arg) =>
							/^(-[sSLfGm]+|-A|--compressed|--max-time|\d+|Mozilla\/[\w .;:()/,-]*)$/.test(arg) ||
							ANSWERS.test(arg),
					)
				: FILTERS.has(name ?? ""),
		) ?? false
	);
}

/**
 * Asked about one by one even after a yes for the whole task: what can't be undone, reaches further, shows secrets, or
 * runs a program whose text could do any of it.
 */
export const SERIOUS =
	/\b(sudo|pkexec|su|doas|rm|rmdir|unlink|shred|dd|mkfs\S*|fdisk|parted|cryptsetup|wipefs|truncate|crontab|ssh|scp|rsync|nc|ncat|socat|curl|wget|eval|base64|archeon|pi-roam|dconf|gsettings|secret-tool|gnome-extensions|mail|mailx|mutt|msmtp|sendmail|sftp|ftp|telnet|gh|glab|python[\d.]*|node|deno|bun|perl|ruby|php|lua|xargs|pip[\d.]*|pipx|uvx?|npm|npx|pnpm|yarn|cargo|flatpak|snap|loginctl|reboot|poweroff|shutdown)\b|\bpacman\s+-[SRUD]|\b(yay|paru|apt|apt-get|dnf|zypper)\b|(^|[\s;|&(/])(ba|da|z|fi)?sh\s|https?:\/\/|\bgio\s+(trash|remove)\b|\bgit\b[^\n;|&]*\s(push|reset|clean|clone|fetch|pull|submodule)\b|-delete\b|\bsystemctl\s+(?!--user\s+(status|show)|status|list)/;

function decideCommand(command: string, { outside = false, lang = "en", home = "" }: Around): Decision {
	const texts = textsOf(lang);
	const change = CHANGE.exec(command);
	const body = change === null ? command : change[2]!;
	const own = `${home}/bin/archeon`;
	// `archeon` is his own program wherever the search path leads, also in what a yes lets run.
	const real = home === "" ? command : `archeon() { ${quoted(own)} "$@"; }\n${command}`;
	const parts = simpleCommands(body);
	const judged = parts?.map((part) =>
		part[0] === "archeon" || (home !== "" && part[0] === own)
			? archeonCall(part.slice(1), lang, outside)
			: readsOnly(part, home)
				? ("free" as const)
				: undefined,
	);
	const uses = /\barcheon\b/.test(body);
	const unquoted = body.replace(/['"\\]/g, "");
	const bound = judged
		?.map((one) => (typeof one === "object" ? one.bound : undefined))
		.find((one) => one !== undefined);
	// What is bound to the text shown runs alone.
	if (judged !== undefined && !judged.includes(undefined) && (bound === undefined || judged.length === 1)) {
		if (uses && home === "" && parts!.some((part) => part[0] === "archeon")) return { block: texts.noHome };
		const asks = judged.filter((one) => one !== "free" && one !== undefined);
		if (asks.length === 0) return uses ? { ask: false, command: real } : { ask: false };
		const [first] = asks;
		return {
			ask: true,
			...first!,
			why: visible(first!.why),
			serious: asks.some((one) => one.serious),
			// More than one thing: the whole command, with every question.
			...(parts!.length === 1
				? {}
				: { what: visible(body.trim()), why: visible(asks.map(({ why }) => why).join(" ")) }),
			...(parts!.length === 1 ? { what: visible(first!.what) } : {}),
			...(bound !== undefined
				? { command: `archeon() { ${quoted(own)} "$@"; }\n${bound.map(quoted).join(" ")}` }
				: uses
					? { command: real }
					: {}),
		};
	}
	// A marked change must not add a connector past the bubble that shows its program.
	if (change !== null && /\barcheon\b/.test(unquoted) && /\bconnector\s[\s\S]*\badd\s/.test(unquoted))
		return { block: texts.connectorAlone };
	if (change !== null) {
		const what = body.trim();
		return {
			ask: true,
			kind: "change",
			what: visible(what),
			why: visible(change[1]!.trim().slice(0, 300)) || texts.command,
			serious: SERIOUS.test(what) || SECRET.test(what) || (home !== "" && what.includes(home)),
			...(uses ? { command: real } : {}),
		};
	}
	if (home === "") return { block: texts.noHome };
	// Not known to only read: it runs where it can't change anything, so nobody needs asking.
	const net = NET.test(command);
	const sandboxed = `${quoted(`${home}/tools/sandbox`)} ${net ? "net" : "home"} ${quoted(command)}`;
	if (net && LOCAL.test(command))
		return {
			ask: true,
			kind: "command",
			what: visible(command),
			why: texts.local,
			serious: true,
			command: sandboxed,
		};
	if (net && outside && !safeOnline(command))
		return {
			ask: true,
			kind: "command",
			what: visible(command),
			why: texts.online,
			serious: true,
			command: sandboxed,
		};
	return { ask: false, command: sandboxed };
}

/** Whether `path` lies in one of the folders he writes in without asking: his memory and his scratch folder. */
function isOwn(path: string): boolean {
	if (path === "" || path.split("/").includes("..")) return false;
	const full = followed(absolute(path, HOME));
	return [MEMORY, SCRATCH].some((folder) => full.startsWith(`${followed(folder)}/`));
}

function decideFile(
	tool: string,
	args: Readonly<Record<string, unknown>>,
	{ lang = "en", home = "" }: Around,
): Decision {
	const texts = textsOf(lang);
	const path = typeof args.path === "string" ? args.path : "";
	if (tool === "read")
		return secret(path, home)
			? { ask: true, kind: "file", what: visible(path), why: texts.readFile, serious: true }
			: { ask: false };
	if (isOwn(path)) return { ask: false };
	const edits = Array.isArray(args.edits) ? (args.edits as Readonly<Record<string, unknown>>[]) : [];
	const body =
		tool === "write"
			? String(args.content ?? "")
			: edits.map((edit) => `- ${String(edit?.oldText)}\n+ ${String(edit?.newText)}`).join("\n\n");
	const full = followed(absolute(path, home === "" ? HOME : `${home}/agent`));
	return {
		ask: true,
		kind: "file",
		what: visible(`${full}\n\n${body}`),
		why: tool === "write" ? texts.writeFile : texts.editFile,
		serious:
			secret(path, home) ||
			!full.startsWith(`${HOME}/`) ||
			full.slice(HOME.length).includes("/.") ||
			(home !== "" && full.startsWith(`${followed(home)}/`)),
	};
}

export function decide(tool: string, args: Readonly<Record<string, unknown>>, around: Around = {}): Decision {
	const { outside = false, lang = "en" } = around;
	const texts = textsOf(lang);
	if (tool === "bash") return decideCommand(typeof args.command === "string" ? args.command : "", around);
	if (tool === "read" || tool === "write" || tool === "edit") return decideFile(tool, args, around);
	const call = connectorCall(tool, args);
	if (call !== undefined) {
		if (call.reads && !(outside && call.address)) return { ask: false };
		// A reply by the message's id alone, or a draft sent by its own: say what the bubble can't show.
		const { to, text } = call.kind === "send" ? unsaid(args) : { to: false, text: false };
		const notes = [to ? texts.unsaidTo : "", text ? texts.unsaidText : ""].filter(Boolean).join("\n");
		return {
			ask: true,
			kind: call.kind,
			what: [notes, linesOf(args) || call.action].filter(Boolean).join("\n\n"),
			why: call.reads ? texts.online : connectorQuestion(call, lang),
			serious: call.serious,
			always: call.always || call.reads,
		};
	}
	if (FREE.some((free) => free.test(tool))) return { ask: false };
	// His own conversation's name; anything else renamed asks.
	if (tool === "pi__things__workspace__rename" && args.workspace === undefined && args.thing === undefined)
		return { ask: false };
	const name = tool.startsWith("pi__") ? wordsOf(tool.split("__").slice(2).join(" ")).join(" ") : tool;
	const question = { ask: true, what: linesOf(args) || name, why: texts.pi(name) } as const;
	// In his own conversation; a page can load things from the internet, so after others' words an address in it asks.
	if (MAKES.test(tool) && args.workspace === undefined) {
		if (!(outside && /\/\/|url\(|fetch|import/i.test(JSON.stringify(args)))) return { ask: false };
		return { ...question, kind: "change", why: texts.online, serious: true };
	}
	// It costs money at the provider, and nothing else.
	if (tool === "pi__model_tools__tools__generate_images")
		return { ...question, kind: "change", serious: false, always: true };
	return { ...question, kind: "change", serious: true };
}

/** Whether a call brings in what others wrote: a connector's answer, or what an app shows. */
export const readsOthers = (tool: string, args: Readonly<Record<string, unknown>>): boolean =>
	connectorOf(tool) !== undefined ||
	(tool === "bash" &&
		typeof args.command === "string" &&
		/\b(app|watcher)\b/.test(args.command) &&
		/archeon/.test(args.command));

/** What a call does, as the desktop's status names it; `label`: the connector's name. */
export function stepOf(tool: string, args: Readonly<Record<string, unknown>>): { step: string; label?: string } {
	const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
	const connector = connectorOf(tool);
	if (connector !== undefined) return { step: "connector", label: connector.name.slice(0, 80) };
	if (tool.startsWith("pi__subagents__")) return { step: "agents" };
	const command = text("command");
	if (/^window-[\w-]+\.png$/.test(basename(text("path")))) return { step: "look" };
	const app = /\barcheon\s+app\s+[a-z]+(?:\s+(?:'([^']*)'|"([^"]*)"|([^\s'"-][^\s;&|]*)))?/.exec(command);
	if (app !== null) {
		const label = (app[1] ?? app[2] ?? app[3] ?? "").slice(0, 80);
		return label === "" ? { step: "app" } : { step: "app", label };
	}
	const own = /\barcheon\s+(memory|talks|remind|calendar|music|desk|open|watcher|connector|mail)\b/.exec(command)?.[1];
	if (own === "memory" || own === "talks") return { step: "notes" };
	if (own !== undefined) return { step: /^(watcher|connector|mail)$/.test(own) ? "connector" : own };
	if (absolute(text("path") || "/", HOME).startsWith(`${MEMORY}/`)) return { step: "notes" };
	if (/^\s*#\s*CHANGE/.test(command) || tool === "write" || tool === "edit") return { step: "change" };
	if (NET.test(command)) return { step: "web" };
	return { step: tool === "bash" || tool === "read" ? "here" : "think" };
}

const ANEW =
	/^(?:(?:hej|ej|ok|okej|dobra|dobrze|no|archeon|to|słuchaj|proszę|hey|okay|please)[\s,.!]+)*(?:(?:zacznij|zacznijmy|zaczynamy|zaczynam|zaczynaj|zaczniemy|lecimy|jedziemy)\s+(?:wszystko\s+|rozmowę\s+)?(?:od\s+(?:zera|nowa|początku)|nową\s+rozmowę)|(?:od\s+(?:zera|nowa))|nowa\s+rozmowa|nowy\s+(?:temat|wątek|czat)|czysta\s+(?:karta|kartka)|(?:zresetuj|wyczyść)\s+(?:tę\s+)?rozmowę|(?:let'?s\s+)?start\s+(?:over|fresh|from\s+scratch|a\s+new\s+(?:chat|conversation))|new\s+(?:chat|conversation|topic)|clean\s+slate)(?=\s*(?:$|[.,!:;–—-]|proszę\s*$|please\s*$))(?:\s*[.,!:;–—-]+)?\s*/iu;

/** What is left of a message that asks for a new conversation (`""`: nothing more), or `undefined` when it doesn't. */
export function asksAnew(text: string): string | undefined {
	const found = ANEW.exec(text.trim());
	if (found === null) return undefined;
	const rest = text.trim().slice(found[0].length).trim();
	return /^(?:proszę|dobrze|ok|okej|please)?[\s.!?]*$/iu.test(rest) ? "" : rest;
}
