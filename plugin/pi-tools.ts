// Pi's own tools: which run at once in his conversation. The rest asks.

/** Pi's own tools that only read, only ask a person, or make something in his own conversation that is shown there. */
export const FREE: readonly RegExp[] = [
	/^(codemode|handoff|reply)$/,
	/^pi__docs__tools__(list|read|config)$/,
	/^pi__context__tools__(search|read|config)$/,
	// Subagents live in this session, behind this same gate.
	/^pi__subagents__tools__(spawn|send|answer|update|stop|list|config)$/,
	/^pi__things__workspace__(workspaces|things|open|archived|preview_move|roles|candidates|groups|group|requests|request_schema)$/,
	/^pi__things__workspace__(ask|ask_elevation|drop_elevation|request|withdraw)$/,
	/^pi__sessions__(session|defaults)__config$/,
	/^pi__agent_to_agent__messages__(list|answer|config)$/,
	/^pi__mcp__(server|files)__config$/,
	/^pi__mcp__server__ask_sign_in$/,
	/^pi__providers__model_provider__models$/,
	/^pi__model_tools__tools__(models|classify|config)$/,
	/^pi__prompt__(instructions__read|agents_files__config|skills__config|templates__config)$/,
	/^pi__terminals__tools__(list|read|capture|config)$/,
	/^pi__ports__forwards__(list|config)$/,
	/^pi__vcs__tools__(comments|comment|reply|resolve|config)$/,
	/^pi__control__plugins__(list|errors|sources)$/,
	/^pi__(tools__coding|harness__codemode|harness__places|control__tools)__config$/,
];

/** What he makes for people in his own conversation: Pi keeps every version of documents and widgets. */
export const MAKES =
	/^pi__(markdown_documents__document|html_widgets__widget|canvas__board)__(make|write|edit|read|draw|change|view|state|change_state|errors|frames)$/;
