# Archeon

Connects Archeon, the creature on the GNOME desktop, to sessions of the Archeon project in Pi, and asks through him before anything is changed, sent or deleted.

He has no brain and no connector code of his own. Sessions, models, MCP servers, subagents, documents and widgets are Pi
Roam's; this plugin carries words between them and the desktop, and guards what they do.

## Install

`install.sh` at the top of the repository does it all. By hand, with Pi Roam 1.12 or newer:

```sh
mkdir -p ~/.config/archeon
echo '{ "url": "http://127.0.0.1:8799", "home": "/path/to/archeon" }' > ~/.config/archeon/config.json
pi-roam plugin install /path/to/archeon/plugin --yes
curl -X POST -d '{}' -H "authorization: Bearer $(cat ~/.config/archeon/token)" \
  http://127.0.0.1:8799/x/realcgslav.archeon/setup      # makes the project; his first message does it too
```

`pi-roam plugin install git:github.com/realcgslav/archeon` works too, but brings only this plugin. The desktop part, the
`archeon` command and the voice need the checkout, so without one the plugin makes no project. Install one or the other:
Pi refuses two plugins of one name.

The project is called **Archeon**, its folder is the checkout's `agent/` (his character and rules). A project of that name
that exists already is used as it is.

## Files

| File | What |
|---|---|
| `~/.config/archeon/config.json` | `url`: where the desktop finds Pi. `home`: the checkout. Optional: `provider` (the id or name of the model provider automatic choices come from) and `avoid` (words of providers or models he never offers nor picks) |
| `~/.config/archeon/token` | made by the plugin, 0600: whoever reads it can talk to him as you |
| `~/.config/archeon/allowed.json` | the tools you allowed for good, 0600; delete a line to be asked again |
| `~/.local/state/archeon/talks.json`, `talks-list.json` | the conversation that goes on, and where the earlier ones are |

## Connectors

