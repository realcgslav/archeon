"""install.sh, uninstall.sh and doctor in a throwaway home, with a pretend Pi and GNOME that never touch the real ones."""
import json
import os
import shutil
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
UUID = "archeon@realcgslav.github.io"
PI = """#!/bin/bash
echo "$*" >> "$HOME/pi.log"
case "$1 $2" in
"status ") printf 'running\\n  port            %s\\n' "$PORT" ;;
"plugin sources") echo "{\\"sources\\":[$(cat "$HOME/sources" 2> /dev/null)]}" ;;
"plugin install")
  [ ! -s "$HOME/sources" ] || { echo "refused: \\"realcgslav.archeon\\" is also claimed by another"; exit 1; }
  echo "{\\"source\\":\\"dir:$3\\",\\"plugins\\":[\\"realcgslav.archeon\\"]}" > "$HOME/sources"; echo secret > "$HOME/.config/archeon/token" ;;
"plugin remove") grep -qF "$3" "$HOME/sources" && rm "$HOME/sources" ;;
"login --link") echo "Open http://127.0.0.1:1/owner/#once"; echo "It works once." ;;
esac
"""
EXTENSIONS = """#!/bin/bash
echo "$*" >> "$HOME/gnome.log"
[ "$1" = enable ] && exit 1   # as GNOME answers about an extension it hasn't met yet
exit 0
"""


class Pi(BaseHTTPRequestHandler):
    def answer(self):
        self.rfile.read(int(self.headers.get("content-length") or 0))
        self.server.asked.append((self.command, self.path, self.headers["authorization"]))
        body = json.dumps({"project": "p", "made": True, "models": self.server.models, "connectors": self.server.connectors}).encode()
        self.send_response(200)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = answer

    def log_message(self, *_):
        pass


