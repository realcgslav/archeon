// The desktop's routes (docs/plugin.md lists them). Each is for a program of this user's on this machine alone
// (`door.ts`), and each answers a refusal with a code (`refused.ts`).
import type { Ctx, JsonValue, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type HttpRequest, type HttpResponse, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { allowForGood } from "./allowed.ts";
import { connector, connectors } from "./connector-admin.ts";
import { FRESH, keep, readKept, say } from "./conversation.ts";
import type { Desk } from "./desk.ts";
import { isToken, ownRequest, ownToken } from "./door.ts";
import { fields, word } from "./json.ts";
import { modelRows } from "./model-choice.ts";
import { idOfModel } from "./models.ts";
import type { Tried } from "./news.ts";
import { namedIn } from "./outside.ts";
import { asksAnew } from "./phrases.ts";
import { archeonPlugin } from "./plugin.ts";
import { allowedNames, baseOf, guardThere, placeOf, projectMade, projectOf, talks } from "./project.ts";
import { filesOf } from "./prompt.ts";
import { answered, Refused } from "./refused.ts";
import { exchanges, forgetOthers } from "./talks.ts";
import { textsOf } from "./texts.ts";
import { WATCHER_NAME } from "./watchers.ts";

type Root = Parameters<Parameters<ServerRuntime["host"]["root"]>[0]>[0];
type Run = (request: HttpRequest, ctx: Ctx) => Promise<JsonValue>;
/** How long a poll waits for something to tell. */
const POLL = 25_000;

export function routes(runtime: () => ServerRuntime, desk: Desk) {
	const { asks, events, news, outside, runs } = desk;
	const token = ownToken();
	/** One message of the person's at a time: two at once would each begin a conversation. */
	let saying: Promise<unknown> = Promise.resolve();
	const asServer = <T>(run: (root: Root) => Promise<T>, ctx: Ctx): Promise<T> => runtime().host.root(run, ctx);

	const all: Record<string, Run> = {
		"POST say": async (request, ctx): Promise<JsonValue> => {
			const body = fields(await request.json(100_000));
			desk.speak(body.lang === "pl" ? "pl" : "en");
			const text = typeof body.text === "string" ? body.text : "";
			const anew = asksAnew(text);
			if (anew !== undefined) {
				keep(readKept(), FRESH);
				// Only that and nothing more: the desktop answers itself, and the next words begin the conversation.
				if (anew === "" && body.window === undefined && filesOf(body).length === 0) return { fresh: true };
			}
			const said = saying.then(() =>
				say(
					runtime(),
					body,
					desk.lang(),
					(session) => {
						asks.newTask(session);
						// Who wrote and what about are strangers' words, and so is what a window shows.
						if (body.news !== undefined || body.window !== undefined) outside.came(session);
						outside.allow(session, namedIn(text));
					},
					ctx,
				),
			);
			saying = said.catch(() => null);
			const session = await said;
			if (session === undefined) {
				const url = `${baseOf(runtime())}/`;
				events.tell({
					type: "answer",
					text: textsOf(desk.lang()).noModel,
					url,
					glad: false,
					problem: "model",
				});
				return { problem: "model", url };
			}
			runs.follow(runtime(), session);
			return { session };
		},

		"GET events": async (request) => {
			const { query } = request;
			if (query.get("news") === "1") {
				const lang = query.get("lang");
				news.want(lang === "pl" || lang === "en" ? lang : undefined, query.get("model") ?? "");
			}
			const after = query.get("after") ?? "";
			// A creature that just woke hears what still waits for it, not what it missed.
			if (!/^\d+$/.test(after)) return { next: events.last(), events: asks.events() };
			const told = await events.since(Number(after), POLL);
			return { next: events.last(), events: told };
		},

		"POST answer": async (request, ctx) => {
			const { request: question, allow, all, always } = fields(await request.json(4_000));
			const ask = asks.get(String(question));
			if (ask === undefined) throw new Refused("not-found", "this question isn't open any more");
			if (typeof allow !== "boolean") throw new Refused("bad-request", "allow: true or false");
			if (allow && always === true && ask.always)
				await asServer(async (root) => allowForGood(await guardThere(runtime(), root), ask.known, root), ctx);
			for (const one of asks.answered(ask, { allow, all: all === true, always: always === true }))
				await desk.give(one, allow, ctx);
			return {};
		},

		"POST stop": async (_request, ctx) => {
			for (const session of runs.all()) {
				asks.newTask(session);
				runs.stopping(session);
				await asServer(async (root) => (await root.get(SessionControl, { session })).stop({}, root), ctx);
				// Stopping ends the parked calls; none is asked about while that takes a moment.
				for (const ask of asks.of(session)) asks.drop(ask.question);
			}
			return {};
		},

		"POST fresh": async () => {
			keep(readKept(), FRESH);
			return {};
		},

		"POST setup": (_request, ctx) => asServer((root) => projectMade(runtime(), root), ctx),

		"GET models": (_request, ctx) =>
			asServer(
				async (root) => ({
					models: (await modelRows(await placeOf(root), root)).flatMap(({ provider, name, models }) =>
						models.map((model) => ({
							id: idOfModel(provider, model.model),
							name: model.name || model.model,
							provider: name,
						})),
					),
				}),
				ctx,
			),

		"GET connectors": (_request, ctx) =>
			asServer(
				async (root) => ({
					connectors: await connectors(root),
					allowed: (await projectOf(root)) === undefined ? [] : await allowedNames(runtime(), root),
					url: `${baseOf(runtime())}/at/w/${await (await root.get(Things, {})).pi({}, root)}/settings`,
				}),
				ctx,
			),

		"GET talks": (_request, ctx) =>
			asServer(async (root) => {
				const there = (await talks(runtime(), root)).filter(({ id }) => !news.judges(id));
				forgetOthers(there);
				return (await exchanges(there, root)) as unknown as JsonValue;
			}, ctx),

		"POST watcher": async (request): Promise<JsonValue> => {
			const body = fields(await request.json(30_000));
			const name = word(body.name, 40);
			if (body.action === "list") return { watchers: news.list() };
			if (body.action === "remove") return { removed: news.remove(name) };
			if (body.action !== "try" && body.action !== "add")
				throw new Refused("bad-request", "action: list, try, add or remove");
			const connector = word(body.connector, 200);
			const saved = name === "" ? news.nameFor(connector) : name;
			if (!WATCHER_NAME.test(saved)) throw new Refused("unusable", "name: a-z, 0-9 and -");
			const tried = await news.tried(connector, body.recipe);
			if (body.action === "try") return { ...shown(tried), recipe: tried.recipe as never };
			news.add(saved, tried.recipe);
			return { ...shown(tried), watcher: news.list().find((one) => fields(one).name === saved) ?? null };
		},

		"POST connector": async (request, ctx) => {
			const body = fields(await request.json(200_000));
			return asServer(async (root) => {
				const { project } = await projectMade(runtime(), root);
				return connector(body, project as WorkspaceId, root);
			}, ctx);
		},
	};

	return Object.fromEntries(
		Object.entries(all).map(([name, run]) => {
			const [method, path] = name.split(" ") as [string, string];
			const handler = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> =>
				ownRequest(request) && isToken(request.headers.get("authorization"), token)
					? answered(() => run(request, ctx))
					: { kind: "error", status: 403 };
			return [`${method} ${archeonPlugin.route(path)}`, { public: true as const, handler }];
		}),
	);
}

/** What trying a recipe found, as the person or the agent sees it. */
const shown = ({ items, note, answer }: Tried): { readonly [key: string]: JsonValue } => ({
	sample: items.map(({ id, from, subject, text }) => ({ id, from, subject, text: text.slice(0, 200) })),
	...(note === undefined ? {} : { note }),
	...(answer === undefined ? {} : { answer }),
});
