// Which model answers when the person chose none. Any provider works, so this goes by what model names have in common
// (a small sibling, a version) and by price, not by a list of models that would be old in a month.
import type { ModelInfo, ProviderRows } from "@earendil-works/pi-roam/v1/providers";

/** `<provider>/<model>`: a model's own id may hold slashes, a provider's doesn't. */
export const idOfModel = (provider: string, model: string): string => `${provider}/${model}`;

const SMALL = /\b(haiku|flash|mini|small|lite|fast|instant|turbo|air|highspeed)\b/i;
/** Too small to follow his rules, or made for something else than talking. */
const UNFIT =
	/\b(nano|tiny|micro|embed\w*|audio|realtime|tts|transcribe|image|vision-only|guard|safeguard|moderation|ocr|deep-research|search|[1-8](\.\d+)?b)\b/i;
const TRIAL = /\b(preview|exp|experimental|beta|alpha|latest|free)\b/i;
/** Whose models to prefer where one login offers many makers' (`anthropic/claude-…`). */
const MAKERS = ["anthropic", "openai", "google", "mistralai", "x-ai", "moonshotai", "z-ai", "qwen", "meta-llama"];

/** `claude-sonnet-4-5-20250929` → 4.5; dates and sizes are no versions. */
function versionOf(model: string): number {
	const found = /(?:^|[^\d.])(\d{1,2})(?:[.-](\d{1,2}))?(?![\d.]*[bk\d])/i.exec(
		model.replace(/\d{4}-\d{2}-\d{2}|\d{4,}/g, ""),
	);
	return found === null ? 0 : Number(found[1]) + Number(found[2] ?? 0) / 100;
}

const priceOf = ({ cost }: ModelInfo): number => cost.input + cost.output;
const makerOf = (model: string): string => (model.includes("/") ? model.slice(0, model.indexOf("/")) : "");

/**
 * The model of `rows` for a quick talk (`chat`), or for looking at windows and files: `near`, the model new sessions
 * start with, says whose models to take, so a login the person never chose is never used on its own.
 */
export function automatic(
	rows: readonly ProviderRows[],
	chat: boolean,
	near?: { readonly provider: string; readonly model: string } | null,
	provider?: string,
): { provider: string; model: string } | undefined {
	const row =
		rows.find(
			(one) => provider !== undefined && [one.provider, one.name, one.providerName].includes(provider as never),
		) ??
		rows.find((one) => one.provider === near?.provider && one.models.length > 0) ??
		rows.find((one) => one.models.length > 0);
	if (row === undefined) return undefined;
	const maker =
		row.provider === near?.provider && makerOf(near.model) !== ""
			? makerOf(near.model)
			: MAKERS.find((name) => row.models.some(({ model }) => makerOf(model) === name));
	const fit = (model: ModelInfo) => !UNFIT.test(model.model) && model.contextWindow >= 60_000;
	let known = row.models.filter((model) => maker === undefined || makerOf(model.model) === maker);
	if (known.some(fit)) known = known.filter(fit);
	else if (row.models.some(fit)) known = row.models.filter(fit);
	const small = known.filter((model) => SMALL.test(model.model));
	const big = known.filter((model) => !SMALL.test(model.model));
	// The middle of the family: the newest that isn't its dearest class.
	const middle = big.filter((model) => priceOf(model) <= 20);
	const from = chat ? (small.length > 0 ? small : known) : middle.length > 0 ? middle : big.length > 0 ? big : known;
	const cheap = chat && small.length === 0;
	const [best] = [...from].sort(
		(a, b) =>
			(cheap ? priceOf(a) - priceOf(b) : 0) ||
			Number(TRIAL.test(a.model)) - Number(TRIAL.test(b.model)) ||
			versionOf(b.model) - versionOf(a.model) ||
			(chat ? priceOf(a) - priceOf(b) : priceOf(b) - priceOf(a)) ||
			a.model.length - b.model.length,
	);
	return best === undefined ? undefined : { provider: row.provider, model: best.model };
}

/** The rows without what the person's `avoid` words name. */
export function allowed(rows: readonly ProviderRows[], avoid: readonly string[] = []): ProviderRows[] {
	const avoided = (...names: string[]) =>
		avoid.some((word) => names.some((name) => name.toLowerCase().includes(word.toLowerCase())));
	return rows
		.filter((row) => !avoided(row.name, row.providerName))
		.map((row) => ({ ...row, models: row.models.filter((model) => !avoided(model.model, model.name)) }));
}
