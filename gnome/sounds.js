// His sounds, through the shell's own player. It takes no volume, so each file is as loud as it should be (sounds/make.py),
// and the alert volume of the system rules over all of them.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

// At most this many in a second, and never closer together than this (ms); his own steps rarer, and evenly
const MOST = 5, GAP = 90, OWN_GAP = 290;
// Gvc.MixerStreamState
const RUNNING = 1;

export class Sounds {
    // still(): reasons of his own to be quiet; busy(): somebody else's sound is on; played(): one was just played
    constructor(settings, dir, {still, busy, played}) {
        this._s = settings;
        Object.assign(this, {_still: still, _busy: busy, _played: played, _last: {}, _times: [], _stop: new Gio.Cancellable()});
        const schema = Gio.SettingsSchemaSource.get_default();
        const get = id => schema.lookup(id, true) ? new Gio.Settings({schema_id: id}) : null;
        this._dnd = get('org.gnome.desktop.notifications');
        this._system = get('org.gnome.desktop.sound');
        this._files = {};
        try {
            const e = dir.get_child('sounds').enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            for (let i = e.next_file(null); i; i = e.next_file(null)) {
                const m = /^(.+)-\d+\.ogg$/.exec(i.get_name());
                if (m)
                    (this._files[m[1]] ??= []).push(e.get_child(i));
            }
            e.close(null);
        } catch (x) {
            console.log(`archeon: no sounds: ${x.message}`);
        }
    }

    // Somebody uses a microphone: a call, a meeting, a voice message. Programs that record what the speakers play don't count,
    // his own rhythm among them: no microphone runs then.
    _recording() {
        try {
            const c = Volume.getMixerControl();
            return c.get_source_outputs().length > 0 && c.get_sources().some(s => s.get_state() === RUNNING);
        } catch {
            return false;
        }
    }

    // Why nothing may be heard now, or null
    silent() {
        if (this._s.get_string('sounds') === 'off')
            return 'off';
        if (this._still() || Main.sessionMode.isLocked)
            return 'away';
        if (this._dnd && !this._dnd.get_boolean('show-banners') || this._system && !this._system.get_boolean('event-sounds'))
            return 'quiet';
        if (Main.layoutManager.monitors.some(m => m.inFullscreen))
            return 'fullscreen';
        return this._recording() ? 'recording' : null;
    }

    // touch: the person did this to him; otherwise it is something he does by himself, softly and only when nothing else plays
    play(name, touch = false) {
        const all = this._files[touch ? name : `soft-${name}`], now = GLib.get_monotonic_time() / 1000;
        if (!all || !touch && this._s.get_string('sounds') !== 'all')
            return false;
        this._times = this._times.filter(t => now - t < 1000);
        if (this._times.length >= MOST || now - (this._times.at(-1) ?? -1e9) < (touch ? GAP : OWN_GAP) || this.silent() || !touch && this._busy())
            return false;
        const fresh = all.filter(f => f !== this._last[name]), file = this._last[name] = (fresh.length ? fresh : all)[Math.random() * (fresh.length || all.length) | 0];
        this._times.push(now);
        try {
            global.display.get_sound_player().play_from_file(file, 'Archeon', this._stop);
        } catch (e) {
            console.log(`archeon: ${e.message}`);
            return false;
        }
        this._played();
        return true;
    }

    destroy() {
        this._stop.cancel();
    }
}
