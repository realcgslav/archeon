// Which models this Pi has for him, and which one answers.

import { type Ctx, type JsonValue, type PiRoamPrincipal, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type ProviderRows, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { allowed, automatic, idOfModel } from "./models.ts";
import { readConfig } from "./paths.ts";

/** The models sessions made in `workspace` may use, without those the person's config says to avoid. */
export async function modelRows(workspace: WorkspaceId, root: Ctx<PiRoamPrincipal>): Promise<ProviderRows[]> {
	const models = await root.get(SessionModels, { workspace, agents: "new" });
	await until(models.complete, (complete) => complete, root);
	if (models.list === undefined) throw new Error("archeon: may not list the models");
	return allowed(await models.list({}, root), readConfig().avoid);
}

/**
 * The model the person chose for this in the desktop's settings while it is still there, else an automatic one near
 * the model new sessions start with; `undefined`: nobody signed in to a model provider yet.
 */
export async function modelOf(
	asked: JsonValue | undefined,
	chat: boolean,
	workspace: WorkspaceId,
	root: Ctx<PiRoamPrincipal>,
): Promise<ModelChoice | undefined> {
	const rows = await modelRows(workspace, root);
	const wanted = rows
		.flatMap(({ provider, models }) =>
			models.map(({ model }) => ({ provider: provider as string, model: model as string })),
		)
		.find(({ provider, model }) => idOfModel(provider, model) === asked);
	const found = wanted ?? automatic(rows, chat, (await nearestDefaults(workspace, root)).model, readConfig().provider);
	return found === undefined ? undefined : ({ ...found, thinking: chat ? "low" : "medium" } as ModelChoice);
}
