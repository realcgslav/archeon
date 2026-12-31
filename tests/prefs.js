// The preferences open on the page that was asked for, each time: gnome.sh run "$(cat tests/prefs.js)". Answers with what failed.
// The page is told by the picture: every page looks different, and the same one twice looks the same.
const bad = [], u = GLib.get_user_cache_dir(), s = A.getSettings();
const win = () => global.get_window_actors().map(a => a.meta_window).find(w => /xtension/.test(w.get_wm_class()));
const print = async page => {
    A._prefs(page);
    for (let i = 0; i < 40 && !win(); i++)
        await sl(150);
    const w = win();
    if (!w)
        return 'no window';
    Main.activateWindow(w);
    w.move_resize_frame(true, 0, 40, 800, 700);
    await sl(1800);
    ptr.to(1200, 780);
    await sl(300);
    const f = Gio.File.new_for_path(await shot(`${u}/page.png`)), left = s.get_string('prefs-page');
    if (left)
        bad.push(`${page} was asked for and nobody took it`);
    // the clock at the top is not part of it
    const P = (await import('gi://GdkPixbuf')).default, b = P.Pixbuf.new_from_file(f.get_path()).new_subpixbuf(0, 60, 800, 600);
    const sum = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, b.copy().read_pixel_bytes());
    w.delete(global.get_current_time());
    for (let i = 0; i < 40 && win(); i++)
        await sl(100);
    // as long as a person takes: the process that showed the window lives on for a while, and with it what the window left
    await sl(1500);
    return sum;
};
A._pet.dock();
const first = await print('look'), again = [];
for (let i = 0; i < 3; i++)
    again.push(await print('connectors'));
if (again.some(x => x !== again[0] || x === first))
    bad.push(`Connectors three times in a row: ${again.map(x => x.slice(0, 6))}, Body: ${first.slice(0, 6)}`);
return bad;