@unittest.skipUnless(all(map(shutil.which, ("gsettings", "glib-compile-schemas", "g++", "bwrap"))), "needs GNOME's programs")
class Install(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.repo = self.home / "a copy/archeon"
        shutil.copytree(ROOT, self.repo, ignore=shutil.ignore_patterns("node_modules", ".git", "__pycache__", "docs"))
        fake = self.home / "fake"
        fake.mkdir()
        for name, text in {"pi-roam": PI, "gnome-extensions": EXTENSIONS, "gnome-shell": "#!/bin/bash\necho GNOME Shell 51.2\n", "dconf": "#!/bin/bash\n"}.items():
            (fake / name).write_text(text)
            (fake / name).chmod(0o755)
        self.server = HTTPServer(("127.0.0.1", 0), Pi)
        self.server.asked = []
        self.server.models = [{"id": "a/b"}]
        self.server.connectors = [{"name": "Linear", "status": "connected", "tools": 3, "where": "global"}]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        # settings go to a file of this home, never to the real dconf
        self.env = {"PATH": f"{fake}:/usr/bin:/bin", "HOME": str(self.home), "GSETTINGS_BACKEND": "keyfile", "XDG_SESSION_TYPE": "wayland", "LANG": "C.UTF-8", "PORT": str(self.server.server_port), "DBUS_SESSION_BUS_ADDRESS": "unix:path=/nonexistent"}

    def run_it(self, name, *args, code=0, **env):
        done = subprocess.run([self.repo / name, *args], capture_output=True, text=True, env={**self.env, **env}, timeout=120, stdin=subprocess.DEVNULL)
        self.assertEqual(done.returncode, code, done.stdout + done.stderr)
        return done.stdout + done.stderr

    def enabled(self, value=None):
        command = ["gsettings", "set", "org.gnome.shell", "enabled-extensions", value] if value else ["gsettings", "get", "org.gnome.shell", "enabled-extensions"]
        return subprocess.run(command, capture_output=True, text=True, env=self.env, timeout=20).stdout

    def files(self):
        return sorted(str(p.relative_to(self.home)) for p in self.home.rglob("*") if not p.is_relative_to(self.repo) and p.name not in ("pi.log", "gnome.log"))

    def test_installs_twice_and_goes_away(self):
        self.enabled("['dash@example.org']")
        (self.home / ".config/archeon").mkdir(parents=True)
        (self.home / ".config/archeon/config.json").write_text('{"avoid": ["x"]}')
        for _ in range(2):
            said = self.run_it("install.sh", "--yes", "--no-voice")
            self.assertIn("Log out and in again", said)
        link = self.home / ".local/share/gnome-shell/extensions" / UUID
        self.assertEqual(link.resolve(), self.repo / "gnome")
        self.assertTrue((link / "schemas/gschemas.compiled").exists())
        config = json.loads((self.home / ".config/archeon/config.json").read_text())
        self.assertEqual(config, {"avoid": ["x"], "url": f"http://127.0.0.1:{self.env['PORT']}", "home": str(self.repo)})
        self.assertEqual(self.enabled().strip(), f"['dash@example.org', '{UUID}']")
        self.assertIn(("POST", "/x/realcgslav.archeon/setup", "Bearer secret"), self.server.asked)
        log = (self.home / "pi.log").read_text()
        self.assertEqual((log.count("plugin install"), log.count("apply")), (1, 1))
        self.assertTrue((self.home / ".local/share/archeon/voice/rhythm").exists())
        doctor = subprocess.run([self.home / ".local/bin/archeon", "doctor"], capture_output=True, text=True, env=self.env, timeout=120).stdout
        self.assertIn("connector Linear, 3 tools", doctor)
        self.assertIn("log out and in again", doctor)

        note = self.home / ".local/share/archeon/memory/topics/core.md"
        note.parent.mkdir(parents=True)
        note.write_text("- fact")
        self.run_it("uninstall.sh", "--yes")
        self.assertEqual(self.enabled().strip(), "['dash@example.org']")
        self.assertFalse(link.is_symlink() or (self.home / ".local/bin/archeon").is_symlink() or (self.home / ".config/archeon/token").exists())
        self.assertFalse((self.home / "sources").exists() or (self.home / ".local/share/archeon/voice").exists())
        self.assertTrue(note.exists())
        self.run_it("uninstall.sh", "--yes", "--purge")
        self.assertFalse((self.home / ".local/share/archeon").exists() or (self.home / ".config/archeon").exists())

    def test_dry_run_changes_nothing(self):
        self.enabled("[]")
        before = self.files()
        self.assertIn("nothing was changed", self.run_it("install.sh", "--dry-run", "--no-voice", "--mail"))
        self.assertEqual(self.files(), before)

    def test_refuses_next_to_another_archeon(self):
        self.enabled("['archeon@old.example']")
        before = self.files()
        said = self.run_it("install.sh", "--yes", code=1)
        self.assertIn("gnome-extensions disable archeon@old.example", said)
        self.assertEqual(self.files(), before)

    def test_leaves_foreign_files_alone(self):
        own = self.home / ".local/bin/archeon"
        own.parent.mkdir(parents=True)
        own.write_text("mine")
        self.assertIn("isn't mine", self.run_it("install.sh", "--yes", code=1))
        self.assertEqual(own.read_text(), "mine")

    def fake(self, name, text):
        path = self.home / "fake" / name
        path.write_text(f"#!/bin/bash\n{text}\n")
        path.chmod(0o755)

    def test_no_model_is_said_at_the_end(self):
        self.server.models = []
        said = self.run_it("install.sh", "--yes", "--no-voice")
        self.assertIn("One thing left: sign in to a model", said)
        self.assertIn("http://127.0.0.1:1/owner/#once", said)
        self.assertNotIn("Done.", said)
        self.assertIn("pi-roam login --link", self.run_it("bin/archeon", "doctor", code=1))

    def test_what_it_advises_works_when_copied(self):
        # ~/.local/bin isn't in the PATH of this home
        said = self.run_it("install.sh", "--yes", "--no-voice")
        self.assertIn("~/.local/bin/archeon doctor", said)
        self.assertIn("~/.local/bin/archeon voice", self.run_it("bin/archeon", "doctor", code=1))
        self.assertNotIn("~/.local/bin/archeon", self.run_it("install.sh", "--yes", "--no-voice", PATH=f"{self.env['PATH']}:{self.home}/.local/bin"))

    def test_moved_folder(self):
        self.run_it("install.sh", "--yes", "--no-voice")
        gone, self.repo = self.repo, self.home / "elsewhere"
        gone.rename(self.repo)
        self.assertIn(f"plugin remove {gone}/plugin", self.run_it("uninstall.sh", "--dry-run"))
        # his mail server lay in the old folder too
        self.server.connectors = [{"name": "Mail", "status": "failed", "tools": 0, "where": "archeon"}]
        said = self.run_it("install.sh", "--yes", "--no-voice")
        self.assertIn(f"move him here from {gone}", said)
        self.assertIn("The mail", said)
        self.assertIn(f"dir:{self.repo}/plugin", (self.home / "sources").read_text())
        self.assertEqual((self.home / ".local/bin/archeon").resolve(), self.repo / "bin/archeon")
        # moved again, and this time taken out from where he is now
        gone, self.repo = self.repo, self.home / "third"
        gone.rename(self.repo)
        self.run_it("uninstall.sh", "--yes")
        self.assertFalse((self.home / "sources").exists() or (self.home / ".local/bin/archeon").is_symlink())
        self.assertFalse((self.home / ".local/share/gnome-shell/extensions" / UUID).is_symlink())

    def test_second_copy_asks_before_it_takes_over(self):
        self.run_it("install.sh", "--yes", "--no-voice")
        first, self.repo = self.repo, self.home / "second"
        shutil.copytree(first, self.repo)
        self.assertIn("install.sh --move", self.run_it("install.sh", "--yes", "--no-voice", code=1))
        self.assertIn("so it stays", self.run_it("uninstall.sh", "--dry-run"))
        self.assertIn(str(first), (self.home / "sources").read_text())
        self.run_it("install.sh", "--yes", "--no-voice", "--move")
        self.assertIn(f"dir:{self.repo}/plugin", (self.home / "sources").read_text())
        self.assertTrue((first / "plugin/plugin.json").exists())

    def test_plugin_from_github(self):
        (self.home / "sources").write_text('{"source":"git:github.com/realcgslav/archeon","plugins":["realcgslav.archeon"]}')
        self.assertIn("pi-roam plugin remove git:github.com/realcgslav/archeon", self.run_it("install.sh", "--yes", "--no-voice", code=1))

    def test_not_gnome_is_said(self):
        # nothing of GNOME Shell in the PATH, only what the script itself needs
        self.fake("gnome-shell", "exit 127")
        self.assertIn("this is not GNOME", self.run_it("install.sh", "--yes", code=1))

    def test_old_rust_leaves_him_without_ears(self):
        self.fake("cargo", "echo cargo 1.80.1")
        said = self.run_it("install.sh", "--yes")
        self.assertIn("this one is 1.80", said)
        self.assertIn("voice --languages en", said)
        self.assertIn("Log out and in again", said)
        self.assertFalse((self.home / ".local/share/archeon/voice/hear").exists())
        # and doctor names what the ears need
        self.assertIn("first install what builds them: Rust 1.89", self.run_it("bin/archeon", "doctor", code=1))

    def test_languages_are_checked_first(self):
        self.enabled("[]")
        before = self.files()
        self.assertIn("no language “klingon”", self.run_it("install.sh", "--yes", "--languages", "klingon", code=1))
        self.assertEqual(self.files(), before)
        self.fake("cargo", "echo cargo 1.90.0")
        self.assertIn("build his ears for: en,pl", self.run_it("install.sh", "--dry-run", "--languages", "English,pl"))

    def test_uninstall_deletes_pictures_of_windows(self):
        self.run_it("install.sh", "--yes", "--no-voice")
        picture = self.home / ".cache/archeon/window-1.png"
        picture.parent.mkdir(parents=True, exist_ok=True)
        picture.write_text("x")
        self.run_it("uninstall.sh", "--yes")
        self.assertFalse(picture.parent.exists())

    def test_no_internet_in_plain_words(self):
        self.fake("cargo", "echo cargo 1.90.0")
        self.fake("git", 'case "$*" in *fetch*) echo "fatal: unable to access" >&2; exit 128 ;; *) exec /usr/bin/git "$@" ;; esac')
        said = self.run_it("voice/build.sh", code=1)
        self.assertIn("Is there no internet?", said)
        self.assertNotIn("fatal", said)

    def test_no_connectors_is_said(self):
        self.run_it("install.sh", "--yes", "--no-voice")
        self.server.connectors = []
        self.assertIn("No connectors yet", self.run_it("bin/archeon", "connector", "list"))

    def test_refuses_another_gnome_and_silence(self):
        self.assertIn("--yes", self.run_it("install.sh", "--no-voice", code=1))
        (self.home / "fake/gnome-shell").write_text("#!/bin/bash\necho GNOME Shell 48.1\n")
        self.assertIn("this is GNOME 48", self.run_it("install.sh", "--yes", code=1))


if __name__ == "__main__":
    unittest.main()
