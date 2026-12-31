// Made-up mail servers of three shapes, over stdio: node mail.mjs lines|gmail|search <mails.json> <calls>. The mails are
// read at each call, so a test adds one by writing the file.
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [, , shape, file, log] = process.argv;
const mails = () => JSON.parse(readFileSync(file, "utf8"));
const text = (value, isError = false) => ({
	content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
	...(isError ? { isError } : {}),
});
const object = (properties, required = []) => ({ type: "object", properties, required });
const string = { type: "string" };
const number = { type: "integer" };

const shapes = {
	// Holds the call until something is there after the cursor; answers in lines.
	lines: {
		wait_for_news: {
			inputSchema: object({ seconds: number, cursor: string }),
			run: async ({ seconds = 1, cursor }) => {
				const all = () => mails().map((mail, i) => ({ ...mail, n: i + 1 }));
				if (cursor === undefined) return text(`Cursor: ${all().length}`);
				if (!/^\d+$/.test(cursor) || Number(cursor) > all().length) return text("Unknown cursor", true);
				for (const end = Date.now() + seconds * 1000; ; ) {
					if (Number(cursor) > all().length) return text("Unknown cursor", true);
					const news = all().filter(({ n }) => n > Number(cursor));
					if (news.length > 0 || Date.now() > end)
						return text(
							[
								`${news.length} new`,
								...news.map(({ id, date, from, subject }) => `[${id}] ${date} | ${from} | ${subject}`),
								`Cursor: ${all().length}`,
							].join("\n"),
						);
					await new Promise((done) => setTimeout(done, 50));
				}
			},
		},
		read_mail: {
			inputSchema: object({ id: string }, ["id"]),
			run: ({ id }) => text(mails().find((mail) => mail.id === id)?.body ?? "none"),
		},
		send_mail: { inputSchema: object({ to: string, body: string }), run: () => text("sent") },
	},
	// Lists ids, and reads each apart, as Gmail's own API answers.
	gmail: {
		search_messages: {
			description: "Searches Gmail with its own operators, such as in:inbox is:unread",
			inputSchema: object({ query: string, maxResults: number }, ["query"]),
			run: () =>
				text({
					messages: mails()
						.toReversed()
						.map(({ id, labels = [] }) => ({ id, threadId: `t${id}`, labelIds: ["INBOX", ...labels] })),
					resultSizeEstimate: mails().length,
				}),
		},
		get_message: {
			inputSchema: object({ messageId: string }, ["messageId"]),
			run: ({ messageId }) => {
				const { from, subject, date, body } = mails().find(({ id }) => id === messageId);
				const headers = Object.entries({ From: from, Subject: subject, Date: date }).map(([name, value]) => ({
					name,
					value,
				}));
				return text({ id: messageId, snippet: body, payload: { headers } });
			},
		},
		delete_message: { inputSchema: object({ messageId: string }), run: () => text("deleted") },
	},
	// Nothing but a search that wants its words, with no dates and names of its own.
	search: {
		find: {
			inputSchema: object({ words: string }, ["words"]),
			run: () =>
				text(
					mails()
						.toReversed()
						.map(({ id, from, subject, body }) => ({
							ref: { no: id },
							who: { name: from, email: "x@y.z" },
							about: subject,
							bit: body,
						})),
				),
		},
		purge: { inputSchema: object({}), run: () => text("purged") },
	},
};

const send = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
createInterface({ input: process.stdin }).on("line", async (line) => {
	const { id, method, params } = JSON.parse(line);
	const tools = shapes[shape];
	if (method === "initialize")
		send(id, {
			protocolVersion: params.protocolVersion,
			capabilities: { tools: {} },
			serverInfo: { name: shape, version: "1" },
		});
	else if (method === "tools/list")
		send(id, {
			tools: Object.entries(tools).map(([name, { description = "", inputSchema }]) => ({
				name,
				description,
				inputSchema,
			})),
		});
	else if (method === "tools/call") {
		appendFileSync(log, `${params.name} ${JSON.stringify(params.arguments)}\n`);
		send(id, await tools[params.name].run(params.arguments ?? {}));
	} else if (id !== undefined) send(id, {});
});
