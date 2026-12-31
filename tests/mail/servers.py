"""Stand-ins for tests of tools/mail: a mail server (IMAP and SMTP with TLS) in threads, and GNOME Online Accounts on a private bus."""
import base64
import re
import socket
import socketserver
import ssl
import subprocess
import threading
import time


def certificate(folder, name="localhost"):
    """A certificate of our own; tests trust it through SSL_CERT_FILE."""
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", f"/CN={name}", "-addext", f"subjectAltName=DNS:{name}", "-keyout", f"{folder}/{name}.key", "-out", f"{folder}/{name}.pem"], check=True, capture_output=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(f"{folder}/{name}.pem", f"{folder}/{name}.key")
    return context


class Box:
    """What the mail server holds and heard."""

    def __init__(self):
        self.folders = {"INBOX": [], "Sent": [], "Drafts": [], "Wysy&AUI-ka": []}
        self.valid, self.next, self.log, self.mails, self.logins = 7, 1, [], [], 0
        self.lock, self.idle, self.password, self.token = threading.Lock(), True, "pass \"wörd\\", "token-1"
        self.smtp_breaks, self.auth = False, "PLAIN LOGIN XOAUTH2"

    def put(self, raw, folder="INBOX", flags=b""):
        with self.lock:
            self.folders[folder].append([self.next, flags, raw.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")])
            self.next += 1
            return self.next - 1


class Line(socketserver.StreamRequestHandler):
    def setup(self):
        if self.server.how == "ssl":
            self.request = self.server.context.wrap_socket(self.request, server_side=True)
        super().setup()

    def handle(self):
        try:
            self.talk()
        except (OSError, ValueError):
            pass

    def say(self, *lines):
        for line in lines:
            self.wfile.write(line if isinstance(line, bytes) else line.encode())
            self.wfile.write(b"\r\n")


class Imap(Line):
    def command(self):
        """A whole command, literals folded in as Python bytes."""
        words, line = [], self.rfile.readline()
        while line:
            line = line.rstrip(b"\r\n")
            found = re.search(rb"\{(\d+)\}$", line)
            words.append(line[: found.start()] if found else line)
            if not found:
                return words
            self.say("+ go")
            words.append(self.rfile.read(int(found[1])))
            line = self.rfile.readline()
        raise ValueError("closed")

    def talk(self):
        box, folder = self.server.box, "INBOX"
        self.say("* OK hi")
        while True:
            words = self.command()
            tag, rest = words[0].split(b" ", 1)
            box.log.append(b"".join(words))
            verb = rest.upper()
            done = b"%s OK done" % tag
            if verb == b"STARTTLS":
                self.say(done)
                self.request = self.server.context.wrap_socket(self.request, server_side=True)
                self.rfile, self.wfile = self.request.makefile("rb"), self.request.makefile("wb", 0)
            elif verb.startswith(b"CAPABILITY"):
                self.say("* CAPABILITY IMAP4rev1 " + ("IDLE" if box.idle else "X"), done)
            elif verb.startswith(b"LOGIN"):
                box.logins += 1
                self.say(done if len(words) > 1 and words[1].decode() == box.password else b"%s NO wrong" % tag)
            elif verb.startswith(b"AUTHENTICATE XOAUTH2"):
                self.say("+ ")
                given = base64.b64decode(self.rfile.readline())
                if given == f"user=ann@gmail.test\1auth=Bearer {box.token}\1\1".encode():
                    self.say(done)
                else:
                    self.say("+ " + base64.b64encode(b'{"status":"400"}').decode())
                    self.rfile.readline()
                    self.say(b"%s NO bad token" % tag)
            elif verb.startswith(b"LIST"):
                self.say('* LIST (\\HasNoChildren) "/" INBOX', '* LIST (\\Sent) "/" "Sent"', '* LIST (\\Drafts) "/" {6}', "Drafts", '* LIST () "/" "Wysy&AUI-ka"', '* LIST (\\Noselect) "/" "[Top]"', done)
            elif verb.startswith(b"EXAMINE"):
                folder = re.search(rb'"(.*)"', rest)[1].decode()
                self.say(f"* {len(box.folders[folder])} EXISTS", f"* OK [UIDVALIDITY {box.valid}] ok", f"* OK [UIDNEXT {box.next}] ok", done)
            elif verb.startswith(b"UID SEARCH"):
                found = re.search(rb"UID (\d+):\*", rest)
                uids = [m[0] for m in box.folders[folder]]
                if found:
                    uids = [u for u in uids if u >= int(found[1])] or uids[-1:]  # as real servers do
                elif quoted := re.search(rb'(?:TEXT|FROM|SUBJECT) "(.*?)"', rest) or (len(words) > 1 and [0, words[1]]):
                    uids = [m[0] for m in box.folders[folder] if quoted[1].lower() in m[2].lower()]
                self.say("* SEARCH " + " ".join(map(str, uids)), done)
            elif verb.startswith(b"UID FETCH"):
                wanted = {int(u) for u in rest.split()[2].split(b",")}
                size = int((re.search(rb"<0\.(\d+)>", rest) or [0, b"100000000"])[1])
                for n, (uid, flags, raw) in enumerate(box.folders[folder], 1):
                    if uid in wanted:
                        body = raw.split(b"\r\n\r\n")[0] + b"\r\n\r\n" if b"HEADER.FIELDS" in rest else raw[:size]
                        name = b"BODY[HEADER.FIELDS (FROM)]" if b"HEADER.FIELDS" in rest else b"BODY[]<0>"
                        self.wfile.write(b"* %d FETCH (UID %d FLAGS (%s) RFC822.SIZE %d %s {%d}\r\n%s)\r\n" % (n, uid, flags, len(raw), name, len(body), body))
                self.say(done)
            elif verb == b"IDLE":
                self.say("+ idling")
                count = len(box.folders[folder])
                self.request.settimeout(0.05)
                line = b""
                while b"DONE" not in line:
                    if len(box.folders[folder]) != count:
                        count = len(box.folders[folder])
                        self.say(f"* {count} EXISTS")
                    try:
                        line += self.request.recv(100)
                    except TimeoutError:
                        pass
                self.request.settimeout(None)
                self.rfile = self.request.makefile("rb")
                self.say(done)
            elif verb.startswith(b"APPEND"):
                box.put(words[1], re.search(rb'"(.*?)"', rest)[1].decode(), re.search(rb"\((.*)\)", rest)[1])
                self.say(done)
            elif verb.startswith(b"NOOP"):
                self.say(done)
            else:
                self.say(b"%s BAD what" % tag)


class Smtp(Line):
    def talk(self):
        box, mail = self.server.box, {"to": []}
        self.say("220 hi")
        while line := self.rfile.readline():
            word = line.strip().split(b" ")[0].upper()
            if word == b"EHLO":
                mail["ehlo"] = line.split()[1].decode()
                self.say("250-hi", "250-STARTTLS", f"250 AUTH {box.auth}")
            elif word == b"STARTTLS":
                self.say("220 go")
                self.request = self.server.context.wrap_socket(self.request, server_side=True)
                self.rfile, self.wfile = self.request.makefile("rb"), self.request.makefile("wb", 0)
            elif word == b"AUTH":
                given = base64.b64decode(line.split()[2]).decode()
                if line.split()[1] == b"LOGIN":
                    self.say("334 UGFzc3dvcmQ6")
                    given = f"\0{given}\0{base64.b64decode(self.rfile.readline()).decode()}"
                ok = given in (f"\0ann\0{box.password}", f"user=ann@gmail.test\1auth=Bearer {box.token}\1\1")
                self.say("235 ok" if ok else "535 no")
            elif word == b"RCPT":
                bad = b"nobody@" in line
                self.say("550 unknown" if bad else "250 ok")
                if not bad:
                    mail["to"].append(re.search(rb"<(.*)>", line)[1].decode())
            elif word == b"DATA":
                self.say("354 go")
                body = b""
                while not body.endswith(b"\r\n.\r\n"):
                    body += self.rfile.readline()
                box.mails.append({**mail, "raw": body[:-3]})
                if box.smtp_breaks:
                    return
                self.say("250 ok")
            elif word == b"QUIT":
                self.say("221 bye")
                return
            else:
                self.say("250 ok")


def server(kind, box, context, how):
    out = type("Server", (socketserver.ThreadingTCPServer,), {"daemon_threads": True, "allow_reuse_address": True, "handle_error": lambda *_: None})(("127.0.0.1", 0), kind)
    out.box, out.context, out.how = box, context, how
    threading.Thread(target=out.serve_forever, daemon=True).start()
    return out.server_address[1]


def online_accounts(found, secrets):
    """Serves org.gnome.OnlineAccounts on this process's session bus. found: {path name: {interface: {property: Variant}}}"""
    from gi.repository import Gio, GLib

    def managed(_bus, _who, _path, _face, _method, _args, call):
        call.return_value(GLib.Variant("(a{oa{sa{sv}}})", ({f"/org/gnome/OnlineAccounts/Accounts/{k}": v for k, v in found.items()},)))

    def token(_bus, _who, path, _face, method, args, call):
        name = path.rsplit("/", 1)[-1]
        if name not in secrets:
            call.return_dbus_error("org.gnome.OnlineAccounts.Error.NotAuthorized", "locked")
        elif method == "GetPassword":
            call.return_value(GLib.Variant("(s)", (secrets[name][args.unpack()[0]],)))
        else:
            call.return_value(GLib.Variant("(si)", (secrets[name], 3000)))

    def run():
        context = GLib.MainContext.new()
        context.push_thread_default()
        bus = Gio.DBusConnection.new_for_address_sync(address(), Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)
        faces = {
            "org.freedesktop.DBus.ObjectManager": "<method name='GetManagedObjects'><arg type='a{oa{sa{sv}}}' direction='out'/></method>",
            "org.gnome.OnlineAccounts.OAuth2Based": "<method name='GetAccessToken'><arg type='s' direction='out'/><arg type='i' direction='out'/></method>",
            "org.gnome.OnlineAccounts.PasswordBased": "<method name='GetPassword'><arg type='s' direction='in'/><arg type='s' direction='out'/></method>",
        }
        info = {k: Gio.DBusNodeInfo.new_for_xml(f"<node><interface name='{k}'>{v}</interface></node>").interfaces[0] for k, v in faces.items()}
        bus.register_object("/org/gnome/OnlineAccounts", info["org.freedesktop.DBus.ObjectManager"], managed, None, None)
        for name, has in found.items():
            for face in has:
                if face in info:
                    bus.register_object(f"/org/gnome/OnlineAccounts/Accounts/{name}", info[face], token, None, None)
        Gio.bus_own_name_on_connection(bus, "org.gnome.OnlineAccounts", Gio.BusNameOwnerFlags.NONE, lambda *_: ready.set(), None)
        GLib.MainLoop.new(context, False).run()

    ready = threading.Event()
    threading.Thread(target=run, daemon=True).start()
    if not ready.wait(10):
        raise RuntimeError("the pretend GNOME Online Accounts didn't start")


def address():
    import os

    return os.environ["DBUS_SESSION_BUS_ADDRESS"]


def until(test, seconds=5):
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return True
        time.sleep(0.02)
    return False


__all__ = ["Box", "Imap", "Smtp", "certificate", "online_accounts", "server", "until", "socket"]
