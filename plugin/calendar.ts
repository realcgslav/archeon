// The event behind an id, so the question before removing it says which one it is. Asked of his own program, not of the
// agent, whose word for it could be wrong.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dayOf } from "./archeon-commands.ts";
import { cut, visible } from "./connectors.ts";
import { fields } from "./json.ts";
import { type Lang, textsOf } from "./texts.ts";

const run = promisify(execFile);

/** What the event `id` is, in the person's words, or that nobody could look it up. */
export async function eventNamed(id: string, home: string, lang: Lang): Promise<string> {
	const texts = textsOf(lang);
	try {
		const { stdout } = await run(`${home}/bin/archeon`, ["calendar", "show", id], { timeout: 15_000 });
		const event = fields(JSON.parse(stdout));
		if (typeof event.title !== "string" || typeof event.from !== "string") throw new Error("no event");
		const { from, to } = event;
		return [
			cut(visible(event.title.replace(/\s+/g, " ").trim()), 300) || texts.noTitle,
			dayOf(from, lang),
			...(typeof to === "string" && to !== from ? [`– ${dayOf(to, lang)}`] : []),
			"",
			`${texts.calendar}: ${cut(visible(String(event.calendar)), 100)}`,
			...(event.repeats === true ? [texts.repeats] : []),
		].join("\n");
	} catch {
		return texts.eventUnknown(cut(visible(id), 300));
	}
}
