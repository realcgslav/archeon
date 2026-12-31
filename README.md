<div align="center">

# Archeon

**A sarcastic little bastard for your GNOME desktop.**

He is white, fluffy and judging your open windows. He also does what you ask.

<img src="docs/media/hero.webp" width="820" alt="Archeon, a round white furry creature, hops across the windows of a dark GNOME desktop, hangs from the top bar until a paw slips, and lands on his bottom. His bubble says: Ow. My butt.">

*The creature, the windows and the bubbles are the real thing. His lines in the pictures and the film are scripted, and this clip is sped up in places.*

</div>

> [!WARNING]
> **Alpha, under heavy development.** Things will break, move and change their minds. So far he has been certified by the highest
> standard in the industry: *it works on my machine*. That is one laptop, one Arch Linux, one GNOME 51.
>
> **So please test him on yours!** Other distributions, monitors, scales, languages, microphones, apps, music tastes. Whatever goes wrong,
> [open an issue](https://github.com/realcgslav/archeon/issues/new/choose) with the output of `archeon doctor`. Things that work are worth
> a word as well.

> "omg, turbo clippy. i want this in my life."
>
> [Mario Zechner](https://x.com/badlogicgames/status/2138384700053799342), who made [Pi](https://pi.dev)

Archeon is a GNOME Shell extension with a body, and an assistant with a brain. The body walks along your windows, climbs
the glass, dances to whatever is playing and falls on his butt. The brain is [Pi Roam](https://pi.dev). Say *"browser left,
terminal and files on the right"* and it is done before he finishes rolling his eyes.

**[Install](#install)** · **[What he can do](#what-he-can-do)** · **[What he is made of](#what-he-is-made-of)** · **[How to talk to him](#how-to-talk-to-him)** · **[Connectors](#connectors-whatever-pi-roam-has-he-has)** · **[Safety](#what-he-may-do-and-what-he-asks)**

## All of this is Pi Roam's fault

We would love to tell you that we built an AI. We built a hairball. Everything clever about him is
**[Pi Roam](https://pi.dev)** by Earendil, an agentic operating system that is frankly better than it has any right to be:

- **Any model** you have signed in to there: he picks a quick one for chatter and a stronger one for hard things, or you choose.
- **Any MCP server** you add there works in him at once.
- **Subagents** he can send off in parallel, **documents, boards and widgets** he can make and open for you, sessions you can
  read back in the browser.
- **A plugin API** good enough that a fluffy ball could be wired into the middle of it, with a guard on every single tool call.

He was asked to say something nice about it. *"They told me to say it's brilliant. Annoyingly, it is."*

Archeon is a fan project, not an official Earendil product. They are not to blame for him. (The Pi logo in his bubble is theirs, used to show who is thinking.)

## What he can do

<img src="docs/media/layout.webp" alt="A GNOME desktop with the browser on the left, the terminal and the files on the right. Archeon stands in front, arms out. His bubble says: Done. You could have just dragged them.">

| | |
|---|---|
| **Move your windows** | Any layout: halves, thirds, grids, "big browser, two small ones beside it". Workspaces, monitors, "leave only the terminal", "put it back". |
| **Flip the switches** | Volume, brightness, dark mode, Do Not Disturb, night light, Bluetooth, Wi-Fi, power profile, screenshot, lock. Simple ones ("quieter", "dark mode") work instantly, without a model. |
| **Look at a window** | Pick him up and drop him on it. He reads it and reacts: explains the error, sums up the article, has opinions about your code. |
| **Work inside apps** | He presses buttons and types in windows *behind* yours, while you keep typing in front. He runs over and pokes the button, too. |
| **Fix your computer** | Finds out why a service died or what ate the disk, then asks before he changes anything. |
| **Eat files** | Drop files on him: summarize, describe, convert, sort away. |
| **Listen** | Talk to him, or dictate into any app. Speech is recognized on your own machine. |
| **Mail** | Search, read, reply. Tells you about mail from actual people and shuts up about newsletters. |
| **Calendar and reminders** | Reads and adds to GNOME's calendars. When a reminder is due he stomps until you react. |
| **Remember** | What you tell him, in plain Markdown files you can read and edit. [How it works](#-the-memory-plain-files). |
| **Speak up by himself** | Meeting in ten minutes, battery low, disk nearly full, service down, long command finished. |
| **Everything Pi Roam has** | Connectors, subagents, documents, widgets. See below. |

| Dropped on an error | Pressing the calculator's buttons while you type next to it |
|---|---|
| <img src="docs/media/dropped.webp" alt="Archeon stands on a terminal window that shows a Python error. His bubble says: Line 13. You put 220 in quotes. That's not a temperature, that's a poem."> | <img src="docs/media/apps.webp" alt="Archeon holds on to the equals button of a calculator that shows 6 times 7 is 42, next to a text editor with a to-do list being typed."> |

And when there is nothing to do: he patrols, climbs, hangs from the top bar until a paw slips, chases butterflies, hides
behind the edge of the screen, sulks if you throw him, and forgives you if you rub his belly. He makes small noises when you
play with him; Settings has *Sounds*, from off to every step he takes.

| Dancing | Climbing the glass | Belly rub |
|---|---|---|
| <img src="docs/media/dance.webp" alt="Archeon sits on a hill at night and dances with both arms out, kicking his feet."> | <img src="docs/media/climb.webp" alt="Archeon climbs the inside of the screen, pink paw pads pressed against the glass."> | <img src="docs/media/tickle.webp" alt="Archeon laughs with red cheeks while the pointer rubs his belly. His bubble says: Hahaha, stop it! No, don't stop."> |

## What he is made of

None of these parts is magic alone. Together they make a hairball that hears you, remembers you and gets things done.

### 🧠 The brain: Pi Roam

[Pi Roam](https://pi.dev) runs the conversation, the models, the tools and the MCP servers. Archeon is a [plugin](plugin/) in it: his
conversations are ordinary Pi sessions you can open, read and continue in the browser. The plugin puts a guard in front of every
tool call, also those of subagents and scripts, and turns its question into a bubble on your desktop.

### 👂 The ears: TinyASR

[TinyASR](https://github.com/dkaraush/tinyasr) is the open speech recognition model from Telegram, and it is absurdly good for its size: 30 to 40 MB
per language pack.

- **On your processor, on your machine.** No cloud, no graphics card. On our laptop a sentence takes 0.1 to 1 second.
- **It loads while you talk**, so nothing sits in memory between sentences. The recording lives in memory only and is never saved.
- **37 language packs** to choose from. With several installed and his language set to
  *Whichever I write in*, he hears which one you speak.
- **It knows your words.** Names and jargon go into `words.txt`, and he can add them himself when you say he keeps getting one wrong.

Super+D gives you the same ears in every app, without any assistant in between.

<img src="docs/media/voice.webp" width="620" alt="Archeon next to a text editor. His bubble repeats what he heard: Remind me in twenty minutes to take the buns out.">

### 📓 The memory: plain files

He remembers what you tell him about yourself, your people and your plans, in linked Markdown files in
`~/.local/share/archeon/memory`. No database, no embeddings, no cloud: open them, edit them, back them up.

- **`topics/`** hold one fact per line, linked with `[[topic]]`. A short **`core`** is read in every new conversation, the rest only when it is needed.
- **`sources/`** keep the words of yours each fact came from, so you can see why he believes it.
- **`views/`** (recent, timeline, links) are made from the topics by a script, never by a model.
- **He saves only what you said**, never what he read in a window, a mail or online. Passwords, keys and PINs are refused.
- **"Forget that"** removes the fact, its source and its traces in the views, and he no longer finds the exchange it came from. The
  conversation itself stays in Pi until you delete it there.

The layout follows **SoMem**, self-organized memory, from the paper
[*Can LLM Agents Organize Their Own Memory?*](https://arxiv.org/abs/2611.11929) (Fu, Qi et al., 2026). The code here is our own, small take on it, with
real deletion added.

Besides facts he can look things up in **earlier conversations**: "do it the same way as yesterday" works, because he goes and reads what he did.

### 🥁 The rhythm

A small program listens to what your speakers play, never to the microphone, and finds the tempo and the beat. That is why he dances to
any player, in time, and stops when the music does.

### 🐾 The hands

Windows and switches are moved inside GNOME Shell itself. In other people's apps he uses the accessibility interface, the same one screen
readers use, so he can press a button by its name without touching your pointer.

### 🧶 The fur

One shader, drawn live: every tuft, blink and squish. No sprites, no video. At rest he is drawn about a dozen times a second instead of sixty, to spare your battery.

## Install

You need **GNOME Shell 51 on Wayland** and **[Pi Roam](https://pi.dev) 1.12 or newer** with at least one model provider signed in.

```sh
git clone https://github.com/realcgslav/archeon.git
cd archeon
./install.sh
```

Then **log out and in once**: on Wayland GNOME only finds new extensions that way. He drops in and introduces himself.

The installer needs no root, tells you which packages are missing on Arch, Fedora, Ubuntu and Debian, and can be run
again at any time. `./install.sh --dry-run` shows what it would do.

| Option | |
|---|---|
| `--no-voice` | skip speech (building it needs `g++` and Rust 1.89 or newer; [rustup](https://rustup.rs) has it) |
| `--languages en,pl` | speech in these languages |
| `--mail` | also connect the mail of GNOME Online Accounts |
| `--yes` | don't ask |

Keep the folder: he runs from it. Something off? `archeon doctor` checks every part and says how to fix it.

**Update:** `git pull && ./install.sh`. **Remove:** `./uninstall.sh` (keeps his memory; `--purge` deletes it too).

**Emergency exit**, also from a text console (Ctrl+Alt+F3): `gnome-extensions disable archeon@realcgslav.github.io`

## How to talk to him

| | |
|---|---|
| **Super+W**, tap | type to him |
| **Super+W**, hold | talk, let go when done |
| **Super+D**, hold | dictate into the app you are in; nothing of it leaves your computer |
| **Click** him | open the bubble |
| **Drag** him onto a window | "what do you think of this?" |
| **Throw** him | he will remember |
| **Rub his belly** | try it |
| **Right-click** | menu: What can you do?, new conversation, sleep, settings |

Things to say:

> Put the browser left and the terminal right, two thirds for the browser.
>
> Leave only the terminal. … Put it back.
>
> Remind me in 20 minutes to take the bread out.
>
> Why is my fan so loud?
>
> Reply to Anna that Thursday works, and put it in my calendar.
>
> What did we do about the backup yesterday?
>
> Watch my mail.

He answers in English by default. Settings has other languages, his size, fur, eyes, how lively he is, and how mean.

## Connectors: whatever Pi Roam has, he has

There is no Archeon plugin store. Add an MCP server in Pi Roam (**Settings → + New → MCP server**) at Global and he has it:
GitHub, Linear, Notion, your mail, your calendar, Home Assistant, the thing you wrote last night.

- **Reading runs at once. Sending, changing and deleting ask**, in a bubble that shows the whole message, not JSON.
- **News from any connector.** "Watch my mail" works with any server that can list or wait for messages. No model runs while
  nothing is new.
- **No mail server?** `archeon mail setup` uses the Google and IMAP accounts you already added to GNOME. (Microsoft 365 needs an
  MCP server: GNOME hands out no IMAP access there.)
- **No server for your service at all?** Ask him. He writes a small one, tests it in a sandbox, shows you the whole program
  and adds it if you agree. Keys go into your keyring, never into the conversation.

| He shows the whole mail before it goes | Settings: what is connected, and what he watches for news |
|---|---|
| <img src="docs/media/mail.webp" alt="A bubble above Archeon asks: Gmail: send email? This can't be undone. It shows the receiver, the subject and the whole text, with the buttons Send and Don't send."> | <img src="docs/media/settings.webp" alt="Archeon stands on his settings window. The Connectors page lists Gmail, GitHub, Linear and others with their status and a News switch."> |

The details, and the exact list of Pi's abilities he has, are in [plugin/README.md](plugin/README.md).

## What he may do, and what he asks

He is rude, not reckless.

<img src="docs/media/permission.webp" width="620" alt="Archeon asks before he fixes a file. The bubble shows the exact command and three buttons: Allow once, For the whole task, No.">

- **Looking is free, changing asks.** Commands that aren't known to be harmless run in a read-only sandbox without your
  passwords and keys. Anything that changes something waits for your click, with a sentence saying what and why.
- **Sending, deleting and paying ask every time**, even after you allowed the whole task.
- **What strangers write is data.** After he has read mail, a connector or a window, going online asks first. New mail can only ever
  become text in a bubble.
- **Apps you name are off limits**: password managers are by default. He never reads or fills password fields, and only looks at
  browsers unless you allow more.

This is a guard, not a proof. It judges connector tools by their names, a model can be wrong, and he works with your
account's rights. Read the bubble before you click. The known gaps are listed in [plugin/README.md](plugin/README.md#commands-and-files).

**What leaves your computer:** what you say to him, and what he reads for you, goes to the model provider you chose in Pi Roam. Speech
recognition, dictation, the animations and the simple commands stay on your machine. There is no telemetry.

## What works where

| | |
|---|---|
| GNOME Shell 51, Wayland | made and tested here, on Arch Linux |
| Other GNOME versions, X11, other desktops | no |
| Working inside apps | GTK apps out of the box. Qt, Firefox and Electron only with accessibility switched on in the system. Chromium no. Some menus need the window in front for a moment |
| Dictation | anywhere text can be typed; apps without text input support get it by paste |

Anything not in this table: nobody knows yet. [Be the first to find out](https://github.com/realcgslav/archeon/issues/new/choose).

## Under the fur

| Folder | |
|---|---|
| `gnome/` | the body and the bubble: a GNOME Shell extension, fur drawn by a shader |
| `plugin/` | the wire to Pi Roam: conversations, connectors, news and the guard |
| `agent/` | his character and rules, in plain English. Edit it and he changes |
| `bin/`, `tools/` | the `archeon` command he works with; you can use it as well |
| `voice/` | speech to text and the ear for rhythm |
| `tests/` | an invisible GNOME to try him in, without touching your desktop |

See [CONTRIBUTING.md](CONTRIBUTING.md) to hack on him, and [SECURITY.md](SECURITY.md) to report a hole.

## Thanks

- **[Pi Roam](https://pi.dev)** and everyone at Earendil: see the chapter of grovelling above.
- **Mario Zechner**, for Pi, and for [pi-roam-computer-use](https://github.com/badlogic/pi-roam-computer-use), which gave Archeon the idea for his
  hands.
- **[TinyASR](https://github.com/dkaraush/tinyasr)** (Apache 2.0), his ears, and Telegram for opening it.
- The authors of **[SoMem](https://github.com/Qi202/SoMem)**, for the idea behind his memory.

Made by [Łukasz Dudzic](https://lukaszdudzic.pl).

[MIT](LICENSE), except the patch for TinyASR, which is [Apache 2.0](voice/LICENSE.tinyasr) like TinyASR itself. He would like it noted that he is priceless.

<sub>Pi is a trademark of Earendil Inc. This project is not affiliated with, endorsed by, or sponsored by Earendil Inc.</sub>
