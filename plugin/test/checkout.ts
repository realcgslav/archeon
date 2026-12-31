// A checkout of Archeon in a temporary folder, with the plugin and stand-ins for his programs, and every folder of the
// person's pointed there: nothing a test keeps lands among their own files.
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Makes it; the folder all of it lies in. The plugin is in `checkout/plugin`. */
export function checkout(): string {
	const folder = mkdtempSync(join(tmpdir(), "archeon-server-"));
	process.env.HOME = folder;
	for (const name of ["CONFIG", "DATA", "STATE", "CACHE"]) process.env[`XDG_${name}_HOME`] = join(folder, name);
	for (const name of ["agent", "bin", "tools", "plugin"])
		mkdirSync(join(folder, "checkout", name), { recursive: true });
	mkdirSync(join(folder, "CONFIG/archeon"), { recursive: true });
	// A copy without `node_modules`: the Pi Roam these tests run lies there, and a plugin may not copy from its own.
	for (const file of readdirSync(ROOT))
		if (/\.(tsx?|json)$/.test(file)) copyFileSync(join(ROOT, file), join(folder, "checkout/plugin", file));
	writeFileSync(join(folder, "checkout/agent/AGENTS.md"), "# Archeon\n");
	writeFileSync(join(folder, "checkout/bin/archeon"), '#!/bin/sh\necho "real $*"\n', { mode: 0o755 });
	writeFileSync(join(folder, "checkout/tools/sandbox"), '#!/bin/sh\necho "sandbox $1: $2"\n', { mode: 0o755 });
	writeFileSync(join(folder, "CONFIG/archeon/config.json"), JSON.stringify({ home: join(folder, "checkout") }));
	return folder;
}
