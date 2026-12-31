// His hands inside apps, the desktop's half: which windows there are and which he may look into, pictures of covered
// windows, what is in front, the show, and keys and clicks for a window in front. Reading apps and pressing their
// buttons is tools/app's half, over accessibility, in a process of its own: a hanging app must not hang the shell.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {TERMINAL} from './brain.js';
import {readToken} from './pi.js';

const PATH = '/io/github/realcgslav/Archeon/Hands', NAME = 'io.github.realcgslav.Archeon.Hands';
const IFACE = `<node><interface name="${NAME}"><method name="Do"><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="s" direction="out"/></method></interface></node>`;
const BROWSER = /\b(zen|firefox|librewolf|waterfox|floorp|mullvad|tor browser|brave|epiphany|vivaldi|opera|falkon|qutebrowser|ladybird|edge|konqueror|midori|thorium|helium|seamonkey|basilisk|pale ?moon)\b|chrom(e|ium)/i;
const MODS = {ctrl: Clutter.KEY_Control_L, control: Clutter.KEY_Control_L, shift: Clutter.KEY_Shift_L, alt: Clutter.KEY_Alt_L};
const KEYS = {enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'space', backspace: 'BackSpace', delete: 'Delete', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', pageup: 'Page_Up', pagedown: 'Page_Down'};

export class Hands {
    // desk: finds windows; pet(): Archeon's body, if he is out; shoot(window): a file with its picture
    constructor(settings, desk, pet, shoot) {
        Object.assign(this, {_s: settings, _desk: desk, _pet: pet, _shoot: shoot, _t: new Set()});
        this._o = Gio.DBusExportedObject.wrapJSObject(IFACE, {DoAsync: ([token, args], inv) => {
            const mine = readToken();
            if (!mine || token !== mine) {
                inv.return_dbus_error(`${NAME}.No`, 'wrong token');
                return;
            }
            this._do(args).then(r => JSON.stringify(r ?? {}), e => JSON.stringify({failed: e.message})).then(t => inv.return_value(new GLib.Variant('(s)', [t])));
        }});
        this._o.export(Gio.DBus.session, PATH);
    }

    destroy() {
        this._unwatch();
        [...this._copies?.keys() ?? []].forEach(w => this._asleep(w));
        this._t.forEach(t => GLib.source_remove(t));
        this._t.clear();
        this._let();
        this._o.unexport();
        this._keys = this._mouse = null;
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

    _blind(w) {
        const c = [w.get_wm_class(), w.get_sandboxed_app_id()].map(q => (q ?? '').toLowerCase());
        return !this._s.get_boolean('see-windows') || this._s.get_strv('blind-apps').some(x => c.includes(x.toLowerCase()));
    }

    // Where he only looks, whatever anybody allows: a terminal, for commands have their own way with its own questions,
    // and the settings of extensions, where he could widen his own rights
    _never(w) {
        const c = `${w.get_wm_class()} ${this._desk._app(w)}`;
        return TERMINAL.test(c) ? 'terminal' : /shell\.extensions|extension-?manager/i.test(c) ? 'extensions' : '';
    }

    _about(w) {
        const f = w.get_frame_rect(), b = w.get_buffer_rect(), blind = this._blind(w);
        return {id: w.get_id(), app: this._desk._app(w), title: blind ? '' : w.get_title() ?? '', pid: w.get_pid(), blind,
            browser: BROWSER.test(`${w.get_wm_class()} ${this._desk._app(w)}`), front: w.has_focus(), minimized: w.minimized,
            never: this._never(w), workspace: (w.get_workspace()?.index() ?? 0) + 1, frame: [f.x, f.y, f.width, f.height], buffer: [b.x, b.y, b.width, b.height]};
    }

    _byId(id) {
        const w = this._desk._all().find(q => String(q.get_id()) === id);
        if (!w)
            throw new Error('that window is gone');
        return w;
    }

    // What an action must leave alone
    _around() {
        return {front: global.display.focus_window?.get_id() ?? 0, order: global.get_window_actors().map(a => a.meta_window).filter(w => !w.is_override_redirect()).map(w => w.get_id()),
            pointer: global.get_pointer().slice(0, 2), menu: global.stage.get_grab_actor() !== null && global.get_window_actors().some(a => [Meta.WindowType.POPUP_MENU, Meta.WindowType.DROPDOWN_MENU].includes(a.meta_window.get_window_type()))};
    }

    // Whether this point of the window is what a person sees there
    _shows(w, x, y) {
        const all = global.get_window_actors().filter(a => a.visible && !a.meta_window.minimized), i = all.findIndex(a => a.meta_window === w);
        const inside = r => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
        return i >= 0 && w.get_workspace() === global.workspace_manager.get_active_workspace() && inside(w.get_frame_rect()) &&
            !all.slice(i + 1).some(a => inside(a.meta_window.get_frame_rect())) && Main.layoutManager.monitors.some(inside);
    }

    // A covered window gets no frames, and a program that gets none puts off its dialogs, switches and animations until
    // somebody looks. An invisible copy of the window on the stage counts as somebody.
    // While he works in a window behind, and three seconds longer for windows the app opens late, nothing of that app takes
    // the front from the person: whatever does gives it back at once, however slow the computer is.
    _watch(w) {
        this._unwatch();
        const back = global.display.focus_window, d = global.display;
        const g = this._g = {target: w, back, pid: w.get_pid(), known: new Set(this._desk._all()), loud: w === back, done: false, took: 0, ids: [], t: 0};
        const look = () => {
            const f = d.focus_window, fresh = f && !g.known.has(f);
            // a pressed button, the overview or a switcher: it was the person
            if (!f || f === g.back || !g.back || g.loud || g.later || f.get_pid() !== g.pid || g.done && !fresh || global.get_pointer()[2] & Clutter.ModifierType.BUTTON1_MASK || Main.overview.visible || Main.modalCount)
                return;
            g.took++;
            g.later = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                g.later = 0;
                if (this._g === g && this._desk._all().includes(g.back))
                    Main.activateWindow(g.back);
                return GLib.SOURCE_REMOVE;
            });
        };
        g.ids.push(d.connect('notify::focus-window', look));
        this._until(12000);
    }

    _until(ms) {
        const g = this._g;
        if (g.t) {
            this._t.delete(g.t);
            GLib.source_remove(g.t);
        }
        g.t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._t.delete(g.t);
            g.t = 0;
            this._unwatch();
            return GLib.SOURCE_REMOVE;
        });
        this._t.add(g.t);
    }

    _unwatch() {
        const g = this._g;
        this._g = null;
        if (!g)
            return;
        g.ids.forEach(i => global.display.disconnect(i));
        if (g.later)
            global.compositor.get_laters().remove(g.later);
        if (g.t) {
            this._t.delete(g.t);
            GLib.source_remove(g.t);
        }
    }

    _awake(w) {
        const a = w.get_compositor_private();
        if (!a)
            return;
        this._copies ??= new Map();
        this._asleep(w);
        const copy = new Clutter.Clone({source: a, opacity: 0, reactive: false, width: 1, height: 1});
        Main.layoutManager.uiGroup.add_child(copy);
        const t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
            this._t.delete(t);
            this._copies.get(w).t = 0;
            this._asleep(w);
            return GLib.SOURCE_REMOVE;
        });
        this._t.add(t);
        this._copies.set(w, {copy, t});
        a.connectObject('destroy', () => this._asleep(w), copy);
    }

    _asleep(w) {
        const c = this._copies?.get(w);
        if (!c)
            return;
        this._copies.delete(w);
        if (c.t) {
            this._t.delete(c.t);
            GLib.source_remove(c.t);
        }
        c.copy.destroy();
    }

    // The window has to have the keyboard at every key: whoever clicks elsewhere meanwhile gets none of them
    _mine(w) {
        if (this._blind(w) || this._never(w) || !this._s.get_boolean('app-browsers') && this._about(w).browser)
            throw new Error('that window is off limits');
        if (!w.has_focus() || Main.overview.visible || global.stage.get_grab_actor() !== null && !this._around().menu)
            throw new Error('that window has not got the keyboard any more');
    }

    _seat() {
        return global.stage.context.get_backend().get_default_seat();
    }

    _press(val, down) {
        this._keys ??= this._seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        this._down ??= new Set();
        down ? this._down.add(val) : this._down.delete(val);
        this._keys.notify_keyval(GLib.get_monotonic_time(), val, down ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
    }

    // Nothing he held stays held
    _let() {
        for (const v of [...this._down ?? []].reverse())
            this._press(v, false);
    }

    async _do([verb, id, ...r]) {
        if (Main.sessionMode.isLocked)
            throw new Error('the screen is locked');
        switch (verb) {
        case 'list':
            return {windows: this._desk._all().map(w => this._about(w)), browsers: this._s.get_boolean('app-browsers')};
        case 'find': {
            const w = this._desk.find(id);
            return {window: w && this._about(w), browsers: this._s.get_boolean('app-browsers')};
        }
        case 'around':
            return this._around();
        // the window he is about to read or work in wakes up
        case 'wake':
            this._awake(this._byId(id));
            return {};
        // before an action: what is in front, and from now on it stays there
        case 'begin':
            this._awake(this._byId(id));
            this._watch(this._byId(id));
            return this._around();
        // after it: whether something of the app wanted to the front
        case 'end': {
            const took = this._g?.took ?? 0;
            if (this._g) {
                this._g.done = true;
                this._until(3000);
            }
            return {took};
        }
        case 'shot': {
            const w = this._byId(id);
            if (this._blind(w))
                throw new Error('that window is off limits');
            return {file: await this._shoot(w)};
        }
        // The show: he jumps there and pokes. Answers in how many ms his paw arrives, 0 when nobody would see it.
        case 'poke': {
            const w = this._byId(id), [x, y] = r.map(Number), pet = this._pet();
            return {ms: pet?.poke && this._shows(w, x, y) ? Math.round(pet.poke(x, y) * 1000) : 0};
        }
        case 'front': {
            const w = this._byId(id);
            if (Main.overview.visible)
                Main.overview.hide();
            if (this._g)
                this._g.loud = w === this._g.target;
            Main.activateWindow(w);
            for (let i = 0; i < 120 && !w.has_focus(); i++)
                await this._wait(25);
            if (!w.has_focus())
                throw new Error('that window does not come to the front');
            // the app has to hear of it, too
            await this._wait(80);
            return {};
        }
        case 'key': {
            const w = this._byId(id);
            for (const combo of r) {
                const parts = combo === '+' ? ['+'] : combo.replace(/\+\+$/, '+plus').split('+'), last = parts.pop(), mods = parts.map(m => MODS[m.toLowerCase()]);
                const val = last === 'plus' ? Clutter.KEY_plus : Clutter[`KEY_${KEYS[last.toLowerCase()] ?? (/^f\d\d?$/i.test(last) ? last.toUpperCase() : '')}`] ?? ([...last].length === 1 ? Clutter.unicode_to_keysym(mods.length ? last.toLowerCase().codePointAt(0) : last.codePointAt(0)) : 0);
                if (!val || mods.includes(undefined))
                    throw new Error(`there is no key ${combo}; e.g. Return, Escape, Tab, Down, ctrl+s, ctrl+shift+t, alt+F4`);
                this._mine(w);
                try {
                    mods.forEach(m => this._press(m, true));
                    this._press(val, true);
                } finally {
                    this._let();
                }
                await this._wait(25);
            }
            return {};
        }
        case 'click': {
            const w = this._byId(id), [x, y, n = 1, b = 1] = r.map(Number), [px, py] = global.get_pointer();
            this._mine(w);
            if (!this._shows(w, x, y))
                throw new Error('that place is covered or outside the window');
            // he may be standing right there
            const body = this._pet()?.hit;
            this._mouse ??= this._seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            const now = () => GLib.get_monotonic_time();
            if (body)
                body.reactive = false;
            const button = b === 3 ? Clutter.BUTTON_SECONDARY : Clutter.BUTTON_PRIMARY;
            this._mouse.notify_absolute_motion(now(), x, y);
            await this._wait(40);
            try {
                // the window may have gone meanwhile
                this._mine(w);
                for (let i = 0; i < Math.min(n, 2); i++) {
                    this._mouse.notify_button(now(), button, Clutter.ButtonState.PRESSED);
                    await this._wait(30);
                    this._mouse.notify_button(now(), button, Clutter.ButtonState.RELEASED);
                    await this._wait(30);
                }
            } finally {
                this._mouse.notify_absolute_motion(now(), px, py);
                await this._wait(20);
                if (body && this._pet()?.hit === body)
                    body.reactive = true;
            }
            return {};
        }
        }
        throw new Error('unknown');
    }
}
