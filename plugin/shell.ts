// Reading a shell command well enough to know that it only reads. Everything this file doesn't understand isn't a reading
// command: it goes to the sandbox, or asks.

import { statSync } from "node:fs";
import { absolute, HOME } from "./paths.ts";
import { secret } from "./secrets.ts";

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
export const GLOB = /[\ue000-\ue002]/;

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
export function readsOnly([name, ...args]: readonly string[], home: string): boolean {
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

export const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;
