// The line to Pi: the plugin realcgslav.archeon serves a few loopback routes, guarded by a token from a file.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Soup from 'gi://Soup?version=3.0';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import {LOCALES} from './locale/index.js';
import {call, readToken, tools} from './pi.js';

export class Brain {
    // more(): what the desktop adds to each question for events
    constructor(on, more = () => ({})) {
        this._on = on;
        this._more = more;
        this._http = new Soup.Session({timeout: 45});
        this._stop = new Gio.Cancellable();
        this._after = null;
        this._timer = 0;
        this._wait = 0;
        this.online = false;
        this._poll();
    }

    _call(path, body) {
        return call(this._http, path, body, this._stop);
    }

    say(what) {
        return this._call('say', what);
    }

    answer(request, allow, more = {}) {
        return this._call('answer', {request, allow, ...more});
    }

    connectors() {
        return this._call('connectors');
    }

    // Whether Pi has a model at all; unknown counts as yes, so that nobody is told a wrong thing
    async thinks() {
        try {
            return (await this._call('models')).models?.length !== 0;
        } catch {
            return true;
        }
    }

    fresh() {
        return this._call('fresh', {});
    }

    stop() {
        return this._call('stop', {});
    }

    // A long wait for events: one open connection instead of asking every moment.
    async _poll() {
        let ms = 30;
        try {
            const r = await this._call(`events?${Object.entries({after: this._after ?? '', ...this._more()}).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`);
            this.online = true;
            this._wait = 0;
            this._after = r.next;
            for (const e of r.events) {
                try {
                    this._on(e);
                } catch (x) {
                    logError(x, 'archeon');
                }
            }
        } catch {
            if (this._stop.is_cancelled())
                return;
            this.online = false;
            // where Pi isn't there at all he asks less and less often
            this._wait = Math.min(30, (this._wait || 3) * 1.5);
            ms = this._wait * 1000;
        }
        if (this._stop.is_cancelled())
            return;
        this._again(ms);
    }

    _again(ms) {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timer = 0;
            this._poll();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Pi is being started: look for it often again
    hurry() {
        this._wait = 0;
        if (this._timer)
            this._again(1500);
    }

    destroy() {
        this._stop.cancel();
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._http.abort();
    }
}

// Hearing and watching: small programs next to the shell. They end together with Archeon.

export const VOICE = GLib.build_filenamev([GLib.get_user_data_dir(), 'archeon', 'voice']);

// Runs a program and hands on its output line by line; `end` after the last one
class Lines {
    constructor(argv, on, end) {
        this._stop = new Gio.Cancellable();
        this._p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const out = new Gio.DataInputStream({base_stream: this._p.get_stdout_pipe(), close_base_stream: true});
        const next = () => out.read_line_async(GLib.PRIORITY_DEFAULT, this._stop, (s, r) => {
            let line = null;
            try {
                [line] = s.read_line_finish_utf8(r);
            } catch {
                if (this._stop.is_cancelled())
                    return;
            }
            if (line === null) {
                end?.();
                return;
            }
            try {
                on(line);
            } catch (e) {
                logError(e, 'archeon');
            }
            if (!this._stop.is_cancelled())
                next();
        });
        next();
    }

    // closed input tells the program: end of the recording
    finish() {
        try {
            this._p.get_stdin_pipe().close(null);
        } catch {}
    }

    kill() {
        this._stop.cancel();
        this._p.send_signal(15);
    }
}

const at = f => `${VOICE}/${f}`, there = f => GLib.file_test(at(f), GLib.FileTest.EXISTS);
export const canHear = () => there('hear') && there('models/languages');
// The languages whose models are here, one per line, the main one first
const heard = () => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(at('models/languages'))[1]).split('\n').map(l => l.trim().split(/\s+/)[0]).filter(Boolean);
    } catch {
        return [];
    }
};

// on: level(0..1), text(words), fail(reason)
export class Ear {
    constructor(lang, on) {
        let done = false;
        const end = (k, v) => {
            if (!done) {
                done = true;
                on[k](v);
            }
        };
        this._l = new Lines([at('hear'), at('models'), heard().includes(lang) ? lang : 'auto'], line => {
            const v = line.slice(2);
            if (line[0] === 'L')
                on.level(+v || 0);
            else
                end(line[0] === 'T' ? 'text' : 'fail', v);
        }, () => end('fail', 'model'));
    }

    finish() {
        this._l.finish();
    }

    cancel() {
        this._l.kill();
    }
}

export class Watch {
    constructor(sources, on) {
        this._l = new Lines([tools(), 'watch', ...sources], line => {
            let e = null;
            try {
                e = JSON.parse(line);
            } catch {}
            if (e?.kind)
                on(e);
        });
    }

