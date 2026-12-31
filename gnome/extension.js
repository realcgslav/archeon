import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

// GNOME keeps code it has loaded until you log out. So the real code is copied under a new name and loaded from there:
// after a change it is enough to turn the extension off and on.
const FILES = ['main.js', 'pet.js', 'brain.js', 'hands.js', 'pi.js', 'shader.js', 'sounds.js'];

const drop = dir => {
    const e = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    for (let i = e.next_file(null); i; i = e.next_file(null))
        i.get_file_type() === Gio.FileType.DIRECTORY ? drop(e.get_child(i)) : e.get_child(i).delete(null);
    e.close(null);
    dir.delete(null);
};

export default class extends Extension {
    enable() {
        this._on = true;
        this._load().catch(e => logError(e, 'archeon'));
    }

    async _load() {
        const base = GLib.build_filenamev([GLib.get_user_cache_dir(), 'archeon', 'code']);
        const files = [...FILES], l = this.dir.get_child('locale').enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        for (let i = l.next_file(null); i; i = l.next_file(null)) {
            if (i.get_name().endsWith('.js'))
                files.push(`locale/${i.get_name()}`);
        }
        l.close(null);
        files.sort();
        const sum = new GLib.Checksum(GLib.ChecksumType.SHA256);
        const code = files.map(f => GLib.file_get_contents(this.dir.resolve_relative_path(f).get_path())[1]);
        code.forEach((c, i) => {
            sum.update(files[i]);
            sum.update(c);
        });
        const name = sum.get_string().slice(0, 16), run = GLib.build_filenamev([base, name]);
        GLib.mkdir_with_parents(GLib.build_filenamev([run, 'locale']), 0o700);
        files.forEach((f, i) => GLib.file_set_contents(GLib.build_filenamev([run, f]), code[i]));
        const {Archeon} = await import(Gio.File.new_for_path(GLib.build_filenamev([run, 'main.js'])).get_uri());
        this._tidy(base, name);
        if (!this._on || this._body)
            return;
        this._body = new Archeon(this);
        try {
            this._body.enable();
        } catch (e) {
            // half an Archeon would leave his shortcuts and icon behind
            this.disable();
            throw e;
        }
        this.stateObjBody = this._body;
    }

    // Copies of older versions
    _tidy(base, name) {
        try {
            const e = Gio.File.new_for_path(base).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            for (let i = e.next_file(null); i; i = e.next_file(null)) {
                if (i.get_name() !== name)
                    drop(e.get_child(i));
            }
            e.close(null);
        } catch (e) {
            console.log(`archeon: ${e.message}`);
        }
    }

    disable() {
        this._on = false;
        const body = this._body;
        this._body = null;
        this.stateObjBody = null;
        try {
            body?.disable();
        } catch (e) {
            logError(e, 'archeon');
        }
    }
}
