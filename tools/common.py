"""What several of Archeon's tools share: where things are kept, plain words, and the search."""
import errno
import math
import os
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

if sys.argv[1:2] in (["-h"], ["--help"]):
    print(sys.modules["__main__"].__doc__)
    sys.exit()

HOME = Path.home()


def base(name, default):
    """An XDG folder, or its default in the home folder."""
    return Path(os.environ.get(name) or HOME / default)


CONFIG = base("XDG_CONFIG_HOME", ".config") / "archeon"
DATA = base("XDG_DATA_HOME", ".local/share") / "archeon"
STATE = Path(os.environ.get("ARCHEON_STATE") or base("XDG_STATE_HOME", ".local/state") / "archeon")
MEMORY = Path(os.environ.get("ARCHEON_MEMORY") or DATA / "memory")

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
STOP = set("the a an and of to in on at is are was were my your i you he it that this with for do did does what when how".split())


def date(at, year=False):
    """A date in words, always English: strftime would follow the locale."""
    return f"{DAYS[at.weekday()].capitalize()} {at.day} {MONTHS[at.month - 1]}{f' {at.year}' if year else ''}"


def weekday(text):
    """0-6 for 'fri', 'thurs' or 'friday', else None."""
    names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    return next((i for i, name in enumerate(names) if len(text) > 2 and name.startswith(text.lower())), None)


def flat(text):
    """Lower case without accents, so 'café' finds 'Cafe'."""
    text = unicodedata.normalize("NFKD", text.lower().replace("ł", "l"))
    return "".join(c for c in text if not unicodedata.combining(c))


def stems(text):
    """Words cut to a rough stem, so 'invoice' and 'invoices' are one. Crude, but it works for inflected languages too."""
    found = [w for w in re.findall(r"[^\W_]+", flat(text)) if len(w) > 1]
    out = []
    for w in [w for w in found if w not in STOP] or found:
        w = re.sub(r"(?<=\w{3})(?:ings?|ed|(?<!s)s)$", "", w)
        out.append(w[: max(3, len(w) - 2)] if len(w) > 4 else w[:3])
    return out


def rank(query, docs, limit):
    """BM25: the best `limit` of docs, each [thing, stems], for the words of the query, best first."""
    query = set(stems(query))
    seen = Counter(w for _, body in docs for w in set(body))
    size = sum(len(body) for _, body in docs) / max(1, len(docs)) or 1
    scored = []
    for thing, body in docs:
        count = Counter(body)
        score = sum(math.log(1 + (len(docs) - seen[w] + 0.5) / (seen[w] + 0.5)) * count[w] * 2.2 / (count[w] + 1.2 * (0.25 + 0.75 * len(body) / size)) for w in query if count[w])
        if score > 0:
            scored.append((score, thing))
    return [thing for _, thing in sorted(scored, key=lambda s: -s[0])[:limit]]


def option(args, name):
    """Takes `name value` out of args; '' when it isn't there."""
    if name not in args:
        return ""
    at = args.index(name)
    value = args[at + 1] if at + 1 < len(args) else sys.exit(f"{name} needs a value.")
    del args[at : at + 2]
    return " ".join(value.split())


def unwritable(kind, error, trace):
    """Writing in the read-only sandbox ends in a sentence that says what to do, not in a traceback."""
    if isinstance(error, OSError) and error.errno == errno.EROFS:
        print("This works, but not from the sandbox, where nothing can be written. Run the archeon command alone, without cd, echo, loops or other commands in the same line.", file=sys.stderr)
    else:
        sys.__excepthook__(kind, error, trace)


sys.excepthook = unwritable


def needs_session(verb):
    """These tools talk to the desktop over D-Bus, which the read-only sandbox doesn't have."""
    if not (os.environ.get("DBUS_SESSION_BUS_ADDRESS") or os.path.exists(f"/run/user/{os.getuid()}/bus")):
        sys.exit(f"This works, but not from the sandbox. Run `archeon {verb} …` alone, without cd, echo, loops or other commands in the same line.")