    destroy() {
        this._l.kill();
    }
}

const STATE = GLib.build_filenamev([GLib.get_user_state_dir(), 'archeon']);
const readText = f => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([STATE, f]))[1]);
    } catch {
        return '';
    }
};
const writeText = (f, t) => {
    GLib.mkdir_with_parents(STATE, 0o700);
    GLib.file_set_contents(GLib.build_filenamev([STATE, f]), t);
};
export const lastSeen = () => +readText('seen') || 0;
// Whether anybody ever talked to him: his plugin keeps the conversation there
export const talked = () => GLib.file_test(GLib.build_filenamev([STATE, 'talks.json']), GLib.FileTest.EXISTS);
// Every two minutes, so the shell doesn't wait for the disk
export const markSeen = () => {
    GLib.mkdir_with_parents(STATE, 0o700);
    Gio.File.new_for_path(GLib.build_filenamev([STATE, 'seen'])).replace_contents_bytes_async(new GLib.Bytes(new TextEncoder().encode(String(Date.now()))), null, false, Gio.FileCreateFlags.NONE, null, (f, r) => {
        try {
            f.replace_contents_finish(r);
        } catch (e) {
            console.log(`archeon: ${e.message}`);
        }
    });
};

// The list from tools/remind. The clock counts real time, so what was missed while the computer slept rings right away.
export class Reminders {
    constructor(ring) {
        this._ring = ring;
        this._id = 0;
        this._rung = new Set();
        GLib.mkdir_with_parents(STATE, 0o700);
        this._m = Gio.File.new_for_path(STATE).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._m.connect('changed', (_m, file, other) => {
            if ([file, other].some(f => f?.get_basename() === 'reminders.json')) {
                this._list = null;
                this._plan();
            }
        });
        this._plan();
    }

    // Read once, and again only when the file changes: the clock below looks at them three times a minute
    _items() {
        return this._list ??= this._read();
    }

    _read() {
        try {
            const l = JSON.parse(readText('reminders.json') || '[]');
            return Array.isArray(l) ? l.filter(i => i && typeof i.id === 'string' && Number.isFinite(i.at)) : [];
        } catch {
            return [];
        }
    }

    _plan() {
        if (this._id)
            GLib.source_remove(this._id);
        this._id = 0;
        const now = Date.now(), wait = this._items().filter(i => !this._rung.has(i.id));
        const due = wait.filter(i => i.at * 1000 <= now + 300);
        for (const i of due) {
            this._rung.add(i.id);
            this._ring(i);
        }
        const next = Math.min(...wait.filter(i => !due.includes(i)).map(i => i.at * 1000));
        if (!Number.isFinite(next))
            return;
        this._id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(100, Math.min(20_000, next - now)), () => {
            this._id = 0;
            this._plan();
            return GLib.SOURCE_REMOVE;
        });
    }

    // later: again in this many minutes; without it a repeated one moves to its next time and a plain one is gone
    settle(item, later = 0) {
        this._rung.delete(item.id);
        const l = this._items().filter(i => i.id !== item.id);
        if (item.every) {
            const d = new Date(item.at * 1000);
            do
                d.setDate(d.getDate() + (item.every === 'week' ? 7 : 1));
            while (d.getTime() <= Date.now() || item.every === 'weekday' && [0, 6].includes(d.getDay()));
            l.push({...item, at: Math.round(d.getTime() / 1000)});
        }
        if (later)
            l.push({id: item.every ? GLib.uuid_string_random().slice(0, 4) : item.id, text: item.text, at: Math.round(Date.now() / 1000) + later * 60});
        this._list = l;
        writeText('reminders.json', JSON.stringify(l));
        this._plan();
    }

    destroy() {
        this._m.cancel();
        if (this._id)
            GLib.source_remove(this._id);
        this._id = 0;
    }
}

