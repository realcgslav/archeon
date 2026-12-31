// What the desktop hears: events in order, held for it as a long poll.
import type { JsonValue } from "@earendil-works/pi-roam/v1";

export type Event = { readonly type: string; readonly [key: string]: JsonValue };
const KEPT = 200;

export function feed() {
	const events: { readonly at: number; readonly event: Event }[] = [];
	const waiting = new Set<() => void>();
	let last = Date.now();
	/** Resolves at the next event, or after `ms`. */
	const next = (ms: number): Promise<void> =>
		new Promise((done) => {
			const end = () => {
				clearTimeout(timer);
				waiting.delete(end);
				done();
			};
			const timer = setTimeout(end, ms);
			waiting.add(end);
		});
	return {
		tell: (event: Event): void => {
			events.push({ at: ++last, event });
			events.splice(0, Math.max(0, events.length - KEPT));
			for (const wake of [...waiting]) wake();
		},
		last: (): number => last,
		/** The events after `after`, once there are any, or none after `ms`. */
		since: async (after: number, ms: number): Promise<Event[]> => {
			const fresh = () => events.filter(({ at }) => at > after).map(({ event }) => event);
			if (fresh().length === 0) await next(ms);
			return fresh();
		},
	};
}
export type Feed = ReturnType<typeof feed>;
