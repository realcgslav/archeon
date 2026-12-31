"""How the tools reach the plugin in Pi: its address and the token of this user."""
import json
import sys
import urllib.error
import urllib.request

from common import CONFIG


def ask(route, body=None, fail=True):
    """The route's answer; with fail, its error ends the tool."""
    try:
        token = (CONFIG / "token").read_text().strip()
    except OSError:
        sys.exit("I can't reach Pi from here. Run this command alone, without cd, echo, loops or other commands in the same line. If it was alone, archeon doctor says what is missing.")
    try:
        url = json.loads((CONFIG / "config.json").read_text()).get("url") or ""
    except (OSError, ValueError, AttributeError):
        url = ""
    request = urllib.request.Request(
        f"{url.rstrip('/') or 'http://127.0.0.1:8799'}/x/realcgslav.archeon/{route}",
        data=None if body is None else json.dumps(body).encode(),
        headers={"authorization": f"Bearer {token}", "content-type": "application/json"},
    )
    try:
        # Straight to this machine, whatever proxy the environment names.
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=90) as answer:
            found = json.load(answer)
    except urllib.error.HTTPError as error:
        # A refusal says why in JSON; anything else is Pi's own.
        try:
            found = json.load(error)
        except ValueError:
            found = {}
        if not isinstance(found, dict) or "error" not in found:
            sys.exit(f"Pi refused: {error}")
    except (OSError, ValueError) as error:
        sys.exit(f"Pi doesn't answer: {error}")
    if fail and isinstance(found, dict) and found.get("error"):
        sys.exit(f"Failed: {found['error']}")
    return found
