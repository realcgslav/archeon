# Archeon

Connects Archeon, the creature on the GNOME desktop, to sessions of the Archeon project in Pi, and asks through him before anything is changed, sent or deleted.

`install.sh` at the top of the repository installs it with the rest of him. By hand, from a checkout, with Pi Roam 1.12 or newer:

```sh
mkdir -p ~/.config/archeon
echo '{ "url": "http://127.0.0.1:8799", "home": "/path/to/archeon" }' > ~/.config/archeon/config.json
pi-roam plugin install /path/to/archeon/plugin --yes
```

His first message makes the project **Archeon** in Pi, with the guard in it.

```text
 desktop                     Pi's server                         a session's worker
┌───────────┐  say, answer  ┌───────────────────────────┐ send  ┌────────────────────┐
│ creature, │ ────────────▶ │ routes ─ conversation     │ ────▶ │ the agent          │
│ bubble    │ ◀──────────── │ questions, strangers'     │       │   │ every tool call│
└───────────┘    events     │ words, news, connectors   │ ◀──── │   ▼                │
                            └───────────────────────────┘  ask  │ the gate: rules.ts │
                                                                └────────────────────┘
```

He has no brain of his own: conversations, models, MCP servers, subagents, documents and widgets are Pi Roam's. This plugin
carries words between them and the desktop, and puts a guard in front of every tool call.

## The guard's four outcomes

| | When | Example |
|---|---|---|
| **Runs** | it plainly only reads, or can be taken back | `df -h`, a connector's `list_issues`, moving a window |
| **Runs in the sandbox** | a command the guard doesn't know | `pdftotext …`, a script with `curl` |
| **Asks** | it changes, sends, deletes, pays, or isn't known | `# CHANGE: …`, `send_mail`, a calendar entry |
| **Is refused** | it can't be shown honestly, or you said no | a text too long to read |

A call that asks is parked the way Pi documents it (`pi:harness`, "Hooks while held"): the question waits on the desktop and in Pi
alike, survives a restart, and ends with the call. What the guard protects from, and what it doesn't: [SECURITY.md](../SECURITY.md).

Everything else, connectors, news, files, routes and how to work on it, is in [docs/plugin.md](../docs/plugin.md).