Add an MCP server in Pi (Settings, **+ New**, **MCP server**, or the Pi's `mcp.json`) at Global, or in the Archeon project
for him alone, and sign in there if it asks. Nothing else to do: his sessions get its tools as `mcp__<name>__<tool>`.

Pi passes on a tool's name but not the server's own read-only hint, so the name decides:

- **Runs at once:** names that plainly read (`list_issues`, `getUser`, `web_search`, `issue_read`).
- **Asks in a bubble:** everything that changes something, mixes both (`get_or_create`, `search_and_replace`), or isn't
  known. So does a reading tool told to do something else (`{ method: "DELETE" }`, SQL that writes).
- **Allow for good:** offered per tool, but never for what sends, comments, deletes, pays or runs code or queries it is given.
- **For ten minutes after a connector or a window was read**, commands that go online, and reading tools given an
  address, ask first: what was read may have been written to make him carry something out. Weather, Wikipedia and
  DuckDuckGo don't ask.

A server whose tool is called `get_x` and deletes `x` is not caught: a name can lie. Add servers you trust. A yes for good
goes by the server's name in Pi, so a different server given the same name inherits it.

A sending bubble shows from, to, copies, subject and the whole text first, whatever the server calls them, and says so when a
call names no recipient or only a draft's number. Tools of other Pi Roam plugins (`acme__mail__inbox__search`) go by the same
rules as connectors.

`GET connectors` shows the servers added in Pi. Those of the agents' own `mcp.json` files work and are gated, but aren't listed.

## News: mail first

While you are at the desktop he can watch a connector and speak up when something that matters comes in: "watch my mail", or
the News switch in his preferences. It works with any MCP server in Pi that can list or wait for things.

- **A watcher is a recipe**, a small JSON file in `~/.local/share/archeon/watchers/`: which reading tool to call, and where the
  id, sender, subject and text are in its answer. For the usual shapes he works it out himself (`archeon watcher add Gmail`);
  for others he writes one and tries it on a real answer first. `archeon watcher --help` has the format.
- **It only reads.** Every call goes through the rules above, on the one server the recipe was made for, at most every 3
  minutes; a tool that waits for news by itself is held open instead, 22 seconds at a time.
- **No model runs while nothing is new.** New items go to a conversation of their own with the quick model and no tools at all. It
  answers which of them are worth a word, and is deleted with the mail in it. The beginning of each new item (1,500 characters)
  therefore goes to your model provider.
- **Mail can't make him do things.** What strangers wrote ends as plain text in a bubble, at worst a silly sentence. Sender and
  subject come from the mail itself, links are left out.
- The first look only remembers what is there. Whether reading marks a mail as read is up to its server.

A watcher needs an MCP server. A plugin's own agent tools run in a session only, and Pi gives another plugin no way to call
them from the server. He can use such tools when you ask, but not watch them, unless their plugin also offers an MCP server.

Without a mail server in Pi there is `archeon mail setup`: the mail of GNOME Online Accounts, added to his project.

## Connectors he writes

For a service without an MCP server he can write one: a single Python or JavaScript file. He tries it in the sandbox
(`archeon connector test FILE`) and adds it with `archeon connector add NAME FILE`. The bubble shows the whole program, and
exactly that text is kept, in `~/.local/share/archeon/connectors/`. From then on it runs as you, outside the sandbox, so read
it. Its tools go through the gate as any connector's. Keys are typed into a system dialog and kept in the keyring
(`archeon connector secret NAME KEY`); he doesn't see them there.

## Which of Pi's abilities he has

What a session of the Archeon project is given by a fresh Pi Roam 1.12, and what the gate does with it. Calls inside code
mode scripts and those of subagents go through the same gate.

| Ability | Without asking | Asks each time |
|---|---|---|
| Subagents | start, message, read, stop | |
| Documents, widgets, boards in his conversation | make, write, edit, read; after reading others' words an address in one asks | in another place; erase from a board; run code in an open widget |
| Models | list; classifiers | make a picture (it may cost money; can be allowed for good) |
| MCP servers | see status, ask you in Pi to sign in | add, change, reconnect |
| Other sessions | list and read answers | send a message, stop: they have no gate of their own |
| His own session | rename, read settings | change its model or folder, archive |
| Places and things | look, show in Pi, ask a question in Pi | move, rename, remove, hide, share, invite |
| Terminals in Pi | list, read | open, type, close |
| Ports, plugins, projects, instructions | read | everything else |
| Docs, earlier messages, handoff | all | |

His sessions are Editor of themselves and have no role elsewhere, so making sessions, projects, or MCP servers is refused by
Pi even after your yes, until you grant his session a role in Pi. Of the other sessions he reaches only those whose inbox is
open to him. Pictures and classifiers need a provider that has such models.

## Commands and files

- Known reading commands run as they are. Any other command runs in `tools/sandbox`, where it can't write: with your files
  (less passwords and keys) and no network, or with the network and without your home folder.
- A command that is to change something starts with `# CHANGE: what and why` and waits for your click.
- `archeon …` always runs the checkout's own program, whatever the search path says. Closing a window, sleep and Wi-Fi
  off ask, and so do calendar entries and acting inside an app.
- He writes without asking only in `~/.local/share/archeon/memory` and `scratch`; links leading out of them don't count.
- **For the whole task** covers the plain questions until his answer. Deleting, sending, going online after reading
  others' words, administrator rights and hidden files still ask one by one, and so do
  scripts and programs that could do any of it (`python3 x.py`, `gh`, `npm`).

Limits worth knowing: the sandbox with network shares this computer's network. Commands naming a local address ask, but one
that hides the address (in a script, behind a public name that points home) could reach services here that take no password.
Files are hidden by known places and names, so a secret in an ordinary text file is an ordinary text file.

## Conversations and models

One conversation for everything. It starts over by itself after a day (not within 15 minutes of the last word) or past
400,000 tokens, and when asked to ("start over", "new chat", "nowa rozmowa").

Any provider signed in to Pi works. With no model chosen he takes a small, quick one to talk and a stronger one for windows
and files, from the provider new sessions start with. It is a guess from names, versions and prices: choose one in his
preferences if it guesses badly.

## Routes

Under `<pi>/x/realcgslav.archeon/`, each with `authorization: Bearer <token>`:

| Route | |
|---|---|
| `POST say` | `{ text, lang, snark, voice, window, files, selection, clipboard, model, chatModel }` → `{ session }`, `{ fresh: true }` or `{ problem: "model" }` |
| `GET events?after=N&news=1&lang=en&model=` | long poll: `state`, `step`, `ask`, `settled`, `answer`, `news`; `news=1` while the desktop wants news |
| `POST answer` | `{ request, allow, all?, always? }` |
| `POST watcher` | `{ action: "list" }`, `{ action: "try" \| "add", connector, recipe?, name? }`, `{ action: "remove", name }` |
| `POST connector` | `{ name, command, args }` adds a program to his project, `{ name, remove: true }` takes it out |
| `POST stop`, `POST fresh`, `POST setup` | end the run; start over; make the project → `{ project, made }` |
| `GET models` | `{ models: [{ id, name, provider }] }` |
| `GET connectors` | `{ connectors: [{ name, status, tools, where }], url, allowed }` |

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```

It needs Node 26.15 or newer; to only use him you need none, Pi brings its own.

The tests start a real Pi Roam server and session workers with a scripted model in a temporary folder; they need no login
and touch nothing of yours. `rules.ts` holds the gate, `connectors.ts` how a tool's name is read, `watchers.ts` recipes and how news is found in an answer,
`news.ts` the watchers at work.
