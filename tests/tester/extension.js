// Runs code sent over D-Bus inside the test shell. A: Archeon's body, shot(file), ptr: pointer and keys, sl(ms): wait
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const IFACE = '<node><interface name="t.T"><method name="E"><arg type="s" direction="in"/><arg type="s" direction="out"/></method></interface></node>';
const UUID = 'archeon@realcgslav.github.io';

export default class {
    enable() {
        const Code = Object.getPrototypeOf(async () => {}).constructor;
        this.d = Gio.DBusExportedObject.wrapJSObject(IFACE, {EAsync: async ([code], inv) => {
            let r;
            try {
                const body = Main.extensionManager.lookup(UUID)?.stateObj?.stateObjBody, wait = ms => new Promise(k => GLib.timeout_add(0, ms, () => {
                    k();
                    return false;
                }));
                r = JSON.stringify(await new Code('Main', 'Clutter', 'Shell', 'Gio', 'GLib', 'A', 'shot', 'ptr', 'sl', code)(Main, Clutter, Shell, Gio, GLib, body, this.shot, this.ptr(), wait)) ?? 'null';
            } catch (e) {
                r = `ERR ${e}\n${e.stack}`;
            }
            inv.return_value(new GLib.Variant('(s)', [r]));
        }});
        this.d.export(Gio.DBus.session, '/t');
        Gio.DBus.session.own_name('t.T', 0, null, null);
    }

    ptr() {
        const s = global.stage.context.get_backend().get_default_seat(), now = () => GLib.get_monotonic_time();
        this.v ??= s.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        this.k ??= s.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        return {
            to: (x, y) => this.v.notify_absolute_motion(now(), x, y),
            down: (b = 1) => this.v.notify_button(now(), b, 1),
            up: (b = 1) => this.v.notify_button(now(), b, 0),
            key: (c, state) => this.k.notify_keyval(now(), c, state),
        };
    }

    async shot(f) {
        const o = Gio.File.new_for_path(f).replace(null, false, 0, null);
        await new Shell.Screenshot().screenshot(false, o);
        o.close(null);
        return f;
    }

    disable() {}
}
