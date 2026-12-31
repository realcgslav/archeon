// What the gate answers about a call, and what it goes by.
import type { ASK_KINDS } from "./contract.ts";
import type { Lang } from "./texts.ts";

export type AskKind = (typeof ASK_KINDS)[number];

/** What to ask, in words the person reads: `why` the headline, `what` the body. */
export type Ask = {
	readonly kind: AskKind;
	readonly what: string;
	readonly why: string;
	/** Asked one by one, also after a yes for the whole task. */
	readonly serious: boolean;
	/** The person may allow this tool for good. */
	readonly always?: boolean;
	/** What it goes online to: a yes holds for these hosts as long as the conversation goes on. */
	readonly hosts?: readonly string[];
	/** Events it removes, by id: the bubble names them, looked up in the calendar itself (`calendar.ts`). */
	readonly events?: readonly string[];
	/** The words to run after a yes instead of the ones written: bound to what the person was shown. */
	readonly bound?: readonly string[];
};

/** What to do with a call: run it (`command`: as this command instead), ask first, or refuse. */
export type Decision =
	| { readonly ask: false; readonly command?: string }
	| ({
			readonly ask: true;
			readonly command?: string;
			/** The path shown, for the one given. */
			readonly path?: string;
	  } & Ask)
	| { readonly block: string };

export type Around = {
	/** The conversation holds what others wrote, so what goes online could carry something out. */
	readonly outside?: boolean;
	readonly lang?: Lang;
	/** The folder Archeon is installed in; `""`: unknown. */
	readonly home?: string;
};
