// What a call does, in a word for the desktop's status, and whether it brings in what strangers wrote.

import { basename } from "node:path";
import { connectorOf } from "./connectors.ts";
import { NET } from "./online.ts";
import { absolute, HOME, MEMORY } from "./paths.ts";

/**
 * Whether a call brings in what others wrote: a connector's answer, or what an app shows. An earlier or another
 * conversation (`"talks"`) does when it holds such words itself.
 */
export function readsOthers(tool: string, args: Readonly<Record<string, unknown>>): "yes" | "no" | "talks" {
	if (bringsOthers(tool, args)) return "yes";
	const command = tool === "bash" && typeof args.command === "string" ? args.command : "";
	return tool === "pi__agent_to_agent__messages__answer" || /\barcheon\s+talks\b/.test(command.replace(/['"\\]/g, ""))
		? "talks"
		: "no";
}

const bringsOthers = (tool: string, args: Readonly<Record<string, unknown>>): boolean =>
	connectorOf(tool) !== undefined ||
	(tool === "bash" &&
		typeof args.command === "string" &&
		/\b(app|watcher)\b/.test(args.command) &&
		/archeon/.test(args.command));

/** What a call does, as the desktop's status names it; `label`: the connector's name. */
export function stepOf(tool: string, args: Readonly<Record<string, unknown>>): { step: string; label?: string } {
	const text = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : "");
	const connector = connectorOf(tool);
	if (connector !== undefined) return { step: "connector", label: connector.name.slice(0, 80) };
	if (tool.startsWith("pi__subagents__")) return { step: "agents" };
	const command = text("command");
	if (/^window-[\w-]+\.png$/.test(basename(text("path")))) return { step: "look" };
	const app = /\barcheon\s+app\s+[a-z]+(?:\s+(?:'([^']*)'|"([^"]*)"|([^\s'"-][^\s;&|]*)))?/.exec(command);
	if (app !== null) {
		const label = (app[1] ?? app[2] ?? app[3] ?? "").slice(0, 80);
		return label === "" ? { step: "app" } : { step: "app", label };
	}
	const own = /\barcheon\s+(memory|talks|remind|calendar|music|desk|open|watcher|connector|mail)\b/.exec(command)?.[1];
	if (own === "memory" || own === "talks") return { step: "notes" };
	if (own !== undefined) return { step: /^(watcher|connector|mail)$/.test(own) ? "connector" : own };
	if (absolute(text("path") || "/", HOME).startsWith(`${MEMORY}/`)) return { step: "notes" };
	if (/^\s*#\s*CHANGE/.test(command) || tool === "write" || tool === "edit") return { step: "change" };
	if (NET.test(command)) return { step: "web" };
	return { step: tool === "bash" || tool === "read" ? "here" : "think" };
}
