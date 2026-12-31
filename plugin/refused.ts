// A refusal a program can act on: a code that stays, and words that may change.

import type { JsonValue } from "@earendil-works/pi-roam/v1";
import { HttpFailure, type HttpResponse } from "@earendil-works/pi-roam/v1/server";

/** Each code with the HTTP status it answers. */
const CODES = {
	"bad-request": 400,
	"not-found": 404,
	/** The program isn't the one the person was shown. */
	changed: 409,
	/** A recipe, a name or an answer that can't be used. */
	unusable: 422,
	/** The connector or the tool behind it didn't do its part. */
	unavailable: 502,
} as const;
export type Code = keyof typeof CODES;

export class Refused extends Error {
	readonly code: Code;
	/** More the caller is told, such as the tools there are. */
	readonly more: { readonly [key: string]: JsonValue };
	constructor(code: Code, message: string, more: { readonly [key: string]: JsonValue } = {}) {
		super(message);
		this.code = code;
		this.more = more;
	}
}

/** What `run` answers, or its refusal; anything else that fails is Pi's or the connector's. */
export async function answered(run: () => Promise<JsonValue>): Promise<HttpResponse> {
	try {
		return { kind: "json", value: await run() };
	} catch (error) {
		// A body that is no JSON, or too large: Pi answers that itself.
		if (error instanceof HttpFailure) throw error;
		const refused =
			error instanceof Refused
				? error
				: new Refused("unavailable", error instanceof Error ? error.message.slice(0, 500) : "failed");
		const { code, message, more } = refused;
		return { kind: "json", status: CODES[code], value: { error: message, code, ...more } };
	}
}
