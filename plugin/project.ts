// The Archeon project in Pi: his conversations live there, behind its guard, with his rules in its folder.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	type Ctx,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	SelectionList,
	type SessionId,
	ThingsList,
	type TypedPath,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, People, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { allowedAt, type GuardAt, takeOver } from "./allowed.ts";
import { GuardKind } from "./contract.ts";
import { followed, readConfig } from "./paths.ts";
import { archeonPlugin } from "./plugin.ts";
import type { Talk } from "./talks.ts";

const PROJECT = "Archeon";

/** The project's workspaces of kind Project, for finding Archeon by its name. */
export const Projects = archeonPlugin.selection("projects", { kinds: [Project], depth: "everything", sort: [] });

/** The project's conversations. */
export const Talks = archeonPlugin.selection("talks", { kinds: [SessionWorkspace], depth: "everything", sort: [] });

/** The Archeon project's conversations. */
export async function talks(runtime: ServerRuntime, root: Ctx<PiRoamPrincipal>): Promise<Talk[]> {
	const list = await root.get(SelectionList, {
		screen: archeonPlugin.id("ours"),
		selection: Talks.name,
		workspace: (await projectMade(runtime, root)).project as WorkspaceId,
	});
	const { rows } = await until(list.list, () => true, root);
	return rows.map((row) => ({ id: String(row.row), name: row.name, touched: Number(row.touchedAt) }));
}

/** The Archeon project, found by its name; `undefined`: none yet. */
export async function projectOf(root: Ctx<PiRoamPrincipal>): Promise<WorkspaceId | undefined> {
	const pi = await (await root.get(Things, {})).pi({}, root);
	const list = await root.get(SelectionList, {
		screen: archeonPlugin.id("find"),
		selection: Projects.name,
		workspace: pi,
	});
	const { rows } = await until(list.list, () => true, root);
	return rows.find((row) => row.name.trim().toLowerCase() === PROJECT.toLowerCase())?.row as WorkspaceId | undefined;
}

/** Where his sessions live, or will live: what reaches there reaches him. */
export const placeOf = async (root: Ctx<PiRoamPrincipal>): Promise<WorkspaceId> =>
	(await projectOf(root)) ?? (await (await root.get(Things, {})).pi({}, root));

/** The project being made now, so two asking at once get one. */
let making: Promise<{ project: string; made: boolean }> | undefined;

/** The Archeon project with its guard, made on first use: its folder is the checkout's `agent`, with his rules. */
export function projectMade(
	runtime: ServerRuntime,
	root: Ctx<PiRoamPrincipal>,
): Promise<{ project: string; made: boolean }> {
	making ??= (async () => {
		const found = await projectOf(root);
		if (found !== undefined) return { project: found, made: false };
		const home = homeOf(runtime);
		if (home === "") throw new Error('archeon: no "home" in ~/.config/archeon/config.json: run install.sh');
		const things = await root.get(Things, {});
		const person = await things.owner({}, root);
		const { workspace } = await makeWorkspace(
			things,
			Project,
			{
				workspace: await things.pi({}, root),
				name: PROJECT,
				input: { folder: join(home, "agent") as TypedPath },
				by: { kind: "person", person },
			},
			root,
		);
		await guard(things, workspace, person, root);
		return { project: workspace, made: true };
	})().finally(() => {
		making = undefined;
	});
	return making;
}

/**
 * The folder Archeon is installed in: what `install.sh` wrote, else the checkout this plugin lies in; `""`: unknown.
 * A copy Pi fetched from GitHub doesn't count: Pi replaces it at each update, and it has no desktop part running.
 */
export function homeOf(runtime: ServerRuntime): string {
	const rows = runtime.plugins.rows();
	const row = rows.byName(archeonPlugin.name);
	const here = row === undefined ? undefined : rows.location(row.plugin, row.root)?.dir;
	const beside = here === undefined ? undefined : dirname(followed(here));
	const kept = beside === undefined || beside.startsWith(`${followed(runtime.dataDir)}/`);
	for (const home of [readConfig().home, kept ? undefined : beside])
		if (home !== undefined && existsSync(join(home, "agent/AGENTS.md"))) return home;
	return "";
}

/** The person's name in Pi, as an author. */
export async function nameOf(person: PersonId, root: Ctx<PiRoamPrincipal>): Promise<string> {
	try {
		const people = await root.get(People, {});
		return (await people.persons.ofIds.page({ persons: [person] }, 1, root)).items[0]?.name || "You";
	} catch {
		return "You";
	}
}

/** The project's guard, made when it has none: somebody may have removed it in Settings. */
export async function guard(
	things: Reference<typeof Things>,
	workspace: WorkspaceId,
	person: PersonId,
	root: Ctx<PiRoamPrincipal>,
): Promise<GuardAt> {
	const held = await root.get(ThingsList, { workspace, kind: GuardKind.name, from: "" });
	const { rows } = await until(held.list, () => true, root);
	const there = rows.filter((row) => !row.hidden).map((row) => idOf(GuardKind, row));
	const thing =
		there.find((id) => id !== undefined) ??
		(
			await makeThing(
				things,
				GuardKind,
				{ workspace, name: "Archeon's guard", input: {}, by: { kind: "person", person } },
				root,
			)
		).thing;
	return { workspace, thing };
}

/** Whose Pi this is: his conversations are theirs. */
export const personOf = async (root: Ctx<PiRoamPrincipal>): Promise<PersonId> =>
	(await root.get(Things, {})).owner({}, root);

/** The tools allowed for good, as people read them. */
export const allowedNames = async (runtime: ServerRuntime, root: Ctx<PiRoamPrincipal>): Promise<string[]> =>
	(await allowedAt(await guardThere(runtime, root), root)).map(({ name, tool }) =>
		name === "" ? tool : `${name}: ${tool}`,
	);

/** The guard of the project, with the project when that isn't there yet. */
export async function guardThere(runtime: ServerRuntime, root: Ctx<PiRoamPrincipal>): Promise<GuardAt> {
	const workspace = (await projectMade(runtime, root)).project as WorkspaceId;
	const things = await root.get(Things, {});
	const at = await guard(things, workspace, await things.owner({}, root), root);
	await takeOver(at, root);
	return at;
}

/** The page of session `session`. */
export const urlOf = (runtime: ServerRuntime, session: SessionId): string => `${baseOf(runtime)}/at/w/${session}`;

/** Where this Pi is reached from the desktop. */
export const baseOf = (runtime: ServerRuntime): string =>
	readConfig().url ?? `http://127.0.0.1:${runtime.listening()?.port ?? 8799}`;
