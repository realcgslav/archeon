#!/usr/bin/env python3
"""Archeon's hands in real windows, inside the test GNOME: hands.py [apps]. With 'apps' also Text Editor, Files and Calculator.

Every action is checked twice: in the program it was meant for, which writes down what really happened to it, and on the
desktop, where the window in front, the keyboard, the pointer and the order of the windows must be as before."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAME = os.environ.setdefault("ARCHEON_TEST", "hands")
GNOME = str(HERE / "gnome.sh")
ROOT = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "archeon" / f"test-{NAME}"
LOG, MINE = ROOT / "events", ROOT / "mine"
bad = 0


def shell(code):
    return json.loads(subprocess.run([GNOME, "run", code], capture_output=True, text=True).stdout)


def app(*args):
    p = subprocess.run([GNOME, "exec", str(HERE.parent / "tools" / "app"), *args], capture_output=True, text=True)
    return (p.stdout + p.stderr).strip()


def start(*argv, wait=2.0):
    subprocess.Popen([GNOME, "exec", *argv], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    time.sleep(wait)


def wait_for(title):
    """Until a window is there, however long the computer takes"""
    for _ in range(60):
        if title in shell("return global.get_window_actors().map(a => a.meta_window.get_title() ?? '')"):
            return time.sleep(0.5)
        time.sleep(0.5)
    sys.exit(f"{title} never opened")


def around():
    return shell("return [global.display.focus_window?.get_title(), global.get_window_actors().map(a => a.meta_window.get_id()), global.get_pointer().slice(0, 2), global.stage.get_grab_actor() !== null]")


def events():
    return LOG.read_text().splitlines() if LOG.exists() else []


def check(what, ok, more=""):
    global bad
    bad += not ok
    print(("ok   " if ok else "FAIL ") + what + ("" if ok else f"\n     {more}"), flush=True)


def act(*args, did=None, says=None, quiet=True, settle=0.2):
    """One command: `did` is the line the program must write (None: it must write none), `says` a part of the answer."""
    before, old = around(), events()
    answer = app(*args)
    # the program may be slow to write; what it must not write has the same time to turn up late
    until = time.monotonic() + (5 if did else settle)
    while time.monotonic() < until and (not did or len(events()) == len(old)):
        time.sleep(0.05)
    after, new = around(), events()[len(old) :]
    ok = new == ([did] if did else []) and (says is None or says in answer) and "Traceback" not in answer
    check(" ".join(args), ok, f"wrote {new}, answered: {answer}")
    if quiet:
        # a password pasted nowhere, a window raised nowhere
        check("  nothing disturbed", before == after, f"{before}\n     {after}")
    else:
        check("  the front is as before", before[0] == after[0] and before[2] == after[2] and not after[3], f"{before}\n     {after}")
    return answer


def main():
    subprocess.run([GNOME, "start"], stdout=subprocess.DEVNULL)
    # the desktop starts this one through systemd, which the test session doesn't have
    start("/usr/lib/at-spi2-registryd", wait=1)
    four = str(HERE / "hands" / "four.js")
    start("gjs", four, str(LOG))
    start("gjs", str(HERE / "hands" / "three.js"), str(LOG))
    if real := "apps" in sys.argv:
        (ROOT / "files").mkdir()
        (ROOT / "files" / "a.txt").write_text("hello\n")
        start("gnome-text-editor", str(ROOT / "files" / "a.txt"))
        start("gnome-calculator")
        start("nautilus", str(ROOT / "files"))
    start("gjs", str(HERE / "hands" / "mine.js"), str(MINE))
    for title in ("Everything", "Three", "Mine"):
        wait_for(title)
    shell("Main.activateWindow(global.get_window_actors().map(a => a.meta_window).find(w => w.get_title() === 'Mine')); await sl(500); return 1")
    E = "Everything"
    check("the list", E in app("list") and "Mine  (in front)" in app("list"), app("list"))
    tree = app("tree", E, "--all")
    check("the tree", all(t in tree for t in ('field "Your name"', 'button "Off" (disabled)', 'switch "Light" (off)', 'choice "Colour" = Red', 'slider "Loudness" = 3', 'row "Row 29"', "win.save")), tree)
    check("no password is read", "hunter" not in tree and tree.count("password") == 2, tree)
    picture = Path(app("shot", E))
    check("a picture of a covered window", picture.exists() and picture.stat().st_size > 5000, str(picture))

    print("-- GTK 4, all behind another window")
    act("type", E, "Zażółć 🐱", "--field", "Your name")
    act("press", E, "Greet", did="greeted Zażółć 🐱", says='+ button "Greeted"')
    act("type", E, " and you", "--field", "Your name")
    act("key", E, "Return", "--field", "Your name", says="--may-disturb")
    act("type", E, "two\nlines", "--field", "Note", "--replace")
    act("press", E, "Nothing", says="Nothing in the window changed")
    act("press", E, "Light", did="light true")
    act("set", E, "Loudness", "7", did="loudness 7")
    act("set", E, "", "12", did="count 12")
    act("set", E, "", "1000", says="Failed")
    act("press", E, "Twin", says="Add --nth")
    act("press", E, "Twin", "--nth", "2", did="twin 2")
    act("press", E, "Off", says="Failed")
    act("press", E, "save", did="saved")
    act("press", E, "--menu", "Main Menu > Save", did="saved")
    act("press", E, "Row 20", says="Selected")
    act("scroll", E, "bottom", says="Scrolled")
    act("scroll", E, "top", says="Scrolled")
    act("press", E, "Ask", says="Delete the file?")
    act("press", E, "OK", says="--final")
    act("press", E, "OK", "--final", did="answered yes", settle=0.6)

    print("-- refused")
    act("press", E, "Sen", says="--final")
    act("press", E, "Send", did="sent")
    act("press", E, "Agree", says="Failed")
    act("press", E, "Main Menu", says="Failed")
    act("press", E, "--menu", "Main Menu > Pick Red", says="--may-disturb")
    act("press", E, "Gone", says="nothing here is called")
    act("key", E, "Tab", says="--may-disturb")
    act("click", E, "Agree", says="--may-disturb")
    act("type", E, "x", "--field", "", "--nth", "7", says="Failed")
    shell("const s = new Gio.Settings({settings_schema: Main.extensionManager.lookup('archeon@realcgslav.github.io').stateObj.getSettings().settings_schema}); s.set_strv('blind-apps', ['gjs', 'test.archeon.everything']); return 1")
    act("press", E, "Nothing", says="off limits")
    check("no title of a blind window", "Everything" not in "".join(line.split("  ", 2)[-1] for line in app("list").splitlines() if "off limits" in line and "test.archeon" not in line), app("list"))
    act("shot", E, says="off limits")
    shell("const s = new Gio.Settings({settings_schema: Main.extensionManager.lookup('archeon@realcgslav.github.io').stateObj.getSettings().settings_schema}); s.reset('blind-apps'); return 1")

    start("kgx", wait=2.5)
    start("gnome-extensions", "prefs", "archeon@realcgslav.github.io", wait=2.5)
    shell("Main.activateWindow(global.get_window_actors().map(a => a.meta_window).find(w => w.get_title() === 'Mine')); await sl(500); return 1")
    act("type", "terminal", "echo no", says="run the command itself")
    act("press", "Extensions", "May press and type in browsers", says="settings of extensions")

    print("-- GTK 3")
    act("type", "Three", "Zażółć")
    act("press", "Three", "Greet", did="3 greeted Zażółć")
    act("key", "Three", "Return", "--nth", "1", did="3 entered Zażółć")
    act("press", "Three", "Agree", did="3 agree true")
    act("press", "Three", "--menu", "File > Save", did="3 saved")
    act("set", "Three", "", "8", did="3 scale 8")
    check("no password is read", "hunter" not in app("tree", "Three", "--all"))

    print("-- a window that opens itself")
    act("press", E, "Another window", did="opened", says="A window opened", quiet=False)
    shell("for (const a of global.get_window_actors()) if (a.meta_window.get_title() === 'Another') a.meta_window.delete(global.get_current_time()); await sl(500); return 1")

    print("-- with --may-disturb")
    act("click", E, "Agree", "--may-disturb", did="agree true", quiet=False)
    act("press", E, "--menu", "Main Menu > Pick Red", "--may-disturb", did="picked red", quiet=False)
    act("press", E, "--menu", "Main Menu > More > Pick Blue", "--may-disturb", did="picked blue", quiet=False)
    act("press", E, "--menu", "Main Menu > Nope", "--may-disturb", says="There are: Save", quiet=False)
    act("press", E, "--menu", "Colour > Blue", "--may-disturb", did="colour Blue", quiet=False)
    act("press", E, "--menu", "Colour > Red", "--may-disturb", did="colour Red", quiet=False)
    act("press", E, "--menu", "Colour > Pink", "--may-disturb", says="There are: Red, Green, Blue", quiet=False)
    act("key", E, "Return", "--field", "Your name", "--may-disturb", did="entered Zażółć 🐱 and you", quiet=False)
    act("key", E, "Tab", "a", "ctrl+a", "--field", "Your name", "--may-disturb", quiet=False)

    print("-- while the person types")
    p = subprocess.Popen([GNOME, "run", "for (const c of 'my own words') { ptr.key(c.charCodeAt(0), 1); ptr.key(c.charCodeAt(0), 0); await sl(90); } return 1"], stdout=subprocess.DEVNULL)
    act("press", E, "Twin", "--nth", "1", did="twin 1")
    act("type", E, "his", "--field", "Your name", "--replace")
    p.wait()
    time.sleep(0.3)
    check("every key went to the window in front", MINE.exists() and MINE.read_text() == "my own words", MINE.exists() and MINE.read_text())

    try:
        import PySide6  # noqa: F401

        print("-- Qt, with accessibility switched on")
        start("gdbus", "call", "--session", "--dest", "org.a11y.Bus", "--object-path", "/org/a11y/bus", "--method", "org.freedesktop.DBus.Properties.Set", "org.a11y.Status", "IsEnabled", "<true>", wait=1)
        start("python3", str(HERE / "hands" / "qt.py"), str(LOG), wait=3)
        shell("Main.activateWindow(global.get_window_actors().map(a => a.meta_window).find(w => w.get_title() === 'Mine')); await sl(500); return 1")
        act("type", "Cute", "Zażółć")
        act("press", "Cute", "Greet", did="q greeted Zażółć")
        act("press", "Cute", "Agree", did="q agree True")
        act("press", "Cute", "--menu", "File > Save", did="q saved")
        act("press", "Cute", "--menu", "Red > Green", "--may-disturb", did="q colour Green", quiet=False)
        check("no password is read", "hunter" not in app("tree", "Cute", "--all"))
    except ImportError:
        print("skip Qt: no PySide6")

    if real:
        print("-- real apps")
        act("type", "Text Editor", "\nfrom behind")
        act("press", "Text Editor", "page.save")
        check("saved from behind", (ROOT / "files" / "a.txt").read_text() == "hello\nfrom behind\n", (ROOT / "files" / "a.txt").read_text())
        for k in "6×7=":
            act("press", "Calculator", k)
        check("6×7", "= 42" in app("tree", "Calculator"), app("tree", "Calculator"))
        act("press", "Files", "a.txt", says="Selected")
        act("press", "Files", "win.go-home", says="The title is now")

    subprocess.run([GNOME, "stop"])
    print(f"\n{bad} failed" if bad else "\nall fine")
    sys.exit(bool(bad))


main()
