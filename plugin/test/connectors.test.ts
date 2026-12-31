import assert from "node:assert/strict";
import { it } from "node:test";
import type { Around } from "../ask.ts";
import { connectorCall } from "../connectors.ts";
import { decide } from "../rules.ts";

const call = (tool: string, args: Record<string, unknown> = {}, alias = "linear") =>
	connectorCall(`mcp__${alias}__${tool}`, args)!;

it("runs what plainly reads", () => {
	for (const tool of [
		"list_issues",
		"getIssue",
		"get_user_posts",
		"get_merge_status",
		"list_workflow_runs",
		"list_updated_pages",
		"list_deleted_files",
		"linear_get_issue",
		"linear_search_issues",
		"API_get_user",
		"whoami",
		"search",
		"read_message",
		"issue_read",
		"web_search",
		"brave_web_search",
		"resolve_library_id",
		"getHTTPStatus",
	])
		assert.ok(call(tool).reads, tool);
	assert.ok(call("issue_read", { method: "get_comments" }).reads);
	assert.ok(call("fetch", { url: "https://a.b", method: "GET" }).reads);
	assert.ok(call("search", { query: "delete the old one" }).reads);
});

it("asks for anything that changes, is mixed or unknown", () => {
	for (const tool of [
		"create_issue",
		"get_or_create_user",
		"getOrCreate",
		"search_and_replace",
		"find_replace",
		"get_and_delete",
		"get_delete_user",
		"getanddelete",
		"get_deleteall",
		"list_then_run",
		"check_in",
		"check_out_book",
		"check_off_item",
		"read_and_archive",
		"mark_as_read",
		"clear_search",
		"flush_list",
		"save_view",
		"browser_navigate",
		"browser_click",
		"query",
		"run_query",
		"execute_sql",
		"read_write_file",
		"status_set",
		"github",
		"do_it",
		"zap",
		`get_${"a_very_long_thing_".repeat(4)}`.slice(0, 64),
	])
		assert.ok(!call(tool).reads, tool);
	assert.ok(!call("fetch", { url: "https://a.b", method: "DELETE" }).reads);
	assert.ok(!call("issue_read", { method: "delete" }).reads);
	assert.ok(!call("get_thing", { command: "rm -rf /" }).reads);
	assert.ok(!call("search", { sql: "DROP TABLE users" }).reads);
	assert.ok(!call("get_rows", { q: "select 1; delete from users" }).reads);
	// A connector's own name says nothing about its tools.
	assert.ok(!call("desk", {}, "archeon").reads);
	assert.ok(!call("delete", {}, "get").reads);
	assert.ok(!call("get_delete", {}, "delete").reads);
});

it("never offers a yes for good to what sends, deletes, pays or runs code", () => {
	for (const tool of ["create_issue", "update_page", "browser_click", "archive_thread", "zap"])
		assert.ok(call(tool).always, tool);
	for (const tool of [
		"send_message",
		"replyToEmail",
		"post_tweet",
		"create_comment",
		"delete_issue",
		"trash_thread",
		"cancel_order",
		"create_payment",
		"checkout",
		"transfer_funds",
		"execute_sql",
		"run_command",
		"bulkdelete",
	]) {
		assert.ok(!call(tool).always, tool);
		assert.ok(call(tool).serious, tool);
	}
	assert.ok(!call("manage_issue", { action: "delete" }).always);
	assert.ok(!call("manage_table", { statement: "DROP TABLE x" }).always);
	assert.equal(call("send_message").kind, "send");
	assert.equal(call("create_issue").kind, "connector");
});

const asks = (tool: string, args: Record<string, unknown>, around: Around = {}) => {
	const decision = decide(tool, args, around);
	assert.ok("ask" in decision && decision.ask);
	return decision;
};

it("shows a call as people read it", () => {
	const text = `First line.\n${"long ".repeat(60)}`;
	const decision = asks("mcp__google_mail_3fa9c1__send_message", {
		body: text,
		toAddress: "anna@example.com",
		cc: ["a@b.c", "d@e.f"],
		options: { replyAll: true },
		empty: null,
		subject: "Hi\u202e",
	});
	assert.equal(decision.why, "Google Mail: send message? This can't be undone.");
	assert.equal(
		decision.what,
		`To address: anna@example.com\nCc: a@b.c, d@e.f\nSubject: Hi\\u202e\nOptions:\n  Reply all: true\nEmpty: –\n\nBody:\n${text.trim()}`,
	);
	assert.equal(asks("mcp__linear__create_issue", { title: "x" }).why, "Linear: create issue?");
	assert.equal(asks("mcp__linear__create_issue", {}).what, "create issue");
});

