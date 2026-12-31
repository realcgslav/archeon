// Where Archeon keeps his files, by the XDG folders, so a test (or another Pi) can have its own.
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

export const HOME = homedir();
const xdg = (name: string, fallback: string): string => {
	const set = process.env[name];
	return set !== undefined && isAbsolute(set) ? set : join(HOME, fallback);
};
/** The token, the config and the tools allowed for good. */
export const CONFIG = join(xdg("XDG_CONFIG_HOME", ".config"), "archeon");
/** The conversation kept and the list of conversations. */
export const STATE = process.env.ARCHEON_STATE || join(xdg("XDG_STATE_HOME", ".local/state"), "archeon");
const DATA = join(xdg("XDG_DATA_HOME", ".local/share"), "archeon");
export const MEMORY = process.env.ARCHEON_MEMORY || join(DATA, "memory");
export const SCRATCH = join(DATA, "scratch");
/** The recipes of what he watches, and the connectors he wrote. */
export const WATCHERS = join(DATA, "watchers");
export const CONNECTORS = join(DATA, "connectors");

/** `~/x` and relative paths (from `base`) as absolute ones. */
export const absolute = (path: string, base: string): string =>
	path === "~" || path.startsWith("~/") ? join(HOME, path.slice(1)) : resolve(base, path);

/** `path` with its links followed as far as it exists. */
export function followed(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		const parent = dirname(path);
		return parent === path ? path : join(followed(parent), basename(path));
	}
}

/** What `config.json` says; every field is optional. */
export type Config = {
	/** Where the desktop finds Pi. */
	readonly url?: string;
	/** The folder Archeon is installed in (the checkout). */
	readonly home?: string;
	/** The model provider automatic choices come from: its id or its name. */
	readonly provider?: string;
	/** Words of providers or models never offered nor chosen. */
	readonly avoid?: readonly string[];
};

export function readJson(file: string): unknown {
	try {
		return JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
}

export function readConfig(): Config {
	const found = readJson(join(CONFIG, "config.json"));
	if (typeof found !== "object" || found === null) return {};
	const { url, home, provider, avoid } = found as Record<string, unknown>;
	return {
		...(typeof url === "string" && /^https?:\/\//.test(url) ? { url: url.replace(/\/+$/, "") } : {}),
		...(typeof home === "string" && isAbsolute(home) ? { home: resolve(home) } : {}),
		...(typeof provider === "string" ? { provider } : {}),
		...(Array.isArray(avoid) ? { avoid: avoid.filter((word) => typeof word === "string" && word !== "") } : {}),
	};
}

/** Writes `value` whole or not at all, for this user alone. */
export function writePrivate(file: string, value: string): void {
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	writeFileSync(`${file}.part`, value, { mode: 0o600 });
	renameSync(`${file}.part`, file);
}
