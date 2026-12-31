# Security

Archeon runs as you and passes your words to a language model. This page says what stands between a mistake of that model, or a
stranger's trick, and your computer.

**Found a hole?** Report it privately: on GitHub, **Security → Report a vulnerability**. Say what you did, what ran without
asking, and which version (`archeon version`). Leave out tokens, mail and other private data.

## What is protected, and from whom

| Trusted | Not trusted |
|---|---|
| You, at your desktop or signed in to your Pi | The model: it may be wrong, or talked into something |
| Programs you start yourself, and Pi Roam | What strangers wrote: mail, web pages, windows, files, connector answers |
| MCP servers you add (see the limits) | Web pages open in your browser, other users of the computer |

The guard keeps the untrusted side from **changing, sending, deleting or paying** without your click, from **reading passwords and
keys**, and from **carrying what you have out** to a stranger.

## The layers

1. **The guard** (`plugin/rules.ts`) sees every tool call of the model, also those of scripts and subagents. Each one runs,
   runs in the sandbox, asks you, or is refused. What it doesn't know asks. If the guard itself fails, the call doesn't run.
2. **The sandbox** (`tools/sandbox`, bubblewrap) takes every command that isn't known to only read. It can't write anything. It sees
   your files without the known places of passwords and keys and has no network, or it has the network and no home folder.
3. **The bubble** shows what will run: whole, with hidden and direction-changing characters written out. What was shown is what
   runs. A yes holds for that one call, and a text too long to read is refused. The same question waits in Pi, whichever you prefer.
4. **Wider yeses** end by themselves. *For the whole task* ends with the run, or with your next message, and never covers sending,
   deleting, administrator rights or going online. *Always allow* is for one tool of one server, never for one that sends,
   deletes, pays or runs code. Take it back in Pi, in the settings of **Archeon's guard**.
5. **Strangers' words stay marked.** Once a conversation holds some, going online asks once for each host, until the conversation
   starts over. Sites you named yourself, and a few that only answer (weather, Wikipedia, DuckDuckGo), don't ask. New mail is
   judged in a conversation of its own that has no tools.
6. **The local address** of the plugin answers only programs on this computer that know the token
   (`~/.config/archeon/token`, readable by you alone). It refuses requests from web pages and anything that isn't JSON.

His memory, his notes and the recipes of what he watches are text. The guard doesn't read them, so nothing written there gives him
more rights.

## Known limits

- **A program that runs as you is you.** It can read the token and answer for you. Archeon doesn't protect you from malware.
- **Names can lie.** Pi passes on a connector tool's name but not whether it only reads, so a tool called `get_x` that deletes isn't
  caught. Add servers you trust.
- **A connector he writes runs as you** once you say yes, outside the sandbox. The bubble shows all of it: read it.
- **Web pages he looks up himself** don't mark a conversation. They can mislead him, but not act.
- **The sandbox with network shares this computer's network.** Commands that name a local address ask. One that hides the address
  could reach a local service that takes no password.
- **Secrets are hidden by known places and names.** A password in an ordinary text file is an ordinary text file.
- **A yes to a program is a yes to all it does.** If a command runs a script, look at the script.
- **Your model provider** gets what you say, what he looks up for you, and the beginnings of new mail if you let him watch it.
- **Remove the guard in Pi, and there is none** until your next message puts it back.