// Whether music plays: players say that something is on (MPRIS), voice/rhythm listens to the speakers and gives the beats.
// An unknown page in a browser counts only once a steady rhythm is heard in it: a film is not music.
const MP = 'org.mpris.MediaPlayer2';
const PLAYERS = /\.(spotify|rhythmbox|amberol|lollypop|elisa|strawberry|clementine|mpd|cider|tidal|deezer|youtube_?music|ytmdesktop|gapless|decibels|audacious|quodlibet|music)/i;
const SITES = /music\.youtube|open\.spotify|soundcloud|bandcamp|tidal\.com|deezer|flowmusic\.app|suno\.|udio\.|mixcloud/i;
export class Tunes {
    constructor(want, on, beat) {
        this._want = want;
        this._on = on;
        this._beat = beat;
        this._was = false;
        this._sure = false;
        this._trust = 0;
        this._t = 0;
        this._stop = new Gio.Cancellable();
        const bus = this._bus = Gio.DBus.session, F = Gio.DBusSignalFlags;
        this._ids = [
            bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged', null, MP, F.MATCH_ARG0_NAMESPACE, () => this._soon()),
            bus.signal_subscribe(null, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', '/org/mpris/MediaPlayer2', `${MP}.Player`, F.NONE, () => this._soon()),
        ];
        this._soon();
    }

    look() {
        this._soon();
    }

    // One of his own sounds went to the speakers. The rhythm looks nine seconds back, so for that long its beats say nothing
    // new: he neither starts nor stops dancing, and goes on by the beat he has.
    mine() {
        this._own = GLib.get_monotonic_time();
    }

    _soon() {
        if (this._t)
            return;
        this._t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
            this._t = 0;
            this._look().catch(() => {});
            return GLib.SOURCE_REMOVE;
        });
    }

    _call(dest, path, iface, method, args) {
        return new Promise((ok, bad) => this._bus.call(dest, path, iface, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 1500, this._stop, (b, r) => {
            try {
                ok(b.call_finish(r).recursiveUnpack());
            } catch (e) {
                bad(e);
            }
        }));
    }

    async _look() {
        const [names] = await this._call('org.freedesktop.DBus', '/', 'org.freedesktop.DBus', 'ListNames', null);
        let plays = false, sure = false;
        for (const n of names.filter(x => x.startsWith(`${MP}.`))) {
            try {
                const [p] = await this._call(n, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'GetAll', new GLib.Variant('(s)', [`${MP}.Player`]));
                const m = p.Metadata ?? {};
                // a film in a browser is not music, unless it is a music site or a track with an album
                if (p.PlaybackStatus !== 'Playing')
                    continue;
                plays = true;
                if ((PLAYERS.test(n) || SITES.test(m['xesam:url'] ?? '') || m['xesam:album'] && m['xesam:artist']?.length))
                    sure = true;
            } catch {}
        }
        if (this._stop.is_cancelled())
            return;
        // anything at all, films too
        this.playing = plays;
        plays &&= this._want();
        this._sure = sure && plays;
        if (plays && !this._ear)
            this._listen();
        else if (!plays)
            this._deaf();
        if (!plays || this._sure)
            this._set(plays);
    }

    _set(on) {
        if (on === this._was)
            return;
        this._was = on;
        this._on(on);
    }

    _listen() {
        this._trust = 0;
        this._quiet = 0;
        if (!GLib.file_test(`${VOICE}/rhythm`, GLib.FileTest.IS_EXECUTABLE))
            return;
        const ear = this._ear = new Lines([`${VOICE}/rhythm`], line => {
            const [k, ...v] = line.split(' '), [bpm, conf, at, loud] = v.map(Number);
            if (k === 'B') {
                this._quiet = 0;
                if (GLib.get_monotonic_time() - (this._own ?? -1e9) < 9.5e6)
                    return;
                this._trust += (conf - this._trust) * (conf > this._trust ? .4 : .12);
                this._beat({bpm, conf, at, loud});
                if (this._sure || this._trust > .45)
                    this._set(true);
                else if (this._trust < .22)
                    this._set(false);
            } else if (k === 'S' && ++this._quiet > 3) {
                this._trust = 0;
                this._set(false);
            }
        }, () => {
            if (this._ear === ear)
                this._ear = null;
        });
    }

    _deaf() {
        this._ear?.kill();
        this._ear = null;
        this._beat(null);
    }

    destroy() {
        this._stop.cancel();
        this._ear?.kill();
        for (const id of this._ids)
            this._bus.signal_unsubscribe(id);
        if (this._t)
            GLib.source_remove(this._t);
    }
}

// ---- hands: windows and system switches. Called by tools/desk (over D-Bus, with the token from the file) and by quick commands from the bubble.
const flat = t => (t ?? '').toLowerCase().replaceAll('ł', 'l').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\d.@+-]+/gu, ' ').trim();
export const TERMINAL = /kgx|console|konsole|term|ptyxis|ghostty|kitty|alacritty|foot|tilix/i;
const KINDS = {terminal: TERMINAL, browser: /\bzen\b|firefox|librewolf|waterfox|floorp|chrom|brave|epiphany|vivaldi|edge|opera/i, files: /nautilus|dolphin|nemo|thunar|pcmanfm/i, calendar: /calendar/i, settings: /settings/i, editor: /text ?edit|gedit|\bcode\b|codium|zed|builder|sublime|jetbrains|emacs|gvim|kate|cursor/i};
const BUS = 'io.github.realcgslav.Archeon';
const IFACE = `<node><interface name="${BUS}"><method name="Do"><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="s" direction="out"/></method></interface></node>`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const SETS = 'org.gnome.desktop.interface';

