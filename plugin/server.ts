// Archeon on Pi's server: the routes his desktop part talks to, the guard over his sessions, and what both work on.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, ServerRuntime, serveRequestTypes, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { Question } from "./contract.ts";
import { desk } from "./desk.ts";
import { serveGate, serveGuard } from "./guard.ts";
import { STATE } from "./paths.ts";
import { archeonPlugin } from "./plugin.ts";
import { Projects, Talks } from "./project.ts";
import { routes } from "./routes.ts";

export default defineFacet((host, self) => {
	// Written by 0.1: where Pi keeps its databases, which nobody reads any more.
	rmSync(join(STATE, "talks-list.json"), { force: true });
	let live: (() => ServerRuntime) | undefined;
	const runtime = (): ServerRuntime => {
		if (live === undefined) throw new Error("archeon: Pi is still starting");
		return live();
	};
	const his = desk(runtime);

	serveSelections(host, [Projects, Talks]);
	serveRequestTypes(self, [Question]);
	serveGuard(host);
	serveGate(host, his);
	self.contribute(SessionRemoved, async (session) => his.forget(session));
	contribute(host, archeonPlugin.id("desktop"), (self) => {
		const values = self.registry(ServerRuntime);
		live = () => values.value;
		self.contribute(Http, { routes: routes(runtime, his) });
	});
});
