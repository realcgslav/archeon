// The gate's decision on one call: run it, run it where it can't change anything (`tools/sandbox`), ask first, or refuse.
// Everything not recognised as harmless asks: a wrong "ask" costs a click, a wrong "run" costs more. Nothing here reads
// what the agent may write, so no note of his can change a rule.
import { archeonCall } from "./archeon-commands.ts";
import type { Around, Decision } from "./ask.ts";
import { connectorCall, connectorQuestion, cut, linesOf, unsaid, visible, wordsOf } from "./connectors.ts";
import { fetchedHosts, LOCAL, NET } from "./online.ts";
import { hostOf, onlyAnswers } from "./outside.ts";
import { absolute, followed, HOME, MEMORY, SCRATCH } from "./paths.ts";
import { FREE, MAKES } from "./pi-tools.ts";
import { SECRET, secret } from "./secrets.ts";
import { quoted, readsOnly, simpleCommands } from "./shell.ts";
import { textsOf } from "./texts.ts";

/**
 * The first line that marks a command as one that changes something, with what it does in the person's words. Only
 * blanks the shell knows may precede the `#`: after any other one the line would run instead of being a comment.
 */
export const CHANGE = /^[ \t\n]*#[ \t]*CHANGE:?[ \t]*([^\n]*)\n([\s\S]+)$/;

/** Programs that delete, change the system, reach other machines, or run whatever they are given. */
const PROGRAMS = [
	"sudo",
	"pkexec",
	"su",
	"doas",
	"rm",
	"rmdir",
	"unlink",
	"shred",
	"dd",
	String.raw`mkfs\S*`,
	"fdisk",
	"parted",
	"cryptsetup",
	"wipefs",
	"truncate",
	"crontab",
	"ssh",
	"scp",
	"rsync",
	"nc",
	"ncat",
	"socat",
	"curl",
	"wget",
	"eval",
	"base64",
	"archeon",
	"pi-roam",
	"dconf",
	"gsettings",
	"secret-tool",
	"gnome-extensions",
	"mail",
	"mailx",
	"mutt",
	"msmtp",
	"sendmail",
	"sftp",
	"ftp",
	"telnet",
	"gh",
	"glab",
	String.raw`python[\d.]*`,
	"node",
	"deno",
	"bun",
	"perl",
	"ruby",
	"php",
	"lua",
	"xargs",
	String.raw`pip[\d.]*`,
	"pipx",
	"uvx?",
	"npm",
	"npx",
	"pnpm",
	"yarn",
	"cargo",
	"flatpak",
	"snap",
	"loginctl",
	"reboot",
	"poweroff",
	"shutdown",
];

/** The same said with several words. */
const ACTS = [
	String.raw`\bpacman\s+-[SRUD]`,
	String.raw`\b(yay|paru|apt|apt-get|dnf|zypper)\b`,
	String.raw`(^|[\s;|&(/])(ba|da|z|fi)?sh\s`,
	"https?://",
	String.raw`\bgio\s+(trash|remove)\b`,
	String.raw`\bgit\b[^\n;|&]*\s(push|reset|clean|clone|fetch|pull|submodule)\b`,
	String.raw`-delete\b`,
	String.raw`\bsystemctl\s+(?!--user\s+(status|show)|status|list)`,
];

/**
 * Asked about one by one even after a yes for the whole task: what can't be undone, reaches further, shows secrets, or
 * runs a program whose text could do any of it.
 */
export const SERIOUS = new RegExp([String.raw`\b(${PROGRAMS.join("|")})\b`, ...ACTS].join("|"));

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
			events: asks.flatMap((one) => one.events ?? []),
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
			// Beside other commands an event is still named.
			events: [...what.matchAll(/\barcheon['"]?\s+calendar\s+remove\s+['"]?([^\s'";&|]+)/g)].map(([, id]) => id!),
			why: cut(visible(change[1]!.trim()), 300) || texts.command,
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
	const fetched = net && outside ? fetchedHosts(command)?.filter((host) => !onlyAnswers(host)) : [];
	if (fetched === undefined || fetched.length > 0)
		return {
			ask: true,
			kind: "command",
			what: visible(command),
			why: fetched === undefined ? texts.online : texts.onlineTo(fetched.join(", ")),
			serious: true,
			...(fetched === undefined ? {} : { hosts: fetched }),
			command: sandboxed,
		};
	return { ask: false, command: sandboxed };
}

/** Whether `path` lies in one of the folders he writes in without asking: his memory and his scratch folder. */
function isOwn(path: string): boolean {
	if (path === "" || path.split("/").includes("..")) return false;
	const full = followed(absolute(path, HOME));
	// What Pi would read as rules or settings of a folder is no note.
	if (full.split("/").some((part) => /^(AGENTS|CLAUDE|SKILL)\b.*\.md$/i.test(part))) return false;
	if ([MEMORY, SCRATCH].some((folder) => full.slice(followed(folder).length).includes("/."))) return false;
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
		path: full,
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
		const hosts = [...new Set(call.addresses.map(hostOf))];
		const known = hosts.length > 0 && !hosts.includes(undefined) ? (hosts as string[]) : undefined;
		if (call.reads && !(outside && call.address && !known?.every(onlyAnswers))) return { ask: false };
		// A reply by the message's id alone, or a draft sent by its own: say what the bubble can't show.
		const { to, text } = call.kind === "send" ? unsaid(args) : { to: false, text: false };
		const notes = [to ? texts.unsaidTo : "", text ? texts.unsaidText : ""].filter(Boolean).join("\n");
		return {
			ask: true,
			kind: call.kind,
			what: [notes, linesOf(args) || call.action].filter(Boolean).join("\n\n"),
			why: !call.reads
				? connectorQuestion(call, lang)
				: known === undefined
					? texts.online
					: texts.onlineTo(known.join(", ")),
			serious: call.serious,
			...(call.reads && known !== undefined ? { hosts: known } : {}),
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
