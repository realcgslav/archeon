// A conversation's entries as exchanges, and how they are cut.
import assert from "node:assert/strict";
import { it } from "node:test";
import { turnsOf } from "../talks.ts";

it("puts each command beside its result, and the last words of an answer", () => {
	const text = (words: string) => [{ type: "text", text: words }];
	const call = (args: object) => ({ type: "toolCall", arguments: args });
	const turns = turnsOf([
		{ kind: "pi.system", model: [{ content: "rules" }] },
		{ kind: "pi.harness.input", model: [{ content: text("list it"), timestamp: 5_000 }] },
		{
			kind: "pi.assistant",
			model: [{ content: [...text("Looking."), call({ command: "ls" }), call({ path: "/a" })] }],
		},
		{ kind: "pi.tool-result", model: [{ content: text("a b") }] },
		{ kind: "pi.tool-result", model: [{ content: [] }] },
		{ kind: "pi.assistant", model: [{ content: text("Two files.") }] },
		{ kind: "pi.harness.input", model: [{ content: "x".repeat(9_000), timestamp: 6_000 }] },
		{ kind: "something.new" },
	]);
	assert.deepEqual(turns[0], {
		at: 5,
		said: "list it",
		answer: "Two files.",
		did: [
			["ls", "a b"],
			["/a", "(no text)"],
		],
	});
	assert.equal(turns[1]!.said.length, 6_000);
	assert.ok(turns[1]!.said.endsWith("…"));
	assert.deepEqual(turnsOf([{ kind: "pi.assistant", model: [{ content: text("before anything") }] }]), []);
});
