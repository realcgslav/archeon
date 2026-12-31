// Which conversations hold what strangers wrote: a connector's answer, an app's window, a mail he spoke of. It stays in
// the conversation as long as the conversation goes on, so going online asks there until it starts over: a page could
// carry out what a stranger asked for. The question is about one host and is asked once; a host the person named
// themselves isn't asked about. Kept in a file, so a restart forgets none of it.
import { join } from "node:path";
import { readJson, STATE, writePrivate } from "./paths.ts";

type Talk = { readonly strangers: boolean; readonly hosts: readonly string[] };
export const OUTSIDE = join(STATE, "outside.json");
const HOSTS_MAX = 200;

/** Sites that only answer: what is asked there reaches nobody who could have written what was read. */
const ANSWERS =
	/^(((html|lite)\.)?duckduckgo\.com|wttr\.in|(geocoding-)?api\.open-meteo\.com|([a-z]{2,3}|simple)\.wikipedia\.org)$/;
export const onlyAnswers = (host: string): boolean => ANSWERS.test(host);

/** The host an address leads to, as the browser's own rules read it; `undefined`: none, or one spelled to mislead. */
export function hostOf(address: string): string | undefined {
	const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`);
	if (url === null || !/^https?:$/.test(url.protocol) || url.username !== "" || url.password !== "") return undefined;
	return /^[a-z\d-]+(\.[a-z\d-]+)*\.[a-z][a-z\d-]+$/.test(url.hostname)
		? url.hostname.replace(/^www\./, "")
		: undefined;
}

/** The hosts a person named in their own words. */
export const namedIn = (text: string): string[] =>
	[
		...text
			.slice(0, 20_000)
			.matchAll(/(?<![@\w.-])(?:https?:\/\/)?(?:[a-z\d-]+\.)+[a-z]{2,}(?=[/:?#\s,;.!)"'”]|$)[^\s"'<>]*/giu),
	]
		.map(([address]) => hostOf(address.replace(/[.,;:!?)”]+$/u, "")))
		.filter((host) => host !== undefined)
		.slice(0, 50);

export function outsiders() {
	const found = readJson(OUTSIDE);
	const talks = new Map<string, Talk>(
		Object.entries(typeof found === "object" && found !== null ? found : {}).filter(
			([, talk]) => typeof talk?.strangers === "boolean" && Array.isArray(talk.hosts),
		),
	);
	const of = (session: string): Talk => talks.get(session) ?? { strangers: false, hosts: [] };
	const put = (session: string, talk: Talk): void => {
		talks.set(session, talk);
		writePrivate(OUTSIDE, JSON.stringify(Object.fromEntries(talks)));
	};
	return {
		has: (session: string): boolean => of(session).strangers,
		/** Whether another conversation than `session` holds strangers' words, which reading it would bring over. */
		elsewhere: (session: string): boolean =>
			[...talks].some(([other, { strangers }]) => other !== session && strangers),
		came: (session: string): void => {
			if (!of(session).strangers) put(session, { ...of(session), strangers: true });
		},
		/** The person named or allowed `hosts` for `session`, and for no other. */
		allow: (session: string, hosts: readonly string[]): void => {
			const known = of(session).hosts;
			const all = [...new Set([...known, ...hosts])].slice(-HOSTS_MAX);
			if (all.length !== known.length) put(session, { ...of(session), hosts: all });
		},
		allowed: (session: string, hosts: readonly string[]): boolean =>
			hosts.length > 0 && hosts.every((host) => of(session).hosts.includes(host)),
		forget: (session: string): void => {
			if (talks.delete(session)) writePrivate(OUTSIDE, JSON.stringify(Object.fromEntries(talks)));
		},
	};
}
