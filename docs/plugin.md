# The plugin in detail

[plugin/README.md](../plugin/README.md) shows the whole on one page, and [SECURITY.md](../SECURITY.md) says what the guard protects
from. This is the rest.

## Commands

- Known reading commands run as they are. Any other runs in `tools/sandbox`, where it can't write: with your files (less passwords
  and keys) and no network, or with the network and without your home folder.
- A command that is to change something starts with `# CHANGE: what and why` and waits for your click.
- `archeon …` always runs the checkout's own program, whatever the search path says. Closing a window, sleep and Wi-Fi off ask, and
  so do calendar entries and acting inside an app.
- He writes without asking only in `~/.local/share/archeon/memory` and `scratch`. Links leading out of them don't count, nor do
  files Pi would read as rules (`AGENTS.md`, `.pi/`).

## Connectors

Add an MCP server in Pi (Settings, **+ New**, **MCP server**, or the Pi's `mcp.json`) at Global, or in the Archeon project for him
alone, and sign in there if it asks. His sessions get its tools as `mcp__<name>__<tool>`; nothing else to do.

The name of a tool decides, as Pi passes on nothing else about it:

- **Runs at once:** names that plainly read (`list_issues`, `getUser`, `web_search`, `issue_read`).
- **Asks:** everything that changes something, mixes both (`get_or_create`), or isn't known. So does a reading tool told to do
  something else (`{ method: "DELETE" }`, `{ mark_as_read: true }`, SQL that writes).
- **Allow for good:** offered per tool, never for what sends, comments, deletes, pays or runs code. It is kept for that server's
  id in Pi, so another server given the same name inherits nothing. Take it back in the settings of **Archeon's guard**, in
  the Archeon project.

A sending bubble shows from, to, copies, subject and the whole text first, whatever the server calls them, and says so when a call
names no recipient or only a draft's number. Tools of other Pi Roam plugins (`acme__mail__inbox__search`) go by the same rules.

**A suggestion for Pi Roam:** MCP servers may say of a tool that it only reads (`annotations.readOnlyHint`). `McpTool` in
`@earendil-works/pi-roam/v1/mcp` carries `name`, `title` and `description` alone. With the hint a gate could ask more often where a
name says "read" and the server doesn't, and the names would stop being the only evidence.

## Strangers' words

A conversation is marked once it holds a connector's answer, an app's window, a window he was dropped on or news he spoke of. From
then on, until it starts over, a command or a reading tool that goes online asks **once for each host**. The yes holds for that host
in that conversation. No question for hosts you named in your own message, nor for weather, Wikipedia and DuckDuckGo. A command that
could do more online than fetch (a loop, a script, sending data) asks each time. Subagents share the mark, and reading an earlier
marked conversation brings it over.

## News: mail first

While you are at the desktop he can watch a connector and speak up when something that matters comes in: "watch my mail", or the
News switch in his preferences.

- **A watcher is a recipe**, a small JSON file in `~/.local/share/archeon/watchers/`: which reading tool to call, and where the id,
  sender, subject and text are in its answer. For the usual shapes he works it out himself (`archeon watcher add Gmail`); for
  others he writes one and tries it on a real answer first. `archeon watcher --help` has the format.
- **It only reads**, on the one server the recipe was made for, at most every 3 minutes. A tool that waits for news by itself is held
  open instead, 22 seconds at a time.
- **No model runs while nothing is new.** New items go to a conversation of their own with the quick model and no tools at all. It
  answers which of them are worth a word, and is deleted with the mail in it. The first 1,500 characters of each new item
  therefore go to your model provider.
- **Mail can't make him do things.** It ends as plain text in a bubble. Sender and subject come from the mail itself, links are left
  out.
- The first look only remembers what is there. Whether reading marks a mail as read is up to its server.

A watcher needs an MCP server. A plugin's own agent tools run in a session only, and Pi gives another plugin no way to call them from
the server: he can use them when you ask, but not watch them.

Without a mail server in Pi there is `archeon mail setup`: the mail of GNOME Online Accounts, added to his project.

## Connectors he writes

For a service without an MCP server he can write one: a single Python or JavaScript file. He tries it in the sandbox
(`archeon connector test FILE`) and adds it with `archeon connector add NAME FILE`. The bubble shows the whole program, and exactly
that text is kept, in `~/.local/share/archeon/connectors/`. From then on it runs as you, outside the sandbox. Its tools go through
the gate as any connector's. Keys are typed into a system dialog and kept in the keyring (`archeon connector secret NAME KEY`).

## Which of Pi's abilities he has

What a session of the Archeon project is given by a fresh Pi Roam 1.12, and what the gate does with it.

| Ability | Without asking | Asks each time |
|---|---|---|
| Subagents | start, message, read, stop | |
| Documents, widgets, boards in his conversation | make, write, edit, read; an address in one asks once strangers' words are there | in another place; erase from a board; run code in an open widget |
| Models | list; classifiers | make a picture (it may cost money; can be allowed for good) |
| MCP servers | see status, ask you in Pi to sign in | add, change, reconnect |
| Other sessions | list and read answers | send a message, stop: they have no gate of their own |
| His own session | rename, read settings | change its model or folder, archive |
| Places and things | look, show in Pi, ask a question in Pi | move, rename, remove, hide, share, invite |
| Terminals in Pi | list, read | open, type, close |
| Ports, plugins, projects, instructions | read | everything else |
| Docs, earlier messages, handoff | all | |

His sessions are Editor of themselves and have no role elsewhere, so making sessions, projects or MCP servers is refused by Pi even
after your yes, until you grant his session a role there. Pictures and classifiers need a provider that has such models.

## Conversations and models

One conversation for everything. It starts over by itself after a day (not within 15 minutes of the last word) or past 400,000
tokens, and when asked to ("start over", "new chat", "nowa rozmowa").

Any provider signed in to Pi works. With no model chosen he takes a small, quick one to talk and a stronger one for windows and files,
from the provider new sessions start with. It is a guess from names, versions and prices: choose one in his preferences if it guesses
badly.

## Files

| File | What |
|---|---|
| `~/.config/archeon/config.json` | `url`: where the desktop finds Pi. `home`: the checkout. Optional: `provider` (the id or name of the model provider automatic choices come from) and `avoid` (words of providers or models he never offers nor picks) |
| `~/.config/archeon/token` | made by the plugin, 0600 |
| `~/.local/state/archeon/talks.json` | the conversation that goes on |
| `~/.local/state/archeon/talks/` | what was said and done in each conversation, read through Pi for `archeon talks`; deleted with the conversation in Pi |
| `~/.local/state/archeon/questions.json`, `outside.json` | the open questions; which conversations hold strangers' words, and the hosts allowed there |

A project named Archeon that exists already is used as it is.

`pi-roam plugin install git:github.com/realcgslav/archeon` works too, but brings only the plugin. The desktop part, the `archeon`
command and the voice need the checkout, so without one it makes no project. Install one or the other: Pi refuses two plugins of
one name.

## Routes

Under `<pi>/x/realcgslav.archeon/`, for programs on this computer alone: `authorization: Bearer <token>`, a local host name, no `Origin`,
and `content-type: application/json` with every `POST`. A refusal is a 4xx or 502 with `{ error, code }`; `code` is `bad-request`,
`not-found`, `changed`, `unusable` or `unavailable`.

| Route | |
|---|---|
| `POST say` | `{ text, lang, snark, voice, window, files, selection, clipboard, news, model, chatModel }` → `{ session }`, `{ fresh: true }` or `{ problem: "model" }` |
| `GET events?after=N&news=1&lang=en&model=` | long poll: `state`, `step`, `ask`, `settled`, `answer`, `news`; `news=1` while the desktop wants news |
| `POST answer` | `{ request, allow, all?, always? }` |
| `POST stop`, `POST fresh`, `POST setup` | end the run; start over; make the project → `{ project, made }` |
| `GET models` | `{ models: [{ id, name, provider }] }` |
| `GET connectors` | `{ connectors: [{ name, status, tools, where }], url, allowed }`; those of the agents' own `mcp.json` files work and are gated, but aren't listed |
| `GET talks` | `{ talks: [{ id, name, turns: [{ at, said, answer, did }] }], later }`; `later`: how many aren't read yet |
| `POST watcher` | `{ action: "list" }`, `{ action: "try" \| "add", connector, recipe?, name? }`, `{ action: "remove", name }` |
| `POST connector` | `{ name, command, args }` adds a program to his project, `{ name, remove: true }` takes it out |

## Working on it

```sh
cd plugin
npm install --ignore-scripts
npm run format
npm run check
npm test
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium npm test   # also what Pi's page shows
```

The tests start a real Pi Roam server and session workers with a scripted model in a temporary folder. They need no login and touch
nothing of yours.

| Where | What |
|---|---|
| `worker.ts` | the gate on a session's worker: parks a call that asks |
| `rules.ts` | the decision; it reads commands with `shell.ts`, `secrets.ts`, `online.ts` and `archeon-commands.ts`, connectors with `connectors.ts`, Pi's own tools with `pi-tools.ts` |
| `desk.ts` | what the server knows while it runs: `feed.ts`, `asks.ts`, `outside.ts`, `runs.ts`, `news.ts` |
| `routes.ts`, `conversation.ts`, `prompt.ts` | what the desktop asks for, and what the agent reads |
| `guard.ts`, `allowed.ts`, `guard-settings.tsx`, `web.tsx` | the guard as a thing in Pi, and the question on Pi's page |
| `watchers.ts`, `talks.ts`, `project.ts`, `connector-admin.ts`, `model-choice.ts` | recipes, earlier conversations, his project, his connectors, his model |
