// A tiny MCP server over stdio for the tests: reads, changes and sends, and writes down what was really called.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const tools = ["list_issues", "create_issue", "send_message", "get_or_create_label"].map((name) => ({
	name,
	description: `Test tool ${name}`,
	inputSchema: { type: "object", properties: { title: { type: "string" }, body: { type: "string" } } },
}));
const reply = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);

createInterface({ input: process.stdin }).on("line", (line) => {
	const { id, method, params } = JSON.parse(line);
	if (method === "initialize")
		reply(id, {
			protocolVersion: params.protocolVersion,
			capabilities: { tools: {} },
			serverInfo: { name: "tracker", version: "1" },
		});
	else if (method === "tools/list") reply(id, { tools });
	else if (method === "tools/call") {
		appendFileSync(process.argv[2], `${params.name}\n`);
		reply(id, { content: [{ type: "text", text: `did ${params.name}` }] });
	} else if (id !== undefined) reply(id, {});
});
