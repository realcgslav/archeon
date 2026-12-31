// Where Pi is and how to speak to it. Used by the shell and by the preferences, so nothing from the shell in here.
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

export const GUIDE = 'https://github.com/realcgslav/archeon#install';
const file = (...p) => GLib.build_filenamev([GLib.get_user_config_dir(), 'archeon', ...p]);
const read = f => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(f)[1]);
    } catch {
        return '';
    }
};

// Read each time: Pi's plugin and install.sh may write these after the shell has started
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
            if (m.status_code !== 200)
                throw Object.assign(new Error(`Pi answered ${m.status_code}`), {status: m.status_code});
            ok(JSON.parse(t));
        } catch (e) {
            bad(e);
        }
    }));
};
