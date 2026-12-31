// Where Pi is and how to speak to it. Used by the shell and by the preferences, so nothing from the shell in here.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

// How the archeon command is called in a terminal, where ~/.local/bin is often not in the PATH
export const COMMAND = '~/.local/bin/archeon';
export const GUIDE = 'https://github.com/realcgslav/archeon#install';
const file = (...p) => GLib.build_filenamev([GLib.get_user_config_dir(), 'archeon', ...p]);
const fromDisk = f => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(f)[1]);
    } catch {
        return '';
    }
};
// Pi's plugin and install.sh may write these at any time. The shell, which asks for them again and again and must never wait
// for a disk, watches the folder and keeps what it read until something in there changes; the preferences just read.
let kept = null, watch = null;
const read = f => kept ? kept[f] ??= fromDisk(f) : fromDisk(f);
export const follow = on => {
    watch?.cancel();
    watch = kept = null;
    if (!on)
        return;
    GLib.mkdir_with_parents(file(), 0o700);
    watch = Gio.File.new_for_path(file()).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
    watch.connect('changed', () => (kept = {}));
    kept = {};
};

export const readToken = () => read(file('token')).trim();
const config = () => {
    try {
        return JSON.parse(read(file('config.json'))) ?? {};
    } catch {
        return {};
    }
};
export const piUrl = () => {
    const {url} = config();
    return (typeof url === 'string' && /^https?:\/\/[^\s/]/.test(url) ? url : 'http://127.0.0.1:8799').replace(/\/+$/, '');
};

const exe = f => GLib.file_test(f, GLib.FileTest.IS_EXECUTABLE) && !GLib.file_test(f, GLib.FileTest.IS_DIR);
const home = f => GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', f]);
// The shell's PATH often lacks ~/.local/bin
const program = f => exe(home(f)) ? home(f) : GLib.find_program_in_path(f);
export const piRoam = () => program('pi-roam');
export const tools = () => {
    const {home: at} = config(), own = typeof at === 'string' && at ? GLib.build_filenamev([at, 'bin', 'archeon']) : '';
    return own && exe(own) ? own : program('archeon');
};

// Fails with `status`: 0 when nobody answers, otherwise what came back
export const call = (http, path, body = null, stop = null) => {
    const m = Soup.Message.new(body ? 'POST' : 'GET', `${piUrl()}/x/realcgslav.archeon/${path}`);
    m.request_headers.append('Authorization', `Bearer ${readToken()}`);
    if (body)
        m.set_request_body_from_bytes('application/json', new GLib.Bytes(new TextEncoder().encode(JSON.stringify(body))));
    return new Promise((ok, bad) => http.send_and_read_async(m, GLib.PRIORITY_DEFAULT, stop, (s, r) => {
        try {
            const t = new TextDecoder().decode(s.send_and_read_finish(r).get_data() ?? new Uint8Array());
            if (m.status_code !== 200) {
                // the plugin's refusals say why
                let said;
                try {
                    said = JSON.parse(t).error;
                } catch {}
                throw Object.assign(new Error(said ?? `Pi answered ${m.status_code}`), {status: m.status_code, said});
            }
            ok(JSON.parse(t));
        } catch (e) {
            bad(e);
        }
    }));
};
