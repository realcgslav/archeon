import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import {Brain, canHear, Desk, Ear, lastSeen, markSeen, Reminders, talked, TERMINAL, Tunes, VOICE, Watch} from './brain.js';
import {Hands} from './hands.js';
import {LOCALES, words} from './locale/index.js';
import {Pet} from './pet.js';
import {COMMAND, follow, GUIDE, piRoam, piUrl, readToken, tools} from './pi.js';
import {Sounds} from './sounds.js';

const pick = a => a[Math.random() * a.length | 0];
const NUDGES = ['calendar', 'battery', 'disk', 'services', 'tasks'];
const CACHE = GLib.build_filenamev([GLib.get_user_cache_dir(), 'archeon']);

export class Archeon {
    constructor(ext) {
        this._ext = ext;
        this.uuid = ext.uuid;
        this.dir = ext.dir;
    }

    getSettings() {
        return this._ext.getSettings();
    }

    openPreferences() {
        this._ext.openPreferences();
    }

    enable() {
        this._s = this.getSettings();
        follow(true);
        this._ids = [];
        this._w = words(this._s.get_string('lang'));
        this._on(this._s, 'changed::lang', () => {
            this._w = words(this._s.get_string('lang'));
            this._menu();
        });
        this._timers = new Set();
        this._asks = [];
        this._news = [];
        this._icon();
        this._sounds = new Sounds(this._s, this.dir, {
            still: () => !!this._ear || !!this._pet?.isDocked,
            busy: () => !!this._tunes?.playing,
            played: () => this._tunes?.mine(),
        });
        this._pet = new Pet(this._s, {
            sound: (name, touch) => this._sounds.play(name, touch),
            click: () => this._asks.length ? this._showAsk() : this._write(),
            dropped: w => this._look(w),
            thrown: () => this._later(1300, () => {
                if (!this._pet.isDocked && !this._bubble)
                    this._say(pick(this._w.thrown), {sec: 4});
            }),
            fell: () => {
                const n = GLib.get_monotonic_time();
                if (this._bubble || this._pet.busy || n - (this._fellAt ?? -1e9) < 25e6)
                    return;
                this._fellAt = n;
                this._later(1500, () => !this._bubble && !this._pet.busy && !this._pet.held && !this._pet.isDocked && this._say(pick(this._w.fell), {sec: 3}));
            },
            sulk: on => this._free() && !this._pet.isDocked && this._say(pick(on ? this._w.sulk : this._w.forgive), {sec: 4}),
            tickled: () => !this._bubble && !this._pet.busy && this._say(pick(this._w.tickle), {sec: 3}),
            lifted: () => !this._entry && !this._asks.length && this._close(),
            docked: d => this._docked(d),
            iconPos: () => {
                const [x, y] = this._img.get_transformed_position(), [w, h] = this._img.get_transformed_size();
                return [x + w / 2, y + h / 2];
            },
            menu: () => this._btn.menu.open(),
            placed: () => this._place(),
            // asked for at every frame, and it changes only with the panels and screens
            area: m => this._areas.get(m.index) ?? this._areas.set(m.index, Main.layoutManager.getWorkAreaForMonitor(m.index)).get(m.index),
        });
        this._areas = new Map();
        for (const [o, s] of [[global.display, 'workareas-changed'], [Main.layoutManager, 'monitors-changed']]) {
            this._on(o, s, () => {
                this._areas.clear();
                this._pet.active();
            });
        }
        this._style = St.Settings.get();
        this._on(this._style, 'notify::enable-animations', () => this._pet.motion(this._style.enable_animations));
        this._layer = new Clutter.Actor({reactive: false});
        Main.layoutManager.uiGroup.insert_child_above(this._layer, global.window_group);
        this._layer.add_child(this._pet.root);
        this._pet.motion(this._style.enable_animations);
        this._pet.start();
        if (this._s.get_boolean('docked'))
            this._pet.dock();

        this._on(Main.overview, 'showing', () => {
            this._close();
            this._layer.hide();
            this._pet.pause(true);
        });
        this._on(Main.overview, 'hidden', () => {
            this._layer.show();
            this._pet.pause(false);
        });
        this._layer.visible = !Main.overview.visible;
        this._pet.pause(Main.overview.visible);
        this._on(global.display, 'in-fullscreen-changed', () => this._fullscreen());
        // A short press: writing. Holding: speaking, until you let go.
        Main.wm.addKeybinding('talk', this._s, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT | Meta.KeyBindingFlags.TRIGGER_RELEASE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, (_d, _w, ev) => this._key(ev?.type() === Clutter.EventType.KEY_RELEASE));
        // Dictation: the same, but the text lands at the cursor. A short press starts it, a second one ends it.
        Main.wm.addKeybinding('dictate', this._s, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT | Meta.KeyBindingFlags.TRIGGER_RELEASE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, (_d, _w, ev) => this._key(ev?.type() === Clutter.EventType.KEY_RELEASE, true));
        this._desk = new Desk(this._s);
        this._hands = new Hands(this._s, this._desk, () => this._layer?.visible ? this._pet : null, w => this._shoot(w));
        this._soon = [];
        for (const k of ['proactive', ...NUDGES.map(n => `nudge-${n}`)])
            this._on(this._s, `changed::${k}`, () => this._guard());
        this._guard();
        this._sweep();
        this._brain = new Brain(e => this._event(e), () => this._wantsNews() ? {news: 1, lang: this._s.get_string('lang'), model: this._s.get_string('chat-model')} : {});
        this._selection();
        this._feeding();
        this._rings = [];
        this._remind = new Reminders(i => {
            this._rings.push(i);
            this._ring();
        });
        this._tunes = new Tunes(() => this._s.get_boolean('music-dance'), on => (this._pet.music = on), b => this._pet.beat(b));
        this._on(this._s, 'changed::music-dance', () => this._tunes.look());
        const away = Date.now() - lastSeen();
        // Somebody who was greeted and then never said a word is asked once, much later: a while after the first hello, or
        // soon after the next login
        if (!this._s.get_boolean('tried'))
            this._hintAt = Date.now() + (this._s.get_boolean('welcomed') ? 90_000 : 20 * 60_000);
        if (this._s.get_boolean('welcomed'))
            this._later(1800, () => this._greet(away, true));
        else
            this._later(2500, () => this._welcome());
        this._seen = Date.now();
        this._minute();
    }

    // Pictures of windows live for a day at most
    _sweep() {
        try {
            const d = Gio.File.new_for_path(CACHE).enumerate_children('standard::name,time::modified', Gio.FileQueryInfoFlags.NONE, null);
            for (let i = d.next_file(null); i; i = d.next_file(null)) {
                if (i.get_name().startsWith('window-') && i.get_attribute_uint64('time::modified') < Date.now() / 1000 - 86400)
                    d.get_child(i).delete(null);
            }
        } catch {}
    }

    // Also cleans up after an enable() that failed halfway
    disable() {
        for (const k of ['talk', 'dictate'])
            Main.wm.removeKeybinding(k);
        this._hands?.destroy();
        this._desk?.destroy();
        for (const [o, id] of this._ids ?? [])
            o.disconnect(id);
        // closing the bubble would bring up the next question
        this._asks = [];
        for (const t of this._timers ?? [])
            GLib.source_remove(t);
        this._timers?.clear();
        if (Date.now() - this._seen < 120_000)
            markSeen();
        this._hush();
        this._watch?.destroy();
        this._watch = null;
        this._remind?.destroy();
        this._tunes?.destroy();
        this._close();
        this._brain?.destroy();
        follow(false);
        this._pet?.destroy();
        this._sounds?.destroy();
        this._layer?.destroy();
        this._btn?.destroy();
        this._desk = this._hands = this._remind = this._tunes = this._brain = this._pet = this._sounds = this._layer = this._btn = this._img = this._s = this._ids = null;
    }

    _on(o, s, f) {
        this._ids.push([o, o.connect(s, f)]);
    }