// Something he can't do; `tell` puts it into words of a language
class Fail extends Error {
    constructor(tell) {
        super();
        this.tell = tell;
    }
}

export class Desk {
    constructor(settings) {
        this._s = settings;
        this._past = [];
        this._t = new Set();
        this._o = Gio.DBusExportedObject.wrapJSObject(IFACE, {DoAsync: ([token, args], inv) => {
            const mine = readToken();
            if (!mine || token !== mine) {
                inv.return_dbus_error(`${BUS}.No`, 'wrong token');
                return;
            }
            this.run(args).catch(e => `Failed: ${e.message}`).then(t => inv.return_value(new GLib.Variant('(s)', [t])));
        }});
        this._o.export(Gio.DBus.session, '/io/github/realcgslav/Archeon');
        this._name = Gio.bus_own_name_on_connection(Gio.DBus.session, BUS, Gio.BusNameOwnerFlags.REPLACE | Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT, null, null);
    }

    destroy() {
        this._t.forEach(t => GLib.source_remove(t));
        Gio.bus_unown_name(this._name);
        this._o.unexport();
    }

    _wait(ms) {
        return new Promise(ok => {
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this._t.delete(id);
                ok();
                return GLib.SOURCE_REMOVE;
            });
            this._t.add(id);
        });
    }

    // Windows, the last used first
    _all() {
        return global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null).filter(w => !w.skip_taskbar);
    }

    _app(w) {
        return Shell.WindowTracker.get_default().get_window_app(w)?.get_name() ?? w.get_wm_class() ?? '?';
    }

    // Titles of windows he must not look at are not passed on
    _title(w, L) {
        const c = (w.get_wm_class() ?? '').toLowerCase();
        return !this._s.get_boolean('see-windows') || this._s.get_strv('blind-apps').some(x => x.toLowerCase() === c) ? L.hidden : (w.get_title() ?? '').slice(0, 120);
    }

    // A number from the list, a program's name, a kind ("terminal") or a piece of the title; of several, the last used one
    find(what, strict = false, taken = null) {
        const all = this._all().filter(w => !taken?.has(w)), q = flat(what);
        if (!q)
            return null;
        if (/^\d+$/.test(q))
            return all.find(w => String(w.get_id()) === q) ?? null;
        const name = w => flat(this._app(w)), kind = KINDS[q];
        return all.find(w => name(w) === q) ?? (kind && all.find(w => kind.test(`${w.get_wm_class()} ${this._app(w)}`))) ??
            all.find(w => ` ${name(w)} `.includes(` ${q} `)) ?? (strict ? null : all.find(w => name(w).includes(q) || flat(w.get_wm_class()).includes(q) || flat(w.get_title()).includes(q))) ?? null;
    }

    _need(what, taken = null) {
        const w = this.find(what, false, taken);
        if (!w)
            throw new Fail(L => L.noWindow(what ?? '', [...new Set(this._all().map(q => this._app(q)))].join(', ')));
        return w;
    }

    // Remembers the layout for "back" to undo
    _keep() {
        // several commands in a row are one change, so one "back" undoes all of it
        const now = GLib.get_monotonic_time(), same = now - (this._keptAt ?? -1e9) < 3e6;
        this._keptAt = now;
        if (same && this._past.length)
            return;
        const t = global.display.focus_window;
        this._past.push({ws: global.workspace_manager.get_active_workspace_index(), top: t, all: this._all().map(w => ({w, r: w.get_frame_rect(), max: w.is_maximized(), min: w.minimized, at: w.on_all_workspaces ? -1 : w.get_workspace()?.index() ?? -1}))});
        this._past.splice(0, this._past.length - 8);
    }

    _show(w) {
        if (Main.overview.visible)
            Main.overview.hide();
        if (w.minimized)
            w.unminimize();
        Main.activateWindow(w);
    }

    async _put(w, side, part = 50) {
        const a = w.get_work_area_current_monitor(), k = clamp(part, 20, 80) / 100, W = Math.round(a.width * k), H = Math.round(a.height * k);
        this._show(w);
        if (side === 'full') {
            w.maximize();
            return;
        }
        if (w.is_fullscreen())
            w.unmake_fullscreen();
        if (w.is_maximized()) {
            w.unmaximize();
            await this._wait(120);
        }
        const r = {left: [0, 0, W, a.height], right: [a.width - W, 0, W, a.height], top: [0, 0, a.width, H], bottom: [0, a.height - H, a.width, H]}[side] ?? (() => {
            const w2 = Math.round(a.width * .62), h2 = Math.round(a.height * .8);
            return [(a.width - w2) >> 1, (a.height - h2) >> 1, w2, h2];
        })();
        w.move_resize_frame(true, a.x + r[0], a.y + r[1], r[2], r[3]);
        await this._wait(260);
        // a program with a larger minimum width sticks out of the screen, so it is pushed to the edge
        const f = w.get_frame_rect();
        if (f.x + f.width > a.x + a.width + 2 || f.y + f.height > a.y + a.height + 2)
            w.move_frame(true, Math.max(a.x, a.x + a.width - f.width), Math.max(a.y, a.y + a.height - f.height));
    }

    // Lays out many windows at once: cells are [{w, x, y, W, H}] in fractions of the workspace. Returns what came out differently
    async _lay(cells, L) {
        const ws = global.workspace_manager.get_active_workspace(), mon = cells[0].w.get_monitor();
        for (const {w} of [...cells].reverse()) {
            if (w.get_workspace() !== ws && !w.on_all_workspaces)
                w.change_workspace(ws);
            if (w.get_monitor() !== mon)
                w.move_to_monitor(mon);
            if (w.is_fullscreen())
                w.unmake_fullscreen();
            this._show(w);
            if (w.is_maximized())
                w.unmaximize();
        }
        await this._wait(160);
        const a = ws.get_work_area_for_monitor(mon), px = c => {
            const x = Math.round(a.x + c.x * a.width), y = Math.round(a.y + c.y * a.height);
            return [x, y, Math.round(a.x + (c.x + c.W) * a.width) - x, Math.round(a.y + (c.y + c.H) * a.height) - y];
        };
        const put = async () => {
            cells.forEach(c => c.w.move_resize_frame(true, ...px(c)));
            await this._wait(320);
        };
        await put();
        // A program that won't be that small gets more room at the neighbours' cost, so that nothing overlaps
        for (const [p, s, len] of [['x', 'W', a.width], ['y', 'H', a.height]]) {
            const cut = [...new Set(cells.flatMap(c => [c[p], c[p] + c[s]]).map(v => +v.toFixed(4)))].sort((m, n) => m - n), need = c => (p === 'x' ? c.w.get_frame_rect().width : c.w.get_frame_rect().height) / len;
            if (!cells.some(c => need(c) > c[s] + .004) || cut.length < 3)
                continue;
            const i = v => cut.indexOf(+v.toFixed(4)), track = cut.slice(1).map((v, n) => v - cut[n]), fixed = new Map();
            // first windows of a single field, then those that take several
            for (const c of [...cells].sort((m, n) => m[s] - n[s])) {
                const f = i(c[p]), t = i(c[p] + c[s]), now = track.slice(f, t).map((v, n) => fixed.get(f + n) ?? v), sum = now.reduce((m, n) => m + n, 0);
                if (need(c) > c[s] + .004 && need(c) > sum)
                    now.forEach((v, n) => fixed.set(f + n, v * need(c) / sum));
            }
            const taken = [...fixed.values()].reduce((m, n) => m + n, 0), loose = track.reduce((m, v, n) => m + (fixed.has(n) ? 0 : v), 0), room = cut.at(-1) - cut[0] - taken;
            const size = track.map((v, n) => fixed.get(n) ?? v * room / loose);
            // a neighbour squeezed below 12% would be useless: better let the windows overlap a little then
            if (room < -.001 || size.some(v => v < .12))
                continue;
            const pos = size.reduce((m, v) => [...m, m.at(-1) + v], [cut[0]]);
            cells.forEach(c => ([c[p], c[s]] = [pos[i(c[p])], pos[i(c[p] + c[s])] - pos[i(c[p])]]));
        }
        await put();
        for (const c of cells) {
            const f = c.w.get_frame_rect();
            if (f.x + f.width > a.x + a.width + 2 || f.y + f.height > a.y + a.height + 2)
                c.w.move_frame(true, Math.max(a.x, Math.min(f.x, a.x + a.width - f.width)), Math.max(a.y, Math.min(f.y, a.y + a.height - f.height)));
        }
        const big = cells.filter(c => {
            const f = c.w.get_frame_rect(), [, , W, H] = px(c);
            return f.width > W + 4 || f.height > H + 4;
        });
        return big.length ? L.tight(big.map(c => this._app(c.w)).join(', ')) : '';
    }

    _prop(bus, name, path, iface, prop, value) {
        return new Promise((ok, bad) => bus.call(name, path, 'org.freedesktop.DBus.Properties', value ? 'Set' : 'Get', new GLib.Variant(value ? '(ssv)' : '(ss)', value ? [iface, prop, value] : [iface, prop]), null, 0, 4000, null, (b, r) => {
            try {
                ok(b.call_finish(r).recursiveUnpack()[0]);
            } catch (e) {
                bad(e);
            }
        }));
    }

    _onoff(v) {
        if (/^(on|yes)$/.test(v))
            return true;
        if (/^(off|no)$/.test(v))
            return false;
        throw new Fail(L => L.onoff);
    }

    // "30" sets, "+10" and "-10" change
    _level(v, now) {
        const m = /^([+-]?)(\d{1,3})%?$/.exec(v ?? '');
        if (!m)
            throw new Fail(L => L.level);
        return clamp(m[1] ? now + (m[1] === '+' ? 1 : -1) * m[2] : +m[2], 0, 100);
    }

    // A switch this computer may not have: no Wi-Fi card, no power modes, another desktop's service
    async _switch(what, ...at) {
        try {
            return await this._prop(...at);
        } catch (e) {
            console.log(`archeon: ${e.message}`);
            throw new Fail(L => L.missing(L.things[what]));
        }
    }

    // The tools and the agent are answered in English, a quick command in his language
    async run(args, L = LOCALES.en.desk) {
        try {
            return await this._run(args, L);
        } catch (e) {
            throw e instanceof Fail ? new Error(e.tell(L)) : e;
        }
    }

    async _run(args, L) {
        const [verb = '', ...r] = args, ws = global.workspace_manager, set = id => new Gio.Settings({schema_id: id});
        const part = r.length > 1 && /^\d\d$/.test(r.at(-1)) && !['move', 'workspace', 'monitor', 'place', 'grid'].includes(verb) ? +r.pop() : 50;
        const what = r.join(' '), say = w => this._app(w), v = flat(r[0]);
        switch (verb) {
        case 'windows': {
            const top = global.display.focus_window;
            return this._all().map(w => L.row(w.get_id(), this._app(w), this._title(w, L), (w.get_workspace()?.index() ?? 0) + 1, w === top, w.minimized)).join('\n') || L.empty;
        }
        case 'show': {
            const w = this._need(what);
            this._keep();
            this._show(w);
            return L.top(say(w));
        }
        case 'left': case 'right': case 'top': case 'bottom': case 'center': case 'full': {
            const w = what ? this._need(what) : global.display.focus_window ?? this._need('');
            this._keep();
            await this._put(w, verb, part);
            return `${say(w)}: ${L.put[verb]}`;
        }
        case 'beside': {
            if (r.length !== 2)
                throw new Error(L.two);
            const a = this._need(r[0]), b = [this.find(r[1]), ...this._all().filter(w => this._app(w) === this._app(this.find(r[1]) ?? a))].find(w => w && w !== a);
            if (!b)
                throw new Error(L.noSecond(r[1]));
            this._keep();
            await this._put(b, 'right', 100 - part);
            await this._put(a, 'left', part);
            return L.beside(say(a), say(b));
        }
        case 'place': {
            const taken = new Set(), cells = r.map(q => {
                const m = /^(.+)=\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)\s*$/.exec(q);
                if (!m)
                    throw new Error(L.placeHow);
                const w = this._need(m[1], taken), [x, y, W, H] = m.slice(2).map(n => n / 100);
                if (x + W > 1.005 || y + H > 1.005 || W < .1 || H < .1)
                    throw new Error(L.placeOut(m[1]));
                taken.add(w);
                return {w, x, y, W, H};
            });
            if (!cells.length)
                throw new Error(L.placeNone);
            this._keep();
            return L.placed(cells.map(c => say(c.w)).join(', ')) + await this._lay(cells, L);
        }
        case 'grid': {
            const size = /^(\d)x(\d)$/i.exec(r[0] ?? ''), taken = new Set();
            if (size)
                r.shift();
            let list = r.map(q => {
                const w = this._need(q, taken);
                taken.add(w);
                return w;
            });
            if (!list.length)
                list = this._all().filter(w => w.get_workspace() === ws.get_active_workspace() && !w.minimized).slice(0, size ? size[1] * size[2] : 9);
            const n = list.length, cols = size ? +size[1] : Math.ceil(Math.sqrt(n)), rows = size ? +size[2] : Math.ceil(n / cols);
            if (!n)
                throw new Error(L.gridNone);
            if (n > cols * rows || !cols || !rows)
                throw new Error(L.gridFull(cols, rows, n));
            this._keep();
            // an incomplete last row stretches to the full width, unless the grid was given outright
            const cells = list.map((w, i) => {
                const row = i / cols | 0, here = size ? cols : Math.min(cols, n - row * cols);
                return {w, x: (i % cols) / here, y: row / rows, W: 1 / here, H: 1 / rows};
            });
            return L.grid(cols, rows, list.map(say).join(', ')) + await this._lay(cells, L);
        }
        case 'monitor': {
            const n = +r.pop() - 1, w = r.length ? this._need(r.join(' ')) : global.display.focus_window ?? this._need(''), all = Main.layoutManager.monitors.length;
            if (!(n >= 0 && n < all))
                throw new Error(L.monitors(all));
            this._keep();
            w.move_to_monitor(n);
            return L.onMonitor(say(w), n + 1);
        }
        case 'solo': {
            const w = what ? this._need(what) : global.display.focus_window ?? this._need('');
            this._keep();
            const here = w.get_workspace();
            this._show(w);
            this._all().filter(q => q !== w && q.get_workspace() === here && q.can_minimize()).forEach(q => q.minimize());
            return L.solo(say(w));
        }
        case 'hide': {
            this._keep();
            if (v === 'all') {
                this._all().filter(q => q.get_workspace() === ws.get_active_workspace() && q.can_minimize()).forEach(q => q.minimize());
                return L.allHidden;
            }
            const w = what ? this._need(what) : global.display.focus_window ?? this._need('');
            w.minimize();
            return L.hid(say(w));
        }
        case 'previous': {
            const w = this._all().filter(q => q !== global.display.focus_window)[0];
            if (!w)
                throw new Error(L.noOther);
            this._show(w);
            return L.top(say(w));
        }
        case 'back': {
            const p = this._past.pop();
            this._keptAt = -1e9;
            if (!p)
                throw new Error(L.noBack);
            const live = new Set(this._all());
            for (const q of p.all.filter(x => live.has(x.w))) {
                if (q.at >= 0 && q.w.get_workspace()?.index() !== q.at && q.at < ws.n_workspaces)
                    q.w.change_workspace_by_index(q.at, false);
                if (q.min !== q.w.minimized)
                    q.min ? q.w.minimize() : q.w.unminimize();
                if (q.max) {
                    q.w.maximize();
                } else {
                    if (q.w.is_maximized())
                        q.w.unmaximize();
                    q.w.move_resize_frame(true, q.r.x, q.r.y, q.r.width, q.r.height);
                }
            }
            if (p.ws < ws.n_workspaces)
                ws.get_workspace_by_index(p.ws).activate(global.get_current_time());
            if (p.top && live.has(p.top))
                this._show(p.top);
            return L.back;
        }
        case 'workspace': {
            const now = ws.get_active_workspace_index(), to = v === 'next' ? now + 1 : v === 'previous' ? now - 1 : v === 'new' ? ws.n_workspaces - 1 : +v - 1;
            if (!Number.isInteger(to) || to < 0 || to >= ws.n_workspaces)
                throw new Error(L.workspaces(ws.n_workspaces));
            ws.get_workspace_by_index(to).activate(global.get_current_time());
            return L.workspace(to + 1);
        }
        case 'move': {
            const n = r.pop(), w = this._need(r.join(' ')), to = flat(n) === 'new' ? ws.n_workspaces - 1 : +n - 1;
            if (!Number.isInteger(to) || to < 0 || to >= ws.n_workspaces)
                throw new Error(L.workspaces(ws.n_workspaces));
            this._keep();
            w.change_workspace_by_index(to, false);
            return L.onWorkspace(say(w), to + 1);
        }
        case 'close': {
            const w = this._need(what), name = say(w);
            w.delete(global.get_current_time());
            await this._wait(700);
            return this._all().includes(w) ? L.asks(name) : L.closed(name);
        }
        case 'volume': {
            const mix = Volume.getMixerControl(), out = mix.get_default_sink(), max = mix.get_vol_max_norm();
            if (!out)
                throw new Error(L.noSound);
            if (v === 'mute' || v === 'unmute') {
                out.change_is_muted(v === 'mute');
                return v === 'mute' ? L.muted : L.unmuted;
            }
            if (r.length) {
                const n = this._level(r[0], Math.round(out.volume / max * 100));
                out.volume = max * n / 100;
                out.push_volume();
                if (out.is_muted && n > 0)
                    out.change_is_muted(false);
                return L.volume(n, false);
            }
            return L.volume(Math.round(out.volume / max * 100), out.is_muted);
        }
        case 'mic': {
            const m = Volume.getMixerControl().get_default_source();
            if (!m)
                throw new Error(L.noMic);
            const mute = !v ? m.is_muted : v === 'mute' || v !== 'unmute' && !this._onoff(v);
            if (v)
                m.change_is_muted(mute);
            return L.mic(mute);
        }
        case 'brightness': {
            const b = Main.brightnessManager?.globalScale;
            if (!b)
                throw new Error(L.noBright);
            if (r.length)
                b.value = Math.max(.02, this._level(r[0], Math.round(b.value * 100)) / 100);
            return L.bright(Math.round(b.value * 100));
        }
        case 'dark': case 'light':
            set(SETS).set_string('color-scheme', verb === 'dark' ? 'prefer-dark' : 'default');
            return L.mode(verb === 'dark');
        case 'dnd': {
            const on = this._onoff(v);
            set('org.gnome.desktop.notifications').set_boolean('show-banners', !on);
            return L.dnd(on);
        }
        case 'nightlight': {
            const on = this._onoff(v);
            try {
                set('org.gnome.settings-daemon.plugins.color').set_boolean('night-light-enabled', on);
            } catch {
                throw new Error(L.missing(L.things.warm));
            }
            return L.warm(on);
        }
        case 'bluetooth': {
            const on = this._onoff(v), at = ['org.gnome.SettingsDaemon.Rfkill', '/org/gnome/SettingsDaemon/Rfkill', 'org.gnome.SettingsDaemon.Rfkill', 'BluetoothAirplaneMode'];
            await this._switch('blue', Gio.DBus.session, ...at, new GLib.Variant('b', !on));
            return L.blue(on);
        }
        case 'wifi': {
            const on = this._onoff(v);
            await this._switch('wifi', Gio.DBus.system, 'org.freedesktop.NetworkManager', '/org/freedesktop/NetworkManager', 'org.freedesktop.NetworkManager', 'WirelessEnabled', new GLib.Variant('b', on));
            return L.wifi(on);
        }
        case 'power': {
            const m = {saver: 'power-saver', balanced: 'balanced', performance: 'performance'}[v];
            if (!m)
                throw new Error(L.powerHow);
            await this._switch('power', Gio.DBus.system, 'org.freedesktop.UPower.PowerProfiles', '/org/freedesktop/UPower/PowerProfiles', 'org.freedesktop.UPower.PowerProfiles', 'ActiveProfile', new GLib.Variant('s', m));
            return L.power[v];
        }
        case 'screenshot':
            this._wait(400).then(() => Main.screenshotUI.open().catch(e => logError(e, 'archeon')));
            return L.shot;
        case 'lock':
            this._wait(900).then(() => Main.screenShield?.lock(true));
            return L.lock;
        case 'sleep':
            this._wait(1200).then(() => Gio.DBus.system.call('org.freedesktop.login1', '/org/freedesktop/login1', 'org.freedesktop.login1.Manager', 'Suspend', new GLib.Variant('(b)', [false]), null, 0, -1, null, null));
            return L.sleep;
        case 'status': {
            const out = [];
            for (const q of ['volume', 'brightness', 'mic'])
                out.push(await this._run([q], L).catch(() => ''));
            out.push(L.mode(set(SETS).get_string('color-scheme') === 'prefer-dark'), L.banners(set('org.gnome.desktop.notifications').get_boolean('show-banners')));
            const p = await this._prop(Gio.DBus.system, 'org.freedesktop.UPower.PowerProfiles', '/org/freedesktop/UPower/PowerProfiles', 'org.freedesktop.UPower.PowerProfiles', 'ActiveProfile').catch(() => '');
            const bt = await this._prop(Gio.DBus.session, 'org.gnome.SettingsDaemon.Rfkill', '/org/gnome/SettingsDaemon/Rfkill', 'org.gnome.SettingsDaemon.Rfkill', 'BluetoothAirplaneMode').catch(() => null);
            const wi = await this._prop(Gio.DBus.system, 'org.freedesktop.NetworkManager', '/org/freedesktop/NetworkManager', 'org.freedesktop.NetworkManager', 'WirelessEnabled').catch(() => null);
            out.push(p && L.powerNow(p), bt !== null && L.blue(!bt), wi !== null && L.wifi(wi));
            return out.filter(Boolean).join('\n');
        }
        }
        throw new Error(L.unknown);
    }

    // Short, unambiguous commands work at once, without asking Pi. Everything else goes to him.
    // The commands of every language work, whatever language he speaks himself.
    quick(text) {
        const said = flat(text.replace(/[.,!?…]+/g, ' '));
        for (const {quick: q} of Object.values(LOCALES)) {
            const t = said.replace(q.before, '').replace(q.after, '').replace(/\s*(%|procent|percent)$/, '');
            for (const [re, args] of q.all) {
                // the whole of it, never only a beginning
                if (new RegExp(`^(?:${re.source})$`).test(t))
                    return args;
            }
            const n = q.level.exec(t);
            if (n)
                return [q.levels[n[1]], n[2]];
            // "show terminal": only when the name matches an open window
            const m = q.show.exec(t), w = m && this.find(q.kinds[m[1]] ?? m[1], true);
            if (w)
                return ['show', String(w.get_id())];
        }
        return null;
    }
}
