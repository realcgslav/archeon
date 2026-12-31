import assert from "node:assert/strict";
import { it } from "node:test";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { allowed, automatic } from "../models.ts";

const row = (provider: string, models: Record<string, [number, number]>): ProviderRows =>
	({
		provider,
		name: provider,
		providerName: provider,
		models: Object.entries(models).map(([model, [input, output]]) => ({
			model,
			name: model,
			reasoning: true,
			thinkingLevels: ["off"],
			contextWindow: 200_000,
			cost: { input, output, cacheRead: 0, cacheWrite: 0 },
		})),
	}) as unknown as ProviderRows;

const anthropic = row("a", {
	"claude-opus-4-5": [5, 25],
	"claude-sonnet-4-20250514": [3, 15],
	"claude-sonnet-4-5-20250929": [3, 15],
	"claude-haiku-4-5": [1, 5],
	"claude-3-5-haiku-20241022": [0.8, 4],
});
const openai = row("o", {
	"gpt-4o": [2.5, 10],
	"gpt-4o-mini": [0.15, 0.6],
	"gpt-5.2": [1.75, 14],
	"gpt-5.2-pro": [21, 168],
	"gpt-5-mini": [0.25, 2],
	"gpt-5-nano": [0.05, 0.4],
});
const google = row("g", {
	"gemini-2.5-pro": [1.25, 10],
	"gemini-2.5-flash": [0.3, 2.5],
	"gemini-3-pro-preview": [2, 12],
	"gemini-embedding-001": [0.1, 0],
});
const local = row("l", { "qwen2.5-coder:7b": [0, 0] });
const router = row("r", {
	"openai/gpt-5.2": [1.75, 14],
	"anthropic/claude-sonnet-4.5": [3, 15],
	"anthropic/claude-haiku-4.5": [1, 5],
	"zz/flash-99": [0, 0],
});

it("takes a quick model to talk and a stronger one to look, from any provider", () => {
	for (const [rows, quick, strong] of [
		[anthropic, "claude-haiku-4-5", "claude-sonnet-4-5-20250929"],
		[openai, "gpt-5-mini", "gpt-5.2"],
		[google, "gemini-2.5-flash", "gemini-2.5-pro"],
		[local, "qwen2.5-coder:7b", "qwen2.5-coder:7b"],
		[router, "anthropic/claude-haiku-4.5", "anthropic/claude-sonnet-4.5"],
	] as const) {
		assert.equal(automatic([rows], true)?.model, quick);
		assert.equal(automatic([rows], false)?.model, strong);
	}
	assert.equal(automatic([], true), undefined);
	assert.equal(automatic([row("x", {})], true), undefined);
});

it("stays with the provider new sessions start with, or the one the config names", () => {
	assert.equal(automatic([openai, anthropic], true, { provider: "a", model: "claude-opus-4-5" })?.provider, "a");
	assert.equal(automatic([openai, anthropic], true, { provider: "a", model: "x" }, "o")?.provider, "o");
	assert.equal(automatic([router], false, { provider: "r", model: "openai/gpt-5.2" })?.model, "openai/gpt-5.2");
});

it("never offers what the person avoids", () => {
	assert.deepEqual(
		allowed([anthropic, openai], ["GPT", "a-nope"]).map(({ models }) => models.length),
		[5, 0],
	);
	assert.deepEqual(
		allowed([anthropic, openai], ["o"]).map(({ provider }) => provider),
		["a"],
	);
});