    _later(ms, f) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timers.delete(id);
            f();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
        return id;
    }

    _drop(id) {
        if (id && this._timers.delete(id))
            GLib.source_remove(id);
    }

    // ---- the panel icon
    _icon() {
        this._btn = new PanelMenu.Button(.5, 'Archeon', false);
        const gi = f => new Gio.FileIcon({file: this.dir.get_child(f)});
        this._gi = {on: gi('icon.svg'), zz: gi('icon-sleep.svg')};
        const box = new St.Widget({layout_manager: new Clutter.BinLayout(), y_align: Clutter.ActorAlign.CENTER});
        this._img = new St.Icon({gicon: this._gi.on, icon_size: 20});
        this._img.set_pivot_point(.5, .6);
        this._badge = new St.Widget({style_class: 'archeon-badge', visible: false, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.START});
        // now and then the panel showed nothing in place of the icon until it was set again, so it is, once it has its place
        const placed = this._img.connect('notify::allocation', () => {
            this._img.disconnect(placed);
            this._later(50, () => {
                this._img.gicon = null;
                this._img.gicon = this._gi.on;
            });
        });
        box.add_child(this._img);
        box.add_child(this._badge);
        this._btn.add_child(box);
        this._menu();
        // Left: let him out or call him back. Right: hidden, it opens writing under the panel; free, it shows the menu.
        this._btn.connect('captured-event', (_a, e) => {
            if (e.type() !== Clutter.EventType.BUTTON_PRESS || this._btn.menu.isOpen)
                return Clutter.EVENT_PROPAGATE;
            const right = e.get_button() === 3, docked = this._pet.isDocked;
            if (right && docked)
                this._asks.length ? this._showAsk(true) : this._write();
            else if (right)
                this._btn.menu.open();
            else if (docked)
                this._pet.undock();
            else
                this._pet.dock();
            return Clutter.EVENT_STOP;
        });
        Main.panel.addToStatusArea(this.uuid, this._btn, 0, 'right');
    }

    _menu() {
        const w = this._w, m = this._btn.menu;
        m.removeAll();
        const item = (t, f) => {
            const i = new PopupMenu.PopupMenuItem(t);
            i.connect('activate', f);
            m.addMenuItem(i);
            return i;
        };
        item(w.mWrite, () => this._later(120, () => this._write()));
        this._mDock = item(this._pet?.isDocked ? w.mOut : w.mIn, () => this._pet.isDocked ? this._pet.undock() : this._pet.dock());
        item(w.mFresh, () => this._later(120, () => this._fresh()));
        item(w.mSleep, () => {
            this._close();
            this._pet.sleep();
        });
        m.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        item(w.mHelp, () => this._later(120, () => this._help()));
        item(w.mPrefs, () => this.openPreferences());
        item(w.mPi, () => this._open());
        item(w.mOff, () => Main.extensionManager.disableExtension(this.uuid));
    }

    _docked(d) {
        if (!this._full)
            this._s.set_boolean('docked', d);
        this._img.opacity = d ? 255 : 90;
        this._mDock.label.text = d ? this._w.mOut : this._w.mIn;
        if (d) {
            this._close();
        } else {
            this._badge.hide();
            this._later(900, () => {
                if (this._asks.length) {
                    this._showAsk();
                } else if (this._news.length) {
                    const n = this._news.splice(0).at(-1);
                    this._say(n.text, n.opt);
                }
            });
        }
    }

    _wave() {
        this._badge.show();
        const swing = n => n && this._img?.ease({
            rotation_angle_z: n % 2 ? 14 : -14, duration: 170, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
            onStopped: ok => ok && (n > 1 ? swing(n - 1) : this._img?.ease({rotation_angle_z: 0, duration: 150})),
        });
        swing(8);
    }

    _fullscreen() {
        const full = this._pet.monitor()?.inFullscreen && this._s.get_boolean('fullscreen-hide');
        if (full && !this._pet.isDocked) {
            this._full = true;
            this._pet.dock();
        } else if (!full && this._full) {
            this._pet.undock();
            this._full = false;
        }
    }

    // ---- the bubble
    _close() {
        this._drop(this._bt);
        this._bt = 0;
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        this._entry = null;
        this._ctx = null;
        this._asking = false;
        this._refuse = null;
        // a question that something else covered comes back
        if (this._asks?.length)
            this._later(400, () => !this._bubble && !this._ear && this._asks.length && this._showAsk());
        if (this._pet)
            this._pet.nag = 0;
        if (this._ear)
            this._hush();
        if (this._bubble && this._pet?.on?.cling)
            this._letGo();
        if (this._bubble)
            global.focus_manager.remove_group(this._bubble.wrap);
        this._bubble?.wrap.destroy();
        this._bubble = null;
        if (this._pet)
            this._pet.talking = false;
    }

    _make(onX = null) {
        if (this._ringing) {
            this._ringing = null;
            this._rt = this._later(20_000, () => this._ring());
        }
        this._close();
        const b = new St.BoxLayout({style_class: 'archeon-bubble', orientation: Clutter.Orientation.VERTICAL, reactive: true, track_hover: true});
        this._bubble = b;
        // The bubble is text alone. The cross sits in the corner and shows when you are near; a shared layer makes it
        // work even while the bubble holds the keyboard.
        b.wrap = new St.Widget({reactive: false, opacity: 0, style_class: this._style.high_contrast ? 'archeon-contrast' : ''});
        // white is how people know him; the rest is for those who ask for it
        const kind = this._s.get_string('bubble');
        b.dark = kind === 'dark' || kind === 'system' && this._style.color_scheme === St.SystemColorScheme.PREFER_DARK;
        if (b.dark)
            b.wrap.add_style_class_name('archeon-dark');
        b.accessible_role = Atk.Role.NOTIFICATION;
        b.keys = [];
        global.focus_manager.add_group(b.wrap);
        b.head = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        const x = new St.Button({
            style_class: 'archeon-corner', can_focus: true, track_hover: true, opacity: 0, accessible_name: this._w.close,
            child: new St.Bin({style_class: 'archeon-corner-dot', x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12})}),
        });
        x.connect('clicked', () => {
            // closing a question about permission is a no, so that Archeon doesn't wait forever
            if (onX)
                onX();
            else if (this._asking && this._refuse)
                this._refuse();
            else
                this._close();
        });
        b.x_ = x;
        // while working and listening it stays visible, because then it interrupts
        b.pin = () => {
            b.pinned = true;
            x.opacity = 255;
        };
        const show = () => {
            const on = b.pinned || b.hover || x.hover || x.has_key_focus();
            x.ease({opacity: on ? 255 : 0, duration: on ? 90 : 220, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        };
        b.connect('notify::hover', show);
        x.connect('notify::hover', show);
        x.connect('key-focus-in', show);
        x.connect('key-focus-out', show);
        b.add_child(b.head);
        b.wrap.add_child(b);
        b.wrap.add_child(x);
        b.set_pivot_point(.5, 1);
        b.set_scale(.95, .95);
        b.ease({scale_x: 1, scale_y: 1, duration: 190, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        this._layer.add_child(b.wrap);
        b.wrap.ease({opacity: 255, duration: 140});
        this._pet.talking = true;
        this._pet.wake();
        return b;
    }

    _label(text, cls = null) {
        const l = new St.Label({style: 'max-width: 320px;'});
        if (cls)
            l.style_class = cls;
        const t = l.clutter_text, links = [];
        t.set({line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.NONE});
        if (cls) {
            l.text = text;
            // a command reads from the left in every language
            if (cls === 'archeon-code')
                [l, t].forEach(q => q.set_text_direction(Clutter.TextDirection.LTR));
            return l;
        }
        text = text.replace(/(\d) (?=(€|£|zł|%|\$|km|GB|MB|TB|h|min)(?![\p{L}]))/gu, '$1\u00a0');
        // Addresses are shown short and underlined, a click opens the whole one
        // GNOME gives a place in text in bytes, not in characters
        const size = x => new TextEncoder().encode(x).length;
        let shown = '', markup = '', at = 0;
        const add = (x, link) => {
            const e = GLib.markup_escape_text(x, -1);
            markup += link ? `<span foreground="${this._bubble?.dark ? '#8fc4ff' : '#1a5fb4'}" underline="single">${e}</span>` : e;
            shown += x;
        };
        for (const m of text.matchAll(/https?:\/\/[^\s<>"„”“]+[^\s<>"„”“.,;:!?)\]]/g)) {
            add(text.slice(at, m.index));
            const from = size(shown);
            add(this._short(m[0]), true);
            links.push({from, to: size(shown), url: m[0]});
            at = m.index + m[0].length;
        }
        add(text.slice(at));
        t.set_markup(markup);
        if (!links.length)
            return l;
        l.reactive = true;
        const hit = e => {
            const [x, y] = e.get_coords(), [ok, lx, ly] = t.transform_stage_point(x, y);
            if (!ok)
                return null;
            const p = t.coords_to_position(lx, ly);
            return links.find(k => p >= k.from && p < k.to) ?? null;
        };
        l.connect('motion-event', (_a, e) => {
            l.set_cursor_type(hit(e) ? Clutter.CursorType.POINTER : Clutter.CursorType.DEFAULT);
            return Clutter.EVENT_PROPAGATE;
        });
        l.connect('button-release-event', (_a, e) => {
            const k = e.get_button() === 1 && hit(e);
            if (!k)
                return Clutter.EVENT_PROPAGATE;
            this._link(k.url);
            return Clutter.EVENT_STOP;
        });
        return l;
    }

    _short(url) {
        const x = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
        return x.length > 38 ? `${x.slice(0, 26)}…${x.slice(-8)}` : x;
    }

    // Spotify links open in the app, the rest in the browser
    _link(url) {
        const m = /^https:\/\/open\.spotify\.com\/(?:intl-\w+\/)?(playlist|track|album|artist)\/(\w+)/.exec(url);
        if (m && Gio.AppInfo.get_default_for_uri_scheme('spotify'))
            this._open(`spotify:${m[1]}:${m[2]}`);
        else
            this._open(url);
    }

    // quiet: a talk started under the panel, so the answer shows up under the icon as well
    // chat: a bubble with a reply field; url: the talk the Pi icon opens
    _say(text, {sec, code, acts, own, chat, url, onX, note, ctx, letter, bare} = {}) {
        if (this._pet.isDocked && !this._quiet && !own) {
            this._news.push({text, opt: {sec, code, acts, chat, url, note, ctx, letter, bare}});
            this._news.splice(0, this._news.length - 5);
            this._wave();
            return;
        }
        const b = this._make(onX);
        // bare: words that began with strangers, so nothing in them becomes a link
        b.accessible_name = text;
        b.head.add_child(this._label(text, bare ? 'archeon-bare' : null));
        if (note)
            b.head.add_child(this._label(note, 'archeon-note'));
        if (letter) {
            // the whole letter or form to read; a long one scrolls
            const box = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL}), v = new St.ScrollView({style_class: 'archeon-letter', hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true, child: box});
            const l = new St.Label({text: letter, style: 'width: 330px;'});
            l.clutter_text.set({line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.NONE});
            box.add_child(l);
            b.add_child(v);
        } else if (code) {
            b.add_child(this._label(code, 'archeon-code'));
        }
        if (acts?.length) {
            const row = new St.BoxLayout({style_class: 'archeon-actions'});
            for (const [t, f, yes] of acts) {
                const k = new St.Button({label: t, style_class: `archeon-button${yes ? ' yes' : ''}`, can_focus: true});
                k.connect('clicked', f);
                row.add_child(k);
                b.keys.push(k);
            }
            b.add_child(row);
        }
        if (chat)
            this._composer(b, this._w.answer, url);
        this._ctx = ctx ?? null;
        const s = sec ?? Math.max(chat ? 9 : 5, Math.min(45, text.length * .085));
        if (s) {
            const end = () => {
                // stays while you look at it, write, or have something typed in
                this._bt = this._later(s * 1000, () => b.hover || b.x_.hover || this._grab || b.entry?.get_text() ? end() : this._close());
            };
            end();
        }
        this._place();
    }

    _place() {
        const b = this._bubble, p = this._pet;
        if (!b || !p || !Main.layoutManager.primaryMonitor)
            return;
        b.dots?.forEach((d, i) => (d.opacity = p.moves ? 70 + 185 * (.5 + .5 * Math.sin(p.T * 6 - i * .95)) : 200));
        const [, w] = b.get_preferred_width(-1), [, h] = b.get_preferred_height(w), a = p.bounds(), r = p.r;
        if (p.isDocked) {
            // some extensions move the panel to the bottom
            const [ix] = p.hooks.iconPos(), m = Main.layoutManager.primaryMonitor, q = Main.layoutManager.panelBox, low = q.y > m.y + m.height / 2;
            b.set_position(Math.round(Math.max(m.x + 8, Math.min(ix - w / 2, m.x + m.width - w - 8))), Math.round(low ? q.y - h - 16 : q.y + q.height + 16));
            this._corner(b, w);
            return;
        }
        let y = p.y - r - h - 14, x = p.x - w / 2;
        if (y < a.t + 14)
            y = p.y + r + 14;
        if (y + h > a.b - 6) {
            y = Math.max(a.t + 14, Math.min(p.y - h / 2, a.b - h - 6));
            x = p.x + r + 14 + w < a.r ? p.x + r + 14 : p.x - r - 14 - w;
        }
        // while he sways to music the bubble doesn't jump along
        if (p.grooves && b.at && Math.abs(b.at[1] - y) < r * .3 && Math.abs(b.at[0] - x) < 3)
            [x, y] = b.at;
        b.at = [x, y];
        b.set_position(Math.round(Math.max(a.l + 8, Math.min(x, a.r - w - 8))), Math.round(y));
        this._corner(b, w);
    }

    // The cross sticks out of the corner by the same amount up and right
    _corner(b, w) {
        // the button is larger than the round thing one sees in it
        const [, s] = b.x_.get_preferred_width(-1), out = 12, left = b.get_text_direction() === Clutter.TextDirection.RTL;
        b.x_.set_position(Math.round(left ? b.x - out : b.x + w - s + out), Math.round(b.y - out));
    }

    // The field: the Pi icon on the left, sending on the right. It takes the keyboard only once clicked.
    _composer(b, hint, url) {
        const row = new St.BoxLayout({style_class: 'archeon-composer', reactive: true, x_expand: true});
        const icon = (gicon, size, name, cls, f) => {
            const k = new St.Button({style_class: cls, can_focus: true, accessible_name: name, y_align: Clutter.ActorAlign.CENTER, track_hover: true, child: new St.Icon({...gicon, icon_size: size})});
            k.connect('clicked', f);
            // the field itself says what an icon does
            const tell = () => (e.hint_text = k.hover || k.has_key_focus() ? name : hint);
            ['notify::hover', 'key-focus-in', 'key-focus-out'].forEach(s => k.connect(s, tell));
            row.add_child(k);
            return k;
        };
        icon({gicon: new Gio.FileIcon({file: this.dir.get_child('pi.svg')})}, 16, this._w.inPi, 'archeon-pi', () => {
            this._open(url);
            this._close();
        });
        const e = new St.Entry({style_class: 'archeon-entry', hint_text: hint, accessible_name: this._w.mWrite, can_focus: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        row.add_child(e);
        const send = () => {
            const text = e.get_text().trim();
            if (text) {
                this._typedAt = Date.now();
                this._send({text});
            }
        };
        const quiet = this._quiet && this._pet.isDocked ? icon({icon_name: 'emblem-system-symbolic'}, 14, this._w.mPrefs, 'archeon-mic', () => {
            this._close();
            this.openPreferences();
        }) : null;
        const anew = icon({gicon: new Gio.FileIcon({file: this.dir.get_child('new-symbolic.svg')})}, 14, this._w.mFresh, 'archeon-mic', () => this._fresh());
        const mic = icon({icon_name: 'audio-input-microphone-symbolic'}, 15, this._w.talk, 'archeon-mic', () => this._listen(false));
        const go = icon({gicon: new Gio.FileIcon({file: this.dir.get_child('send-symbolic.svg')})}, 16, this._w.send, 'archeon-send', send);
        const swap = () => {
            const has = !!e.get_text().trim();
            go.visible = has || !canHear();
            mic.visible = !go.visible;
            anew.visible = !has;
            quiet?.set({visible: !has});
            go.opacity = has ? 255 : 90;
        };
        swap();
        e.clutter_text.connect('text-changed', swap);
        e.clutter_text.connect('activate', send);
        row.connect('captured-event', (_a, ev) => {
            if (ev.type() === Clutter.EventType.BUTTON_PRESS && !this._entry)
                this._focus();
            return Clutter.EVENT_PROPAGATE;
        });
        b.add_child(row);
        b.entry = e;
    }

    // Gives the keyboard to the bubble: to its field, or else to its last button, which is always the harmless one
    _focus() {
        const b = this._bubble, first = b?.entry ?? b?.keys.at(-1);
        if (!first || this._grab)
            return;
        this._entry = b.entry ?? null;
        this._pet.wide = .7;
        // only a reactive actor hears keys
        b.wrap.reactive = true;
        this._grab = Main.pushModal(b.wrap, {actionMode: Shell.ActionMode.POPUP});
        first.grab_key_focus();
        b.entry?.get_parent().add_style_pseudo_class('focus');
        if (b.hears)
            return;
        b.hears = b.wrap.connect('captured-event', (_a, ev) => {
            if (!this._grab)
                return Clutter.EVENT_PROPAGATE;
            if (ev.type() === Clutter.EventType.KEY_PRESS && ev.get_key_symbol() === Clutter.KEY_Escape) {
                this._leave();
                return Clutter.EVENT_STOP;
            }
            if (ev.type() === Clutter.EventType.BUTTON_PRESS) {
                const [x, y] = ev.get_coords(), inside = q => {
                    const [qx, qy] = q.get_transformed_position();
                    return x >= qx && y >= qy && x <= qx + q.width && y <= qy + q.height;
                };
                if (!inside(b) && !inside(b.x_)) {
                    this._leave();
                    return Clutter.EVENT_STOP;
                }
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    // Escape, or a click elsewhere. A question and a reminder only give the keyboard back: leaving is no answer
    _leave() {
        if (!this._asking && !this._ringing) {
            this._close();
            return;
        }
        Main.popModal(this._grab);
        this._grab = null;
        this._bubble.wrap.reactive = false;
    }

    // Somebody who just typed has the hands on the keyboard, and expects the answer's buttons there too
    _follow() {
        if (Date.now() - (this._typedAt ?? 0) < 20_000)
            this._focus();
    }

    // Clean slate: the next message starts a new talk. An attached file stays.
    async _fresh() {
        const ctx = this._ctx;
        try {
            await this._brain.fresh();
        } catch (x) {
            console.log(`archeon: ${x.message}`);
            if (this._pet)
                this._say(this._w.lost, {sec: 5});
            return;
        }
        if (!this._pet)
            return;
        this._close();
        this._lastUrl = undefined;
        this._write(pick(this._w.fresh));
        // the pointer is still on the icon: let the field invite writing already
        const e = this._bubble?.entry;
        this._later(200, () => e && this._bubble?.entry === e && (e.hint_text = this._w.write));
        this._pet.hello();
        if (ctx?.files)
            this._attach(ctx);
    }

    _write(text = null) {
        // Somebody waits for a yes or no: that comes first, and by the keyboard it starts on the no
        if (this._asks.length) {
            if (!this._asking)
                this._showAsk(true);
            this._focus();
            return;
        }
        // An open answer has a field already: you go on writing in it. A bubble with buttons alone gets one
        const open = this._bubble;
        if (open?.keys.length && !open.entry && !this._ringing) {
            this._drop(this._bt);
            this._bt = 0;
            this._composer(open, this._w.write, this._lastUrl);
            this._place();
        }
        if (open?.entry || this._ringing) {
            this._focus();
            return;
        }
        const sel = this._picked();
        this._quiet = this._pet.isDocked;
        this._badge.hide();
        if (Main.overview.visible)
            Main.overview.hide();
        const b = this._make(), n = this._news.length;
        this._sounds.play('pop', true);
        b.head.add_child(this._label(text ?? pick(this._w.ask)));
        if (this._quiet && n) {
            const k = new St.Button({label: this._w.news(n), style_class: 'archeon-button', can_focus: true, x_align: Clutter.ActorAlign.START});
            k.connect('clicked', () => {
                const l = this._news.splice(0);
                this._close();
                this._say(l.map(q => q.text).join('\n\n'), {...l.at(-1).opt, own: true});
            });
            b.add_child(k);
        }
        this._composer(b, this._w.write, this._lastUrl);
        sel.then(c => c && this._bubble === b && this._attach(c));
        this._place();
        this._focus();
    }

    // ---- times of day
    _free() {
        return !(this._bubble || this._ear || this._pet.busy || this._pet.held || this._asks.length || this._rings.length || Main.overview.visible || Main.sessionMode.isLocked);
    }

    // He greets only after a break, not at every unlock of the screen
    _greet(away, fresh = false) {
        if (!this._free() || this._pet.isDocked)
            return;
        const h = new Date().getHours(), day = 86_400_000, moods = this._s.get_boolean('moods');
        const w = this._w, first = new Date(Date.now() - away).toDateString() !== new Date().toDateString();
        let say = null;
        if (moods && away < 30 * day && first && h >= 5 && h < 12 && away > 3 * 3_600_000)
            say = w.morning;
        else if (moods && away < 30 * day && away > 2 * 3_600_000)
            say = w.back;
        else if (fresh && away > 600_000)
            say = w.hello;
        if (fresh || say)
            this._pet.hello();
        if (say)
            this._say(pick(say), {sec: 5});
    }

    _minute() {
        this._later(30_000, () => {
            this._minute();
            const idle = global.backend.get_core_idle_monitor().get_idletime(), now = Date.now(), was = this._seen;
            if (idle > 60_000)
                return;
            this._seen = now;
            if (now - (this._marked ?? 0) > 120_000) {
                this._marked = now;
                markSeen();
            }
            if (now - was > 2 * 3_600_000) {
                this._greet(now - was);
                return;
            }
            if (this._hintAt && now > this._hintAt && this._hint())
                return;
            const h = new Date().getHours(), night = new Date(now - 6 * 3_600_000).toDateString();
            if (h < 5 && this._night !== night && this._s.get_boolean('moods') && this._free() && !this._pet.isDocked) {
                this._night = night;
                this._pet.yawn();
                this._later(1500, () => this._free() && this._say(pick(this._w.late), {sec: 6}));
            }
        });
    }

    // Once ever: something to try, for somebody who doesn't know what to say. True when he spoke
    _hint() {
        this._dnd ??= new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        if (!this._free() || this._pet.isDocked || !this._s.get_boolean('proactive') || !this._dnd.get_boolean('show-banners'))
            return false;
        this._hintAt = 0;
        const known = talked(), h = this._w.hint;
        this._tried();
        if (known)
            return false;
        const dark = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).get_string('color-scheme') === 'prefer-dark', first = dark ? h.light : h.dark;
        this._pet.hello();
        this._say(h.text, {sec: 40, acts: [[first, () => this._send({text: first}), true], [this._w.mHelp, () => this._help()], [h.no, () => this._close()]]});
        return true;
    }

    _tried() {
        this._hintAt = 0;
        if (!this._s.get_boolean('tried'))
            this._s.set_boolean('tried', true);
    }

    // ---- reminders: he stomps until you click
    _ring() {
        this._drop(this._rt);
        this._rt = 0;
        const i = this._rings[0];
        if (!i || this._ringing)
            return;
        // doesn't tear away a field you write in, nor interrupt speaking
        if (this._entry || this._ear || this._asks.length || this._pet.held || Main.overview.visible || this._pet.busy && Date.now() - i.at * 1000 < 60_000) {
            this._rt = this._later(3000, () => this._ring());
            return;
        }
        const late = Date.now() - i.at * 1000 > 180_000, w = this._w;
        const end = later => {
            this._ringing = null;
            this._rings.shift();
            this._close();
            this._remind.settle(i, later);
            if (!later)
                this._pet.happy = .6;
            this._rt = this._later(600, () => this._ring());
        };
        this._pet.wake();
        this._say(late ? w.remindLate(i.text, new Date(i.at * 1000).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})) : i.text, {own: true, sec: 0, onX: () => end(0), acts: [[w.doneIt, () => end(0), true], [w.snooze, () => end(10)]]});
        this._ringing = i;
        this._pet.nag = 1;
    }

    // ---- selected text and the clipboard
    _selection() {
        this._on(global.display.get_selection(), 'owner-changed', (_s, type, source) => {
            if (type !== Meta.SelectionType.SELECTION_PRIMARY || this._entry)
                return;
            const w = global.display.focus_window, app = w?.get_wm_class() ?? '';
            this._sel = source && w ? {at: Date.now(), win: w, app} : null;
            this._sel ? this._watchClicks() : this._unselect();
        });
    }

    // Programs often keep the old text after it was unselected and tell nobody. So a click into the same window that
    // makes no new selection means: unselected. He looks only while the selection is fresh.
    _watchClicks() {
        if (this._ct)
            return;
        // the button may still be down from the selecting itself
        let down = true, mine = false, at = 0;
        const look = () => {
            this._ct = 0;
            const q = this._sel;
            const age = q ? Date.now() - q.at : Infinity;
            if (age > 60_000)
                return;
            const [x, y, mods] = global.get_pointer(), press = !!(mods & Clutter.ModifierType.BUTTON1_MASK), p = this._pet, b = this._bubble;
            if (press && !down) {
                const ours = this._entry || p.held || !p.isDocked && Math.hypot(x - p.x, y - p.y) < p.r * 1.3 || b && x > b.x && y > b.y && x < b.x + b.width && y < b.y + b.height;
                mine = !ours && p.under(x, y)?.w === q.win;
                at = Date.now();
            } else if (!press && down && mine) {
                // a new selection reports right after the button is released
                // (with a double click even as it is pressed, hence the margin)
                const since = at - 200;
                mine = false;
                this._later(350, () => this._sel && this._sel.at < since && this._unselect());
            }
            down = press;
            // closely at first, when a selection is most often dropped again
            this._ct = this._later(age < 20_000 ? 50 : 250, look);
        };
        look();
    }

    _unselect() {
        this._sel = null;
        if (this._ctx?.selection) {
            this._ctx = null;
            this._chip?.destroy();
            this._chip = null;
            this._place();
        }
    }

    // A fresh selection from the window you are in; never from programs he must not look at
    _picked() {
        const q = this._sel, blind = this._s.get_strv('blind-apps').map(x => x.toLowerCase());
        if (!q || !this._s.get_boolean('use-selection') || Date.now() - q.at > 180_000 || q.win !== global.display.focus_window || blind.includes(q.app.toLowerCase()))
            return Promise.resolve(null);
        return new Promise(ok => St.Clipboard.get_default().get_text(St.ClipboardType.PRIMARY, (_c, t) => {
            const text = (t ?? '').trim();
            ok(text.length > 1 ? {selection: text.slice(0, 12_000), selectionApp: q.app, win: q.win} : null);
        }));
    }

    // A strip above the field: what goes along with the message. The X detaches it.
    _attach(ctx) {
        const b = this._bubble;
        if (!b || !ctx)
            return;
        this._ctx = ctx;
        const row = new St.BoxLayout({style_class: 'archeon-chip'});
        const t = ctx.files ? ctx.files.map(f => GLib.path_get_basename(f)).join(', ') : ctx.selection.replace(/\s+/g, ' '), cut = t.length > 44 ? `${t.slice(0, 43)}…` : t;
        const l = new St.Label({text: ctx.files ? cut : this._w.quote(cut), y_align: Clutter.ActorAlign.CENTER, x_expand: true});
        const x = new St.Button({style_class: 'archeon-close', can_focus: true, accessible_name: this._w.detach, child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12})});
        x.connect('clicked', () => {
            this._ctx = null;
            row.destroy();
            this._place();
        });
        row.add_child(new St.Icon({icon_name: ctx.files ? 'mail-attachment-symbolic' : 'edit-select-all-symbolic', icon_size: 13, y_align: Clutter.ActorAlign.CENTER}));
        row.add_child(l);
        row.add_child(x);
        this._chip = row;
        row.connect('destroy', () => this._chip === row && (this._chip = null));
        b.insert_child_at_index(row, 1);
        this._place();
    }

    // Pastes the clipboard where the selection was
    _paste(win) {
        this._close();
        if (!win.get_compositor_private())
            return;
        win.activate(global.get_current_time());
        this._ctrlV(win, 220);
    }

    _ctrlV(win, ms) {
        this._keys ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const shift = TERMINAL.test(win.get_wm_class() ?? '');
        this._later(ms, () => {
            const all = [Clutter.KEY_Control_L, ...shift ? [Clutter.KEY_Shift_L] : [], Clutter.KEY_v], n = () => GLib.get_monotonic_time();
            all.forEach(k => this._keys.notify_keyval(n(), k, Clutter.KeyState.PRESSED));
            all.reverse().forEach(k => this._keys.notify_keyval(n(), k, Clutter.KeyState.RELEASED));
        });
    }

    // ---- feeding him files
    _feeding() {
        const p = this._pet, T = Meta.SelectionType.SELECTION_DND;
        let food = null, over = false, gone = 0;
        const files = () => {
            const sel = global.display.get_selection();
            const mine = food = {list: null};
            if (!sel.get_mimetypes(T).includes('text/uri-list')) {
                food = null;
                return;
            }
            const out = Gio.MemoryOutputStream.new_resizable();
            sel.transfer_async(T, 'text/uri-list', 200_000, out, null, (s, r) => {
                try {
                    s.transfer_finish(r);
                    out.close(null);
                    const text = new TextDecoder().decode(out.steal_as_bytes().get_data() ?? new Uint8Array());
                    mine.list = text.split(/\r?\n/).filter(l => l.startsWith('file:')).map(l => Gio.File.new_for_uri(l).get_path()).filter(Boolean).slice(0, 12);
                } catch (e) {
                    console.log(`archeon: ${e.message}`);
                }
            });
        };
        const near = (x, y) => Math.hypot(x - p.x, y - p.y) < p.r * 1.35;
        // Wayland doesn't report drag movement to the shell, but the drag clipboard changes owner at the start and at the end
        const drop = () => {
            const meal = food, hit = over;
            this._drop(this._dt);
            this._dt = 0;
            p.feed = null;
            food = null;
            over = false;
            if (!hit || !meal)
                return;
            // paths may arrive a moment after the drop
            let n = 0;
            const wait = () => {
                if (meal.list?.length)
                    this._ate(meal.list);
                else if (n++ < 10)
                    this._later(60, wait);
            };
            wait();
        };
        const follow = () => {
            this._dt = 0;
            const [x, y, mods] = global.get_pointer();
            if (!(mods & Clutter.ModifierType.BUTTON1_MASK)) {
                drop();
                return;
            }
            // the drag is over with the button still down: Esc
            if (gone && ++gone > 5) {
                over = false;
                drop();
                return;
            }
            over = near(x, y);
            p.feed = [x, y];
            p.wake();
            this._dt = this._later(25, follow);
        };
        this._on(global.display.get_selection(), 'owner-changed', (_s, type, source) => {
            if (type !== T)
                return;
            if (!source) {
                gone = 1;
                return;
            }
            if (this._dt || p.isDocked || p.busy)
                return;
            gone = 0;
            files();
            if (food)
                follow();
        });
    }

    _ate(files) {
        const w = this._w, p = this._pet;
        this._close();
        this._quiet = false;
        p.eat();
        this._later(1700, () => {
            if (!this._pet || this._bubble || p.busy)
                return;
            const kind = Gio.content_type_guess(files[0], null)[0] ?? '', name = GLib.path_get_basename(files[0]);
            const image = kind.startsWith('image/'), dir = GLib.file_test(files[0], GLib.FileTest.IS_DIR), m = w.meal;
            const go = text => () => this._send({text, files});
            this._say(files.length > 1 ? m.many(files.length) : m.one(name.length > 40 ? `${name.slice(0, 28)}…${name.slice(-9)}` : name), {
                chat: true, sec: 40, url: this._lastUrl,
                acts: [[image ? m.describe : dir ? m.inside : m.sum, go(image ? m.describeAsk : dir ? m.insideAsk : m.sumAsk), true], [m.convert, go(m.convertAsk)], [m.move, go(m.moveAsk)]],
            });
            this._ctx = {files};
        });
    }

    // ---- speaking
    _key(released, type = false) {
        if (!released) {
            // with a recording opened by the button, the shortcut ends it
            if (this._ear && !this._holding) {
                this._ear.finish();
                return;
            }
            this._drop(this._press);
            this._holding = true;
            // when Super is released before the letter, the shortcut reports no end, so the keys themselves are watched too
            const T = Clutter.ModifierType, mask = T.MOD4_MASK | T.SUPER_MASK | T.CONTROL_MASK | T.MOD1_MASK, had = global.get_pointer()[2] & mask;
            const look = () => {
                if (!this._holding)
                    return;
                if ((global.get_pointer()[2] & had) !== had)
                    this._key(true, type);
                else
                    this._held = this._later(50, look);
            };
            this._drop(this._held);
            this._held = this._later(50, look);
            this._press = this._later(230, () => {
                this._press = 0;
                this._listen(true, type);
            });
            return;
        }
        if (!this._holding)
            return;
        this._holding = false;
        if (this._press) {
            this._drop(this._press);
            this._press = 0;
            if (type)
                this._listen(false, true);
            else
                this._grab ? this._leave() : this._write();
        } else {
            this._ear?.finish();
        }
    }

    _mic() {
        try {
            return Volume.getMixerControl().get_default_source();
        } catch {
            return null;
        }
    }

    // hold: records while you hold the shortcut; otherwise until "Done" is clicked
    // type: dictation at the cursor
    _listen(hold, type = false) {
        if (!type && this._asks.length) {
            this._write();
            return;
        }
        const w = this._w, p = this._pet, kept = this._ctx, sel = type ? Promise.resolve(null) : kept ? Promise.resolve(kept) : this._picked();
        this._quiet = p.isDocked;
        if (!canHear()) {
            const line = `${COMMAND} voice`;
            this._say(w.noVoice, {own: true, sec: 30, code: line, acts: [[w.copy, () => {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, line);
                this._close();
            }, true]]});
            return;
        }
        const mic = this._mic();
        this._remute = false;
        if (mic?.is_muted) {
            if (!this._s.get_boolean('mic-unmute')) {
                this._say(w.muted, {own: true, sec: 14, acts: [[w.unmute, () => {
                    this._s.set_boolean('mic-unmute', true);
                    this._close();
                    this._listen(false, type);
                }, true], [w.no, () => this._close()]]});
                return;
            }
            mic.change_is_muted(false);
            this._remute = true;
        }
        const b = this._make(() => {
            this._hush();
            this._close();
        });
        p.mood = 'listen';
        p.wide = .8;
        const row = new St.BoxLayout({style_class: 'archeon-status', y_align: Clutter.ActorAlign.CENTER});
        b.bars = [];
        for (let i = 0; i < 5; i++) {
            const d = new St.Widget({style_class: 'archeon-bar', y_align: Clutter.ActorAlign.CENTER, height: 4});
            row.add_child(d);
            b.bars.push(d);
        }
        b.say = new St.Label({text: type ? hold ? w.dictate : w.dictateFree : hold ? w.hear : w.hearFree, y_align: Clutter.ActorAlign.CENTER, style: 'padding-left: 6px;'});
        row.add_child(b.say);
        b.head.add_child(row);
        b.pin();
        if (!hold && !type) {
            const go = new St.Button({label: w.done, style_class: 'archeon-button yes', can_focus: true, x_align: Clutter.ActorAlign.START});
            go.connect('clicked', () => this._ear?.finish());
            b.add_child(go);
        }
        this._place();
        sel.then(c => c && this._bubble === b && this._attach(c));
        this._level = 0;
        const s = this._s.get_string('lang');
        const ear = this._ear = new Ear(s === 'auto' ? 'auto' : s, {
            level: v => {
                if (this._ear !== ear)
                    return;
                this._level = Math.max(v, this._level * .72);
                b.bars?.forEach((d, i) => (d.height = 4 + Math.round(18 * Math.min(1, this._level * [.55, .8, 1, .75, .5][i] * (.7 + .5 * Math.random())))));
                p.wide = .5 + .5 * this._level;
            },
            text: t => this._ear === ear && (type ? this._type(t) : this._heard(t)),
            fail: why => {
                if (this._ear !== ear)
                    return;
                this._hush();
                this._say(w.deaf[why] ?? w.deaf.model, {own: true, sec: 5});
            },
        });
        // the key may have been released before the recording began
        if (hold && !this._holding)
            ear.finish();
        this._later(90_000, () => this._ear === ear && ear.finish());
    }

    _hush() {
        const ear = this._ear;
        this._ear = null;
        ear?.cancel();
        if (this._remute) {
            this._mic()?.change_is_muted(true);
            this._remute = false;
        }
        if (this._pet?.mood === 'listen')
            this._pet.mood = 'idle';
    }

    // Types the dictated text where the cursor is
    async _type(text) {
        this._hush();
        this._close();
        // Super and the letter have to be up, or pasting would turn into another shortcut
        const T = Clutter.ModifierType, held = T.MOD4_MASK | T.SUPER_MASK | T.CONTROL_MASK | T.MOD1_MASK | T.SHIFT_MASK;
        for (let i = 0; i < 60 && global.get_pointer()[2] & held; i++)
            await new Promise(ok => this._later(40, ok));
        if (!this._pet)
            return;
        const lang = this._s.get_string('lang'), L = LOCALES[lang];
        text = text.replace(L?.filler ?? /(^|[\s,.])(?:[Ee]{3,}|[Mm]{3,}|[Hh]mm+)(?=[\s,.!?]|$)[,.]?/g, '$1').replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,.]+/, '').trim();
        if (!text)
            return;
        text = text[0].toUpperCase() + text.slice(1);
        const im = Main.inputMethod, clip = St.Clipboard.get_default(), C = St.ClipboardType.CLIPBOARD, win = global.display.focus_window;
        // two words are more likely a search or a name than a sentence
        if (text.split(' ').length < 4 && !im?._surroundingText)
            text = text.replace(/\.$/, '');
        if (im?.currentFocus) {
            if ([Clutter.InputContentPurpose.PASSWORD, Clutter.InputContentPurpose.PIN].includes(im._purpose)) {
                this._say(this._w.noSecret, {own: true, sec: 5});
                return;
            }
            // when the program tells what stands before the cursor, spacing and the capital follow it
            const around = im._surroundingText, at = im._surroundingTextCursor;
            if (typeof around === 'string' && around && Number.isInteger(at)) {
                const before = [...around].slice(0, at).join(''), last = before.trimEnd().at(-1);
                if (last && !/[.!?:…\n]/.test(last) && !before.endsWith('\n') && !/^\p{Lu}\p{Lu}/u.test(text) && lang !== 'de' && !L?.capital?.test(text) && !this._proper(text))
                    text = text[0].toLowerCase() + text.slice(1);
                if (before && !/[\s(„“"'«/]$/.test(before))
                    text = ` ${text}`;
            } else {
                text += ' ';
            }
            im.commit(text);
            return;
        }
        if (!win || Main.overview.visible) {
            clip.set_text(C, text);
            this._say(this._w.nowhere, {own: true, sec: 6});
            return;
        }
        // The program doesn't take text directly: paste it and give the clipboard back as it was
        const back = await this._keepClip();
        clip.set_text(C, `${text} `);
        this._ctrlV(win, 60);
        this._later(900, back);
    }

    // Remembers the clipboard and returns a function that restores it.
    // St.Clipboard.set_content() with bytes from get_content() crashes the whole shell (GNOME 51), so text goes as text
    // and an image through a source of its own with its own copy of the data.
    async _keepClip() {
        const clip = St.Clipboard.get_default(), C = St.ClipboardType.CLIPBOARD, T = Meta.SelectionType.SELECTION_CLIPBOARD, sel = global.display.get_selection();
        const have = sel.get_mimetypes(T);
        if (have.includes('image/png')) {
            const out = Gio.MemoryOutputStream.new_resizable();
            const data = await new Promise(ok => sel.transfer_async(T, 'image/png', -1, out, null, (s, r) => {
                try {
                    s.transfer_finish(r);
                    out.close(null);
                    ok(out.steal_as_bytes().toArray());
                } catch {
                    ok(null);
                }
            }));
            return () => data?.length && sel.set_owner(T, Meta.SelectionSourceMemory.new('image/png', new GLib.Bytes(data)));
        }
        const text = await new Promise(ok => clip.get_text(C, (_c, t) => ok(t)));
        return () => text && clip.set_text(C, text);
    }

    // A name from the hearing dictionary keeps its capital in the middle of a sentence too
    _proper(text) {
        this._names ??= (() => {
            try {
                return new Set(new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([VOICE, 'words.txt']))[1]).split('\n').filter(l => /^\p{Lu}/u.test(l)).map(l => l.split(' ')[0]));
            } catch {
                return new Set();
            }
        })();
        return this._names.has(text.split(/[\s,.!?]/)[0]);
    }

    _heard(text) {
        this._hush();
        this._send({text, voice: true});
        if (this._desk.quick(text))
            return;
        // shows what he heard, so that garbled words can be seen
        this._status(this._w.quote(text.length > 90 ? `${text.slice(0, 88)}…` : text));
        this._heardAt = GLib.get_monotonic_time();
    }

    // ---- speaking up by himself
    // News from connectors is looked for only while somebody is here to hear it
    _wantsNews() {
        return this._s.get_boolean('proactive') && this._s.get_boolean('nudge-news') && global.backend.get_core_idle_monitor().get_idletime() < 600_000;
    }

    _guard() {
        this._watch?.destroy();
        this._watch = null;
        const on = this._s.get_boolean('proactive') ? NUDGES.filter(n => this._s.get_boolean(`nudge-${n}`)) : [];
        // without his tools installed there is nothing to watch with
        if (!on.length || !tools())
            return;
        try {
            this._watch = new Watch(on, e => {
                this._soon.push({e, until: e.at ? e.at * 1000 : Date.now() + 900_000});
                this._nudge();
            });
        } catch (x) {
            logError(x, 'archeon');
        }
    }

    // Waits until you finish writing or talking; quiet in Do Not Disturb
    _nudge() {
        this._drop(this._nt);
        this._nt = 0;
        this._soon = this._soon.filter(q => q.until > Date.now());
        const q = this._soon[0];
        if (!q)
            return;
        this._dnd ??= new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        if (!this._free() || !this._dnd.get_boolean('show-banners')) {
            this._nt = this._later(8000, () => this._nudge());
            return;
        }
        this._soon.shift();
        const e = q.e, w = this._w, n = w.nudge;
        const ask = (label, text) => [[label, () => this._send({text}), true], [w.ok, () => this._close()]];
        // in the terminal you are looking at you can see for yourself that it finished
        if (e.kind === 'task' && [TERMINAL, /code|zed/i].some(x => x.test(global.display.focus_window?.get_wm_class() ?? '')))
            return;
        this._quiet = false;
        this._pet.hello();
        if (e.kind === 'meeting')
            this._say(n.meet(Math.max(1, Math.round((e.at * 1000 - Date.now()) / 60000)), e.title, e.place), {sec: 40, acts: e.url ? [[n.join, () => {
                this._open(e.url);
                this._close();
            }, true], [w.ok, () => this._close()]] : []});
        else if (e.kind === 'battery')
            this._say(n.battery(e.level), {sec: 15});
        else if (e.kind === 'disk')
            this._say(n.disk(e.free), {sec: 25, acts: ask(n.check, n.diskAsk)});
        else if (e.kind === 'service')
            this._say(n.unit(e.unit), {sec: 25, acts: ask(n.check, n.unitAsk(e.unit, e.user))});
        else if (e.kind === 'news')
            this._say(e.say, {
                chat: true, bare: true, note: [e.connector, e.from, e.subject].filter(Boolean).join(' · '), url: this._lastUrl, sec: 45, ctx: {news: {id: e.id, connector: e.connector, from: e.from, subject: e.subject}},
                acts: [...e.reply === false ? [] : [[n.reply, () => {
                    this._ctx.reply = true;
                    this._bubble.entry.hint_text = n.replyHint;
                    this._focus();
                }, true]], [n.more, () => this._send({text: n.moreAsk}), e.reply === false]],
            });
        else if (e.kind === 'task')
            this._say(n.task(e.what, e.minutes), {sec: 12});
        if (this._soon.length)
            this._nt = this._later(20_000, () => this._nudge());
    }

    // ---- talking with Pi
    async _send(what) {
        // "quieter", "dark mode", "show terminal": at once, without Pi
        this._tried();
        const now = what.text && !what.window && !what.files && !this._ctx?.files && !this._ctx?.news ? this._desk.quick(what.text) : null;
        if (now) {
            this._close();
            this._idle();
            const t = await this._desk.run(now, this._w.desk).catch(e => `${e.message[0].toUpperCase()}${e.message.slice(1)}.`);
            this._quickAt = GLib.get_monotonic_time();
            if (this._pet && !Main.sessionMode.isLocked)
                this._say(t, {own: true, sec: 2.5});
            return;
        }
        const {win, reply, ...ctx} = this._ctx ?? {};
        this._from = win ?? null;
        what = {...ctx, ...what};
        if (reply && what.text !== this._w.nudge.moreAsk)
            what.text = `Reply: ${what.text}`;
        if (Object.values(LOCALES).some(l => l.quick.clipboard.test(what.text ?? '')) && !what.selection)
            what.clipboard = await new Promise(ok => St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_c, t) => ok((t ?? '').slice(0, 12_000))));
        this._close();
        this._pet.busy = true;
        this._pet.mood = 'look';
        this._pet.wake();
        try {
            const s = this._s;
            const r = await this._brain.say({...what, lang: s.get_string('lang'), snark: s.get_int('snark'), model: s.get_string(what.window || what.files ? 'fix-model' : 'chat-model'), chatModel: s.get_string('chat-model')});
            if (r?.fresh && this._pet) {
                // only a request for a new talk: answered at once, without Pi
                this._idle();
                this._lastUrl = undefined;
                this._pet.hello();
                this._say(pick(this._w.fresh), {chat: true, sec: 12});
            }
        } catch (x) {
            if (!this._pet)
                return;
            this._idle();
            this._pet.eyeroll();
            console.log(`archeon: ${x.message}`);
            this._offline(x.status);
        }
    }

    // Says what is missing: Pi itself, his plugin in it, or only a start
    _offline(status = 0) {
        const w = this._w, guide = [[w.howTo, () => this._guide(), true], [w.later, () => this._close()]];
        if (status === 403 || status === 404)
            this._say(w.noPlugin, {own: true, sec: 0, acts: guide});
        else if (status)
            this._say(w.failed, {own: true, sec: 8, acts: [[w.inPi, () => this._open(), true]]});
        else if (!piRoam())
            this._say(w.noPi, {own: true, sec: 0, acts: guide});
        else
            this._say(w.offline, {own: true, sec: 0, acts: [
                [w.startPi, () => {
                    this._run([piRoam(), 'start']);
                    this._brain.hurry();
                    this._say(w.starting, {own: true, sec: 6});
                }, true],
                [w.no, () => this._close()],
            ]});
        this._follow();
    }

    _guide() {
        this._open(GUIDE);
        this._close();
    }

    // Without a model he can't think. Only the person can sign in to one, and Pi's page may not know their browser yet, so
    // it is opened by a link that signs in here, on this computer, once.
    _noModel(text) {
        this._say(text, {own: true, sec: 0, acts: [[this._w.signIn, () => this._signIn(), true], [this._w.later, () => this._close()]]});
        this._follow();
    }

    _signIn() {
        this._close();
        try {
            const p = Gio.Subprocess.new([piRoam(), 'login', '--link'], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            p.communicate_utf8_async(null, null, (_p, r) => {
                let link;
                try {
                    link = /https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])[:/]\S+/.exec(p.communicate_utf8_finish(r)[1])?.[0];
                } catch {}
                this._open(link);
            });
        } catch (e) {
            console.log(`archeon: ${e.message}`);
            this._open();
        }
    }

    // The first time ever: who he is, and what he still lacks
    async _welcome() {
        const thinks = !this._brain.online || await this._brain.thinks();
        if (!this._pet)
            return;
        if (!this._free()) {
            this._later(3000, () => this._welcome());
            return;
        }
        const w = this._w, k = this._s.get_strv('talk')[0];
        this._pet.hello();
        this._s.set_boolean('welcomed', true);
        if (!thinks)
            this._noModel(w.welcomeNoModel);
        else if (this._brain.online)
            this._say(w.welcome(k ? this._keyName(k) : ''), {sec: 0, acts: [[w.mHelp, () => this._help(), true], [w.ok, () => this._close()]]});
        else if (piRoam() && readToken())
            this._say(w.welcome(k ? this._keyName(k) : ''), {sec: 12});
        else
            this._say(piRoam() ? w.noPlugin : w.welcomeNoPi, {sec: 0, acts: [[w.howTo, () => this._guide(), true], [w.later, () => this._close()]]});
    }

    // <Super>w: Super+W
    _keyName(k) {
        return k.replace(/<(\w+)>/g, (_m, n) => `${{Primary: 'Ctrl', Control: 'Ctrl'}[n] ?? n}+`).replace(/\w+$/, x => x.length === 1 ? x.toUpperCase() : x);
    }

    // What he can do, and with which connectors
    async _help() {
        const w = this._w, h = w.help, list = h.examples.map(x => `•  ${x}`).join('\n');
        let there = null, thinks = true;
        try {
            there = (await this._brain.connectors()).connectors ?? [];
            thinks = await this._brain.thinks();
        } catch {}
        if (!this._pet)
            return;
        if (Main.overview.visible)
            Main.overview.hide();
        this._quiet = this._pet.isDocked;
        if (!there) {
            this._say(h.noPi, {own: true, sec: 0, acts: [[w.howTo, () => this._guide(), true], [w.ok, () => this._close()]]});
            return;
        }
        if (!thinks) {
            this._noModel(h.noModel);
            return;
        }
        const on = there.filter(c => c.status === 'connected').map(c => c.name), some = on.length > 6 ? [...on.slice(0, 6), '…'] : on;
        this._say(`${h.text}\n${list}\n\n${some.length ? h.connected(some) : h.none}${tools() ? '' : `\n\n${w.noTools}`}`, {
            own: true, chat: true, sec: 45, url: this._lastUrl, acts: [[h.add, () => {
                this._close();
                this._prefs('connectors');
            }]],
        });
    }

    // The preferences run in another process, so the page to open travels in a setting
    _prefs(page = '') {
        this._s.set_string('prefs-page', page);
        this.openPreferences();
    }

    _run(argv) {
        try {
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            logError(e, 'archeon');
        }
    }

    _open(url) {
        Gio.AppInfo.launch_default_for_uri(url ?? `${piUrl()}/`, global.create_app_launch_context(0, -1));
    }

    _idle() {
        this._pet.busy = false;
        this._pet.mood = 'idle';
        this._letGo();
    }

    // Lets go of a window only once you finished talking, so that the bubble doesn't run away from where you look
    _letGo() {
        this._later(500, () => {
            if (this._pet && !this._bubble && !this._pet.busy)
                this._pet.release();
        });
    }

    // A small bubble with what he is doing right now. The X interrupts.
    _status(text) {
        if (this._ringing)
            return;
        if (!text || (this._pet.isDocked && !this._quiet))
            return;
        if (this._bubble?.status) {
            this._bubble.status.text = text;
            this._place();
            return;
        }
        if (this._bubble)
            return;
        const b = this._make(() => {
            this._close();
            this._idle();
            this._brain.stop().catch(e => console.log(`archeon: ${e.message}`));
        });
        const row = new St.BoxLayout({style_class: 'archeon-status', y_align: Clutter.ActorAlign.CENTER});
        b.dots = [];
        for (let i = 0; i < 3; i++) {
            const d = new St.Widget({style_class: 'archeon-dot', y_align: Clutter.ActorAlign.CENTER, opacity: 70});
            row.add_child(d);
            b.dots.push(d);
        }
        b.status = new St.Label({text, y_align: Clutter.ActorAlign.CENTER, style: 'padding-left: 6px;'});
        row.add_child(b.status);
        b.head.add_child(row);
        b.pin();
        this._place();
    }

    _event(e) {
        const p = this._pet;
        if (e.type === 'step') {
            if (p.busy && !this._asks.length && GLib.get_monotonic_time() - (this._heardAt ?? -1e9) > 1.8e6)
                this._status(['connector', 'app'].includes(e.step) && e.label ? this._w[e.step === 'app' ? 'stepIn' : 'stepAt'](String(e.label).slice(0, 30)) : this._w.steps[e.step] ?? this._w.steps.think);
        } else if (e.type === 'state') {
            if (e.working && !this._asks.length) {
                p.busy = true;
                if (p.mood !== 'work')
                    p.mood = 'work';
                p.wake();
                this._later(1400, () => p === this._pet && p.busy && p.mood === 'work' && this._status(this._w.steps.think));
            } else if (!e.working && !this._asks.length) {
                if (this._bubble?.status)
                    this._close();
                this._idle();
            }
            this._img.gicon = this._gi.on;
        } else if (e.type === 'answer') {
            if (e.nudge && !this._s.get_boolean('proactive'))
                return;
            if (e.nudge)
                this._quiet = false;
            this._idle();
            if (e.glad)
                p.cheer();
            this._lastUrl = e.url;
            const from = this._from;
            this._from = null;
            if (e.problem === 'model') {
                this._noModel(e.text);
                return;
            }
            if (e.copy)
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, e.copy);
            const copied = e.copy && from ? [[this._w.paste, () => this._paste(from), true]] : [];
            const long = e.text.length > 700;
            this._say(long ? `${e.text.slice(0, 680).replace(/\s+\S*$/, '')}…` : e.text, {
                note: e.copy ? this._w.copied : null,
                chat: true, url: e.url, acts: long ? [[this._w.whole, () => {
                    this._open(e.url);
                    this._close();
                }], ...copied] : copied,
            });
        } else if (e.type === 'news') {
            for (const m of Array.isArray(e.items) ? e.items : [])
                this._soon.push({e: {...m, kind: 'news', say: String(m.say ?? '')}, until: Date.now() + 6 * 3_600_000});
            this._nudge();
        } else if (e.type === 'ask') {
            if (!this._asks.some(a => a.request === e.request))
                this._asks.push(e);
            this._showAsk();
        } else if (e.type === 'settled') {
            // answered here, or in Pi: then the bubble that still shows it goes, and the next question comes up
            const shown = this._asking && this._asked === e.request;
            this._asks = this._asks.filter(a => a.request !== e.request);
            if (shown) {
                this._asking = false;
                this._close();
                // he goes on with whatever was said; the end of it comes as an event of its own
                p.mood = 'work';
                this._showAsk();
            }
        }
    }

    _showAsk(own = false) {
        const e = this._asks[0];
        if (!e)
            return;
        if (this._pet.isDocked && !this._quiet && !own) {
            this._wave();
            return;
        }
        this._quiet = this._pet.isDocked;
        this._pet.busy = true;
        this._pet.mood = 'wait';
        const w = this._w, reply = (allow, more = {}) => async () => {
            this._asks = this._asks.filter(a => a.request !== e.request);
            this._asking = false;
            this._close();
            this._pet.mood = allow ? 'work' : 'idle';
            if (!allow)
                this._pet.eyeroll();
            try {
                await this._brain.answer(e.request, allow, more);
            } catch (x) {
                console.log(`archeon: ${x.message}`);
                // 404: somebody was faster, in Pi
                if (x.status !== 404)
                    this._say(this._w.lost, {acts: [[this._w.inPi, () => this._open(e.url), true]]});
            }
            if (this._asks.length)
                this._showAsk();
        };
        // shell commands and paths as code; what goes out or into a connector as text to read in full
        const text = ['send', 'connector', 'event', 'app'].includes(e.kind), body = e.command ?? '', long = !text && body.length > 600;
        const wide = e.serious ? [] : e.always ? [[w.always, reply(true, {always: true})]] : [[w.allowAll, reply(true, {all: true})]];
        this._say(e.why || w.may, {
            own: true,
            letter: text ? body : null,
            sec: 0, code: long ? `${body.slice(0, 600)}…` : body,
            // a command that can't be seen whole is approved only in Pi
            acts: long ? [[w.whole, () => this._open(e.url), true], [w.no, reply(false)]] : e.kind === 'send' ? [[w.sendIt, reply(true), true], [w.dontSend, reply(false)]] : [[w.allow, reply(true), true], ...wide, [w.no, reply(false)]],
        });
        this._asking = true;
        this._asked = e.request;
        this._refuse = reply(false);
    }

    // ---- dropped on a window
    async _look(win) {
        const p = this._pet, blind = this._s.get_strv('blind-apps').map(x => x.toLowerCase());
        if (!this._s.get_boolean('see-windows') || blind.includes((win.get_wm_class() ?? '').toLowerCase())) {
            p.release();
            this._say(this._s.get_boolean('see-windows') ? this._w.blind : this._w.noSee, {sec: 5});
            return;
        }
        this._quiet = false;
        p.busy = true;
        p.mood = 'look';
        p.wide = 1;
        this._say(pick(this._w.look), {sec: 2});
        const what = {text: '', window: {title: win.get_title() ?? '', app: win.get_wm_class() ?? '', folders: await this._folders(win.get_pid())}};
        if (!this._pet)
            return;
        try {
            what.window.image = await this._shoot(win);
        } catch (e) {
            logError(e, 'archeon');
        }
        if (this._pet)
            this._send(what);
    }

    async _shoot(win) {
        const actor = win.get_compositor_private(), content = actor.paint_to_content(null), tex = content.get_texture();
        GLib.mkdir_with_parents(CACHE, 0o700);
        const file = Gio.File.new_for_path(GLib.build_filenamev([CACHE, `window-${Date.now()}.png`]));
        const out = file.create(Gio.FileCreateFlags.PRIVATE, null);
        await Shell.Screenshot.composite_to_stream(tex, 0, 0, tex.get_width(), tex.get_height(), 1, null, 0, 0, 1, out);
        out.close(null);
        return file.get_path();
    }

    // Folders the programs of this window work in (e.g. shells in a terminal)
    async _folders(pid) {
        const seen = new Set(), out = new Set(), file = (q, f) => Gio.File.new_for_path(`/proc/${q}/${f}`);
        const cwd = q => new Promise(ok => file(q, 'cwd').query_info_async('standard::symlink-target', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null, (f, r) => {
            try {
                ok(f.query_info_finish(r).get_symlink_target());
            } catch {
                ok(null);
            }
        }));
        const children = q => new Promise(ok => file(q, `task/${q}/children`).load_contents_async(null, (f, r) => {
            try {
                ok(new TextDecoder().decode(f.load_contents_finish(r)[1]).trim().split(/\s+/).map(Number));
            } catch {
                ok([]);
            }
        }));
        const walk = async (q, d) => {
            if (!q || seen.has(q) || seen.size > 60 || d > 4)
                return;
            seen.add(q);
            const at = await cwd(q);
            if (at)
                out.add(at);
            for (const c of await children(q))
                await walk(c, d + 1);
        };
        await walk(pid, 0);
        return [...out].slice(0, 6);
    }
}
