// Reading JSON that came from outside.
import type { JsonValue } from "@earendil-works/pi-roam/v1";

/** `value` as a JSON object's fields; anything else has none. */
export function fields(value: JsonValue | undefined): Readonly<Record<string, JsonValue>> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, JsonValue>)
		: {};
}

export const word = (value: JsonValue | undefined, max: number): string =>
	typeof value === "string" ? value.slice(0, max).replaceAll("<", "‹").replaceAll(">", "›") : "";
