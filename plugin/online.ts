// What a command does online: which hosts it plainly fetches from, and whether it may reach this machine's own network.
import { hostOf } from "./outside.ts";
import { simpleCommands } from "./shell.ts";

/** Ways to write this machine's or its network's addresses, and to make curl go there under another name. */
const LOCAL_SIGNS = [
	String.raw`\blocalhost\b`,
	String.raw`\b127\.\d`,
	String.raw`\b0\.0\.0\.0\b`,
	String.raw`\b10\.\d+\.\d`,
	String.raw`\b192\.168\.`,
	String.raw`\b172\.(1[6-9]|2\d|3[01])\.`,
	String.raw`\b169\.254\.`,
	String.raw`\[[\da-f]*:`,
	String.raw`://(\d+|0x[\da-f]+)([:/?#.'"\s]|$)`,
	"/dev/(tcp|udp)",
	String.raw`--(unix-socket|abstract-unix-socket|resolve|connect-to|config)\b`,
	String.raw`\.(local|localdomain|lan|home|internal|intranet|box)\b`,
	String.raw`\b(localtest\.me|lvh\.me|nip\.io|sslip\.io)\b`,
	String.raw`(^|\s)0(:\d+)?(/|\s|$)`,
];

/** This machine and its own network, where services take commands without a password. */
export const LOCAL = new RegExp(LOCAL_SIGNS.join("|"), "i");

export const NET = /\b(curl|wget|dig|nslookup|host|ping)\b|https?:\/\//;

const FILTERS = new Set(["grep", "head", "tail", "cut", "tr", "sort", "uniq", "wc", "jq", "echo"]);

/** What curl may be told and still only fetch: nothing sent, no other way in, no file of settings. */
const FETCHES = /^(-[sSLfGIi]+|--compressed|--location|--silent|--fail|--head)$/;

const FETCHES_WITH = /^(-m|--max-time|-A|--user-agent)$/;

/** The hosts a command fetches from, when that is plainly all it does online; `undefined`: it could do more. */
export function fetchedHosts(command: string): string[] | undefined {
	const hosts: string[] = [];
	for (const [name = "", ...args] of simpleCommands(command) ?? [["?"]]) {
		if (FILTERS.has(name)) continue;
		if (name !== "curl") return undefined;
		for (let i = 0; i < args.length; i++) {
			const arg = args[i]!;
			if (FETCHES.test(arg)) continue;
			if (FETCHES_WITH.test(arg)) {
				i++;
				continue;
			}
			const host = arg.startsWith("-") ? undefined : hostOf(arg);
			if (host === undefined) return undefined;
			hosts.push(host);
		}
	}
	return [...new Set(hosts)];
}
