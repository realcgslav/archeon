# How he works

None of these parts is magic alone. Together they make a hairball that hears you, remembers you and gets things done.

<img src="media/architecture.svg" alt="You talk, type or drop files on Archeon. A guard checks everything on its way to Pi Roam and asks in his bubble: Allow once or No. All of it runs on your computer; only the model provider is outside.">

## 🧠 The brain: Pi Roam

[Pi Roam](https://pi.dev) runs the conversation, the models, the tools and the MCP servers. Archeon is a [plugin](../plugin/) in it: his
conversations are ordinary Pi sessions you can open, read and continue in the browser. The plugin puts a guard in front of every
tool call, also those of subagents and scripts, and turns its question into a bubble on your desktop.

## 👂 The ears: TinyASR

[TinyASR](https://github.com/dkaraush/tinyasr) is the open speech recognition model from Telegram, and it is absurdly good for its size: 30 to 40 MB
per language pack.

- **On your processor, on your machine.** No cloud, no graphics card. On my laptop a sentence takes 0.1 to 1 second.
- **It loads while you talk**, so nothing sits in memory between sentences. The recording lives in memory only and is never saved.
- **37 language packs** to choose from. With several installed and his language set to
  *Whichever I write in*, he hears which one you speak.
- **It knows your words.** Names and jargon go into `words.txt`, and he can add them himself when you say he keeps getting one wrong.

Super+D gives you the same ears in every app, without any assistant in between.

<img src="media/voice.webp" width="620" alt="Archeon holds his cheeks. His bubble repeats what he heard: Buns out in twenty minutes.">

## 📓 The memory: plain files

He remembers what you tell him about yourself, your people and your plans, in linked Markdown files in
`~/.local/share/archeon/memory`. No database, no embeddings, no cloud: open them, edit them, back them up.

- **`topics/`** hold one fact per line, linked with `[[topic]]`. A short **`core`** is read in every new conversation, the rest only when it is needed.
- **`sources/`** keep the words of yours each fact came from, so you can see why he believes it.
- **`views/`** (recent, timeline, links) are made from the topics by a script, never by a model.
- **He saves only what you said**, never what he read in a window, a mail or online. Passwords, keys and PINs are refused.
- **"Forget that"** removes the fact, its source and its traces in the views, and he no longer finds the exchange it came from. The
  conversation itself stays in Pi until you delete it there.

The layout follows **SoMem**, self-organized memory, from the paper
[*Can LLM Agents Organize Their Own Memory?*](https://arxiv.org/abs/2611.11929) (Fu, Qi et al., 2026). The code here is my own, small take on it, with
real deletion added.

Besides facts he can look things up in **earlier conversations**: "do it the same way as yesterday" works, because he goes and reads what he did.

## 🥁 The rhythm

A small program listens to what your speakers play, never to the microphone, and finds the tempo and the beat. That is why he dances to
any player, in time, and stops when the music does.

## 🐾 The hands

Windows and switches are moved inside GNOME Shell itself. In other people's apps he uses the accessibility interface, the same one screen
readers use, so he can press a button by its name without touching your pointer.

## 🧶 The fur

One shader, drawn live: every tuft, blink and squish. No sprites, no video. At rest he is drawn about five times a second instead of sixty, fast asleep once, to spare your battery.

## 🛡️ The guard

Every tool call of the model passes through it, also those of subagents and scripts. There are four outcomes: it runs, it runs in a
read-only sandbox, it waits for your click, or it is refused. How it decides is in [plugin/README.md](../plugin/README.md) and [docs/plugin.md](plugin.md), what it
protects from in [SECURITY.md](../SECURITY.md).
