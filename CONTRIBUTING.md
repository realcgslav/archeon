# Hacking on Archeon

Try him in an invisible GNOME with a pretend Pi. It has its own home, bus and settings, so your desktop is out of reach.

```sh
tests/gnome.sh start
tests/gnome.sh say 'hello'
tests/gnome.sh run 'await shot("/tmp/him.png"); return A._pet.mode'   # A is his body
tests/gnome.sh stop
tests/poses.sh /tmp/poses.png        # after start: a sheet of his poses
tests/gnome.sh run "$(cat tests/sounds.js)"   # his sounds, after ARCHEON_AUDIO=yes tests/gnome.sh start
```

The plugin has tests of its own: see [plugin/README.md](plugin/README.md#develop).

After a change to `gnome/`, switch the extension off and on; after one to `plugin/`, run `pi-roam apply`.

A few house rules:

- **Look at the frames.** Limbs stay short, chubby and symmetrical, and never cover his eyes. If a pose looks ugly in one
  frame, it is ugly.
- **Never test on a real desktop's settings.** That is what the test GNOME is for.
- **When in doubt, he asks.** A needless question costs a click, a missing one costs more. Changes to the guard need a test
  with the nasty version of the command.
- **No secrets, no personal data** in code, tests or screenshots.
- His lines live in `gnome/locale/`. A new language is one more file there, listed in `gnome/locale/index.js`.