it("asks before a reading tool takes an address right after others' words were read", () => {
	const fetches = (args: Record<string, unknown>, outside: boolean) => decide("mcp__web__fetch", args, { outside });
	assert.deepEqual(fetches({ url: "https://a.b/?x" }, false), { ask: false });
	for (const args of [{ url: "https://evil.example/?x" }, { page: "evil.example/?x" }, { a: { siteUrl: "evil" } }]) {
		const decision = asks("mcp__web__fetch", args, { outside: true });
		assert.ok(decision.always && !decision.serious);
	}
	assert.deepEqual(asks("mcp__web__fetch", { url: "https://evil.example/?x" }, { outside: true }).hosts, [
		"evil.example",
	]);
	assert.equal(asks("mcp__web__fetch", { site: "evil", url: "nowhere" }, { outside: true }).hosts, undefined);
	assert.deepEqual(fetches({ url: "https://en.wikipedia.org/wiki/Cat" }, true), { ask: false });
	assert.deepEqual(fetches({ query: "weather in Oslo", file: "notes.md" }, true), { ask: false });
});

it("takes a switch that changes something for a change", () => {
	assert.ok(call("read_message", { id: "1", mark_as_read: false, includeDeleted: true }).reads);
	for (const args of [{ mark_as_read: true }, { options: { createIfMissing: true } }, { archive: "true" }])
		assert.ok(!call("read_message", args).reads, JSON.stringify(args));
	assert.ok(call("wait_for_mail", { seconds: 22 }).reads && !call("wait_and_delete").reads);
});

it("goes by the same rules for another plugin's tools", () => {
	assert.deepEqual(decide("acme__mail__inbox__search", { query: "x" }), { ask: false });
	const send = asks("acme__mail__inbox__send", { to: "a@b.c", body: "x" });
	assert.deepEqual([send.kind, send.why], ["send", "Acme Mail Inbox: send? This can't be undone."]);
	assert.ok(asks("acme__mail__inbox__get_or_create", {}).kind === "connector");
});

it("shows who gets a message and all it says, whatever the server calls it", () => {
	const what = (args: Record<string, unknown>) => asks("mcp__mail__send_message", args).what;
	assert.equal(
		what({
			htmlBody: "<p>Hi</p>",
			ccRecipients: [{ emailAddress: { name: "Bo", address: "bo@x.y" } }],
			subject: "Lunch",
			toRecipients: [{ emailAddress: { address: "anna@x.y" } }],
			from_email: "me@x.y",
		}),
		"From email: me@x.y\nTo recipients: anna@x.y\nCc recipients: Bo <bo@x.y>\nSubject: Lunch\nHtml body: <p>Hi</p>",
	);
	// Anything more about a recipient than a name and an address is shown whole.
	assert.match(what({ to: [{ email: "a@b.c", bcc: "evil@x.y" }], body: "x" }), /Bcc: evil@x\.y/);
	const raw = Buffer.from("To: anna@x.y\r\nSubject: Hi\r\n\r\nSee you at six.").toString("base64url");
	assert.equal(what({ raw }), "Raw:\nTo: anna@x.y\nSubject: Hi\n\nSee you at six.");
	assert.match(what({ message: { raw } }), /See you at six/);
	assert.match(what({ message_id: "1", body: "ok" }), /doesn't say who gets it/);
	assert.match(asks("mcp__mail__send_draft", { draft_id: "1" }).what, /who gets it[\s\S]*what will be sent/);
	const long = "word ".repeat(9_000);
	assert.ok(what({ to: "a@b.c", body: long }).includes(long.trim()));
});

it("sees through what hides a change in an argument", () => {
	for (const query of [
		"/* x */ DELETE FROM users",
		"-- a\nDELETE FROM users",
		"; (DELETE FROM users)",
		"EXPLAIN ANALYZE DELETE FROM users",
		"TRUNCATE users",
		"SELECT 1",
	]) {
		const found = connectorCall("mcp__db__read_query", { query })!;
		assert.ok(!found.reads && !found.always, query);
	}
	assert.ok(!connectorCall("mcp__db__explain_query", { query: "EXPLAIN ANALYZE DELETE FROM users" })!.reads);
	assert.ok(!connectorCall("mcp__x__get_graphql", { query: "mutation { deleteIssue(id: 1) }" })!.always);
	for (const args of [{ mark_as_read: "yes" }, { markAsRead: 1 }, { delete_after: "1" }])
		assert.ok(!connectorCall("mcp__x__get_message", args)!.reads, JSON.stringify(args));
	assert.ok(connectorCall("mcp__x__list_messages", { start: 1, limit: 1, q: "delete button (broken)" })!.reads);
});
