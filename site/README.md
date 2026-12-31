# The page

https://realcgslav.github.io/archeon/, where Archeon lives on the blocks of the page.

```sh
site/build                                  # writes site/dist, needs only Node
python3 -m http.server -d site/dist 8000    # http://localhost:8000
site/test                                   # an hour of his life without a browser, and the sentences of the demo
```

`gnome/pet.js`, `gnome/shader.js` and `gnome/locale/en.js` are copied from the extension as they are. In the page an import map gives
their GNOME imports the small stand-ins in `src/stand-in/`. When the extension starts to use something the stand-ins don't know, the
build stops and names it.

| | |
|---|---|
| `src/page.js` | what `gnome/main.js` is on the desktop: settings, blocks as windows, bubble, remarks |
| `src/stand-in/` | Clutter, Cogl, GLib, GObject, Meta, St and the shell's `main.js` for a browser |
| `src/desk.js` | the pretend desktop: simple rules, no model |
| `src/index.html` | the text. `data-win` makes a block something he can stand on, `data-say` is what he says when dropped on it |
| `pictures.sh` | makes the small pictures from `docs/media` again; needs ffmpeg |

The film is `site/film.mp4`, not in the repository: `gh release download -p archeon-page.mp4 -O site/film.mp4`. Without it the button downloads it from the release. `/#test` puts him into `window.pet` for the console.

The font is a Latin subset of [Adwaita Sans](https://gitlab.gnome.org/GNOME/adwaita-fonts), GNOME's own, under the
[SIL Open Font License](src/font-license.txt).
