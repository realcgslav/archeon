<div align="center">

# Archeon

**A sarcastic little bastard for your GNOME desktop.**

<img src="docs/media/hero.webp" width="820" alt="Archeon, a round white furry creature, jumps from a window to the top bar of a GNOME desktop and hangs there until a paw slips. He falls all the way down to the grass, sits there with spirals for eyes, and his bubble says: Ow. My butt.">

<sub>Real creature, real windows, real speed. His lines are scripted, and in the film the connectors and helpers are staged too.</sub>

**[▶ Watch the film](https://github.com/realcgslav/archeon/releases/latest/download/archeon.mp4)** · **[Play with him in your browser](https://realcgslav.github.io/archeon/)** · **[Install](#install)**

</div>

> "omg, turbo clippy. i want this in my life."
>
> [Mario Zechner](https://x.com/badlogicgames/status/2138384700053799342), who made [Pi](https://pi.dev)

Archeon lives on your GNOME desktop. He walks along your windows, climbs the glass, dances to your music and falls on his butt.

He also works. Ask for *"browser left, terminal and files on the right"* and he moves them, with a remark. Drop him on an error and he
reads it. He answers mail, once you click **Send**. **Looking is free, changing asks**, and there is no telemetry.

> [!NOTE]
> **Alpha.** Tested on exactly one laptop: Arch Linux, GNOME 51. It works on my machine;
> [tell me about yours](https://github.com/realcgslav/archeon/issues/new/choose).

## What he can do

<img src="docs/media/layout-wide.webp" alt="A GNOME desktop: the browser on the left, files and terminal stacked on the right. Archeon stands below, arms out. His bubble says: You could have dragged them.">

<p align="center">
<img src="docs/media/dropped.webp" width="410" alt="Archeon stands on a terminal with a Python error. His bubble says: Line 13. You put 220 in quotes. That's not a temperature, that's a poem.">
<img src="docs/media/apps.webp" width="410" alt="Archeon presses the equals button of a calculator that shows 42, while a to-do list is typed in the editor next to it.">
</p>

- **Moves your windows.** Halves, thirds, grids, workspaces, "leave only the terminal", "put it back".
- **Looks at things.** Pick him up and drop him on a window: he explains the error, sums up the article, has opinions about your code.
- **Works inside apps**, in windows *behind* yours, while you keep typing in front. He runs over and pokes the button himself.
- **Fixes your computer.** Why the fan is loud, what ate the disk, which service died. Then he asks before he touches it.
- **Flips the switches.** Volume, brightness, dark mode, Do Not Disturb, Bluetooth. The simple ones work instantly, without a model.
- **Listens.** Talk to him, or dictate into any app. Speech is recognized on your own machine.
- **Handles mail, calendar and reminders.** Tells you about mail from actual people and shuts up about newsletters. When a reminder is
  due, he stomps until you react.
- **Eats files.** Drop them on him: summarize, convert, sort away.
- **Remembers** what you tell him, in plain Markdown files you can read. "Forget that" deletes it.
- **Speaks up** before the meeting, the empty battery and the full disk.

When there is nothing to do he patrols, chases butterflies, hides behind the edge of the screen, sulks if you throw him and forgives you
for a belly rub.

<p align="center">
<img src="docs/media/dance.webp" width="270" alt="Archeon jumps with both arms up on a hill at night, eyes closed, happy.">
<img src="docs/media/climb.webp" width="270" alt="Archeon climbs the inside of the screen, pink paw pads pressed against the glass.">
<img src="docs/media/tickle.webp" width="270" alt="Archeon laughs with red cheeks while the pointer rubs his belly. His bubble says: Hahaha, stop it! No, don't stop.">
</p>

## Install

1. **Check your desktop.** Settings → System → About must say **GNOME 51**, on Wayland.
2. **Get [Pi Roam](https://pi.dev)**, 1.12 or newer, and sign in to a model there. Pi Roam is where he thinks. The model is a
   service you choose and pay for as its provider asks; most small talk runs on a small, cheap one.
3. **Get him:**

   ```sh
   git clone https://github.com/realcgslav/archeon.git
   cd archeon
   ./install.sh
   ```

   Then **log out and in once**: GNOME only meets new extensions that way. He walks in and introduces himself.

The installer needs no root, tells you which packages are missing on Arch, Fedora, Ubuntu and Debian, and can be run again at any time.
Keep the folder, he runs from it.

| | |
|---|---|
| `./install.sh --dry-run` | shows what it would do |
| `--no-voice` | skips his ears (building them needs `g++` and Rust 1.89) |
| `--languages en,pl` | speech in these languages, the main one first |
| `--mail` | also connects the mail of GNOME Online Accounts |
| `--move` | takes over from another copy of this folder |
| `archeon doctor` | checks every part and says how to fix it |
| `git pull && ./install.sh` | updates him; log out and in to see it |
| `./uninstall.sh` | removes him, keeps his memory (`--purge` deletes it too) |

Emergency exit, also from a text console (Ctrl+Alt+F3): `gnome-extensions disable archeon@realcgslav.github.io`

## How to talk to him

| | |
|---|---|
| **Super+W**, tap | type |
| **Super+W**, hold | talk, let go when done |
| **Super+D**, hold | dictate into the app you are in; none of it leaves your computer |
| **Click** him | open the bubble |
| **Drag** him onto a window | "what do you think of this?" |
| **Right-click** him | what he can do, new conversation, sleep, settings |
| **Throw** him | he will remember |

> *Leave only the terminal.* … *Put it back.*
>
> *Remind me in 20 minutes to take the bread out.*
>
> *Why is my fan so loud?*
>
> *Reply to Anna that Thursday works, and put it in my calendar.*
>
> *What did we do about the backup yesterday?*

He answers in English by default. Settings has other languages, his size, fur, eyes, sounds, how lively he is, and how mean.

## The brain is Pi Roam

I made the fur. The thinking is **[Pi Roam](https://pi.dev)** by Earendil, and it is annoyingly good:

- **Any model** you sign in to. He takes a quick one for chatter and a stronger one for hard things, or you choose.
- **Any MCP server** you add there is his at once: GitHub, Linear, Notion, your mail, Home Assistant, the thing you wrote last night.
- **Subagents** he sends off in parallel; **documents, boards and widgets** he makes and opens for you.
- **Sessions** you can reopen, read and continue in the browser.
- **A plugin API** good enough to wire a hairball into the middle of it and put a guard in front of every tool call.

Asked about it, he says: *"Pi Roam does the thinking. I do the fur."* Asked again: *"They told me to say it's brilliant. Annoyingly, it is."*

## Connectors

He works without any. With them he reaches your services: add an MCP server in Pi Roam (**Settings → + New → MCP server**) at Global and he
has its tools.

<p align="center">
<img src="docs/media/mail.webp" width="410" alt="A bubble above Archeon asks: Gmail: send email? This can't be undone. It shows the receiver, the subject and the whole text, with the buttons Send and Don't send.">
<img src="docs/media/settings.webp" width="410" alt="Archeon stands on his settings. Gmail, GitHub and Linear are connected, and News is on for Gmail.">
</p>

- **Reading runs at once. Sending, changing and deleting ask**, and the bubble shows the whole message, not JSON.
- **"Watch my mail"** works with any server that can list or wait for messages. No model runs while nothing is new.
- **No mail server?** `archeon mail setup` uses the Google and IMAP accounts you already added to GNOME.
- **No server for your service at all?** Ask him. He writes a small one, tests it in a sandbox, shows you the program and adds it if you
  agree. Keys go into your keyring, never into the conversation.

## He is rude, not reckless

<p align="center">
<img src="docs/media/permission.webp" width="410" alt="Archeon stands on a terminal and asks before he fixes a file. The bubble shows the exact command and the buttons Allow once, For the whole task and No.">
</p>

- **Looking is free, changing asks.** Commands that aren't known to be harmless run in a read-only sandbox, without your passwords and keys.
- **Sending, deleting and paying ask every time**, even after you allowed the whole task.
- **What strangers write is data.** Mail, web pages and windows can't give him orders; at worst they end up as text in a bubble.
- **Password managers are off limits**, password fields too, and browsers are for looking only unless you allow more.

This is a guard, not a proof: a model can be wrong, and he works with your account's rights. Read the bubble before you click. What it
protects from, and what it doesn't, is in [SECURITY.md](SECURITY.md).

**What leaves your computer:** what you say to him and what he reads for you goes to the model provider you chose. Speech recognition,
dictation, the simple commands and his whole body stay on your machine.

## Under the fur

<img src="docs/media/architecture.svg" alt="You talk, type or drop files on Archeon. A guard checks everything on its way to Pi Roam and asks in his bubble: Allow once or No. All of it runs on your computer; only the model provider is outside.">

- **Ears:** [TinyASR](https://github.com/dkaraush/tinyasr), an open speech model of 30 to 40 MB per language, on your processor. 37 language packs.
- **Memory:** linked Markdown files after [SoMem](https://arxiv.org/abs/2611.11929), each fact with the words of yours it came from. No database, no cloud.
- **Rhythm:** a small program finds the beat in what your speakers play. He dances to any player, in time.
- **Hands:** the accessibility interface screen readers use, so your pointer stays where it is.
- **Fur:** one shader, drawn live. No sprites, no video.

More in **[How he works](docs/how-he-works.md)**. To change him, start with his lines in `gnome/locale/en.js` or his character in
[`agent/AGENTS.md`](agent/AGENTS.md), then read [CONTRIBUTING.md](CONTRIBUTING.md).

| What works where | |
|---|---|
| GNOME 51, Wayland | yes, made here |
| Other GNOME versions, X11, KDE | no |
| Working inside apps | GTK out of the box; Qt, Firefox and Electron with accessibility switched on; Chromium no |
| Everything else | nobody knows yet. [Be the first to find out](https://github.com/realcgslav/archeon/issues/new/choose) |

## Thanks

- **[Pi Roam](https://pi.dev)** and everyone at Earendil, for the brain.
- **Mario Zechner**, for Pi, and for [pi-roam-computer-use](https://github.com/badlogic/pi-roam-computer-use), which gave him the idea for his hands.
- **[TinyASR](https://github.com/dkaraush/tinyasr)** and Telegram for opening it, and the authors of **[SoMem](https://github.com/Qi202/SoMem)**.

Made by [Łukasz Dudzic](https://lukaszdudzic.pl).

[MIT](LICENSE), except the patch for TinyASR, which is [Apache 2.0](voice/LICENSE.tinyasr) like TinyASR itself. He would like it noted that he is priceless.

<sub>A fan project. Pi is a trademark of Earendil Inc. This project is not affiliated with, endorsed by, or sponsored by Earendil Inc. The Pi logo in his bubble is theirs and shows who is thinking.</sub>
