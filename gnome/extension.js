import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Archeon} from './main.js';

export default class extends Extension {
    enable() {
        // Only for those who change him: dev.js loads his code anew each time he is switched on. See CONTRIBUTING.md
        if (this._changing()) {
            this._wanted = true;
            import(this.dir.get_child('dev.js').get_uri()).then(({load}) => load(this.dir)).then(A => this._wanted && this._start(A)).catch(e => logError(e, 'archeon'));
            return;
        }
        this._start(Archeon);
    }

    // ARCHEON_DEV in the shell's environment, or a file .dev in the checkout this extension is a link to
    _changing() {
        if (!this.dir.get_child('dev.js').query_exists(null))
            return false;
        const link = this.dir.query_info('standard::symlink-target', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null).get_symlink_target();
        return !!GLib.getenv('ARCHEON_DEV') || !!link && Gio.File.new_for_path(link).get_parent().get_child('.dev').query_exists(null);
    }

    _start(Body) {
        this._body = new Body(this);
        try {
            this._body.enable();
        } catch (e) {
            // half an Archeon would leave his shortcuts and icon behind
            this.disable();
            throw e;
        }
        this.stateObjBody = this._body;
    }

    disable() {
        this._wanted = false;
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
