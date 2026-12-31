#!/usr/bin/env python3
"""What he costs in each state, measured on the shell of a running test GNOME: cost.py [--seconds 15] [--rounds 1] [STATE...]

One line a state: processor and graphics time of the whole shell, in percent of one core and of the card, wakeups of its main thread, his own ticks and the
frames painted, each per second, and the time one of his ticks takes. Compare two versions side by side, a round of each in
turn: other work on the computer moves the numbers."""
import argparse
import json
import os
import statistics
import subprocess
import sys
import time
from pathlib import Path

GNOME = os.environ.get("ARCHEON_GNOME") or str(Path(__file__).resolve().parent / "gnome.sh")
NAME = os.environ.get("ARCHEON_TEST", "main")
CACHE = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
# put him on the ground, awake, with nothing going on
BASE = """const p=A._pet,m=Main.extensionManager;A._close();if(Main.overview.visible)Main.overview.hide();if(p.isDocked)p.undock();p.act=0;p.music=false;p._stop();p.nag=0;p.on=null;
p.busy=false;p.mood='idle';ptr.to(20,400);p.x=900;await sl(2600);p._stop();p.wake();p.sleepAfter=1e6;"""
FOR_EVER = "p._start((function*(){while(true){%s}}).call(p));"
STATES = {
    "off": "Main.extensionManager.disableExtension('archeon@realcgslav.github.io');",
    "awake": "",
    "sitting": FOR_EVER % "this.pose={sit:1,rest:true};yield",
    "asleep": "p.sleep();p.idle=0;",
    "deep sleep": "p.sleep();p.idle=2e6;",
    "deep sleep, text selected": "p.sleep();p.idle=2e6;const w=global.display.focus_window??global.get_window_actors()[0]?.meta_window;A._sel={at:Date.now(),win:w,app:''};A._watchClicks();",
    "panel": "p.dock();",
    "overview": "Main.overview.show();",
    "walking": FOR_EVER % "yield* this._walkTo(this.x>800?500:1000)",
    "dancing": "p.act=.4;p.music=true;p._start(p._groove());p.lastPlay='_groove';",
}
COUNT = """const c=globalThis.cost??={t:0,n:0,f:0};if(A?._pet&&!A._pet.counted){const q=A._pet,T=q._tick.bind(q);q.counted=true;q._tick=()=>{const a=GLib.get_monotonic_time();T();c.t+=GLib.get_monotonic_time()-a;c.n++}}
if(!c.on)c.on=global.stage.connect('after-paint',()=>{c.f++});"""


def shell(code):
    said = subprocess.run([GNOME, "run", code], capture_output=True, text=True, timeout=90).stdout.strip()
    if said.startswith("ERR"):
        sys.exit(said)
    return json.loads(said)


def pid():
    home = str(CACHE / "archeon" / f"test-{NAME}")
    for one in Path("/proc").glob("[0-9]*"):
        try:
            if (one / "comm").read_text().strip() == "gnome-shell" and f"HOME={home}\0" in (one / "environ").read_text():
                return one
        except OSError:
            continue
    sys.exit("no test GNOME of that name runs")


def graphics(proc):
    """Seconds the card worked for this process, by what its driver says about each open connection."""
    seen = {}
    for one in (proc / "fdinfo").iterdir():
        try:
            said = dict(line.split(":", 1) for line in one.read_text().splitlines() if ":" in line)
        except OSError:
            continue
        if "drm-engine-render" in said:
            seen[said.get("drm-client-id")] = int(said["drm-engine-render"].split()[0]) / 1e9
    return sum(seen.values())


def now(proc):
    words = (proc / "stat").read_text().rsplit(")", 1)[1].split()
    waits = next(int(line.split()[1]) for line in (proc / "task" / proc.name / "status").read_text().splitlines() if line.startswith("voluntary"))
    return time.monotonic(), (int(words[11]) + int(words[12])) / os.sysconf("SC_CLK_TCK"), waits, graphics(proc)


def main():
    ask = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ask.add_argument("--seconds", type=float, default=15)
    ask.add_argument("--rounds", type=int, default=1)
    ask.add_argument("--json", action="store_true")
    ask.add_argument("states", nargs="*", default=list(STATES))
    said = ask.parse_args()
    proc, found = pid(), {}
    for _ in range(said.rounds):
        for state in said.states:
            shell(f"{BASE}{COUNT}{STATES[state]}return 1")
            # the shell settles, and the words of this test are gone from its thread
            time.sleep(3)
            shell("Object.assign(globalThis.cost,{t:0,n:0,f:0});return 1")
            start = now(proc)
            time.sleep(said.seconds)
            end = now(proc)
            count = shell("return globalThis.cost")
            took = end[0] - start[0]
            found.setdefault(state, []).append([(end[1] - start[1]) / took * 100, (end[3] - start[3]) / took * 100, (end[2] - start[2]) / took, count["n"] / took, count["f"] / took, count["t"] / max(1, count["n"]) / 1000])
            if state == "off":
                shell("await Main.extensionManager.enableExtension('archeon@realcgslav.github.io');await sl(2500);return 1")
    rows = {state: [round(statistics.median(column), 2) for column in zip(*rounds)] for state, rounds in found.items()}
    if said.json:
        print(json.dumps(rows))
        return
    print(f"{'':28s}{'CPU %':>8s}{'GPU %':>8s}{'wakeups/s':>11s}{'ticks/s':>9s}{'frames/s':>10s}{'ms/tick':>9s}")
    for state, row in rows.items():
        print(f"{state:28s}{row[0]:8.2f}{row[1]:8.2f}{row[2]:11.1f}{row[3]:9.1f}{row[4]:10.1f}{row[5]:9.2f}")


if __name__ == "__main__":
    main()
