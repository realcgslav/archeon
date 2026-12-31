// The pictures of the README, staged in a running test GNOME: pictures.sh puts `const NAME=…` before this file.
// Everything on them is the extension itself; only what Pi would answer comes from here. Answers the crop [x, y, width].
const St = (await import('gi://St')).default, p = A._pet, now = () => GLib.get_monotonic_time() / 1000, D = GLib.get_user_cache_dir(), H = GLib.get_home_dir();
const until = async (f, ms = 15000) => { for (const e = now() + ms; now() < e; await sl(15)) { const v = f(); if (v) return v; } throw new Error(`waited in vain for ${f}`); };
const wins = () => global.get_window_actors().map(a => a.meta_window).filter(w => !w.skip_taskbar);
const push = e => A._brain._call('_push', e);
const say = (text, glad) => push({type: 'answer', text, glad, url: 'http://127.0.0.1/'});
// size is his height on the desktop; the shader draws him sharp at any
const big = n => { p.look.size = n; p.body.set_size(n * 1.5 / .9, n * 1.5 / .9); };
const open = async (id, command, x, y, w, h) => {
    let win = wins().find(q => q.get_wm_class() === id);
    if (!win) { GLib.spawn_command_line_async(command); win = await until(() => wins().find(q => q.get_wm_class() === id), 30000); await sl(1500); }
    win.unminimize();
    Main.activateWindow(win);
    // a new window may still be growing to the size it had last time
    for (let i = 0; i < 12; i++) {
        if (win.is_maximized()) win.unmaximize();
        win.move_resize_frame(false, x, y, w, h);
        await sl(400);
        const r = win.get_frame_rect();
        if (i > 1 && Math.abs(r.x - x) + Math.abs(r.y - y) < 3 && r.width < w + 60) break;
    }
    await sl(500);
    return win;
};
const type = async text => { for (const c of text) { ptr.key(c === '\n' ? 0xff0d : c.codePointAt(0), 1); await sl(12); ptr.key(c === '\n' ? 0xff0d : c.codePointAt(0), 0); await sl(12); } };
// Puts him on the ground or on a ledge at height y and lets the landing settle
const stand = async (x, y = p.bounds().b) => {
    p._stop(); p.sulks = false;
    if (y < p.bounds().b) { const w = {}; p.windows = () => [{w, a: null, x: x - 200, y, W: 400, H: 60}]; }
    Object.assign(p, {x, y: y - p.r * 1.03 - 2, vx: 0, vy: 0, ang: 0, av: 0, mode: 'air', on: null, walk: null, crouch: null, tumble: false, flip: null, oops: null, ouch: 0, dizzy: 0, busy: false, mood: 'idle', happy: 0, humor: 0, next: 99, blink: 99, music: false});
    await sl(700);
    // a window that went away under him a moment ago would leave him sitting there, hurt
    p.oops = null; p.ouch = p.dizzy = 0;
    await sl(1000);
    p.wake(); p.walk = null;
};
const hold = pose => p._start((function* () { for (;;) { p.pose = pose; yield; } })());
const look = (x, y) => (p.glance = [x, y, p.T + 60]);
const snap = async (pointer = false) => {
    // GNOME has things to say of its own ('Screen Lock disabled'); none of them belongs in a picture
    Main.messageTray.getSources().forEach(q => q.destroy());
    await until(() => !Main.messageTray._banner, 6000);
    await until(() => p.Y.bl < 0); // not in the middle of a blink
    p._tick = () => {};
    await sl(60);
    const o = Gio.File.new_for_path(`${D}/${NAME}.png`).replace(null, false, 0, null);
    await new Shell.Screenshot().screenshot(pointer, o);
    o.close(null);
    delete p._tick;
    p.last = GLib.get_monotonic_time();
};
const terminal = async () => {
    const w = await open('org.gnome.Console', `kgx --working-directory=${H}/moonbun`, 470, 560, 600, 320);
    await type('clear\npython oven.py 2>&1 | tail -1\n');
    await sl(1200);
    return w;
};
// one thing in front of the wallpaper and behind him
const back = w => { A._layer.insert_child_below(w, p.root); return w; };
const words = (text, x, y, size, weight, colour = '#fdfcf9', more = '') => back(new St.Label({text, x, y, style: `font-family:'Adwaita Sans';font-size:${size}px;font-weight:${weight};color:${colour};${more}`}));
// He is drawn over everything; a shadow and some blades of grass in front of his feet put him on the hill
const grass = async (x, y, wide) => {
    const Cairo = (await import('cairo')).default, shade = back(new St.DrawingArea({x: x - wide, y: y - 40, width: wide * 2, height: 80}));
    shade.connect('repaint', a => {
        const c = a.get_context(), g = new Cairo.RadialGradient(0, 0, 0, 0, 0, wide * .82);
        g.addColorStopRGBA(0, 0, .04, .02, .75); g.addColorStopRGBA(.6, 0, .04, .02, .45); g.addColorStopRGBA(1, 0, .04, .02, 0);
        c.translate(wide, 40); c.scale(1, .24); c.setSource(g); c.arc(0, 0, wide * .85, 0, 7); c.fill(); c.$dispose();
    });
    const front = new St.DrawingArea({x: x - wide, y: y - 40, width: wide * 2, height: 70});
    front.connect('repaint', a => {
        const c = a.get_context();
        let n = 5; const r = () => (n = n * 16807 % 2147483647) / 2147483647;
        c.setLineCap(Cairo.LineCap.ROUND);
        for (let i = 0; i < wide * 3; i++) {
            const q = r() * 2 - 1, X = wide + q * wide * .8, Y = 41 + r() * 12, h = (5 + r() * 13) * (1 - .5 * q * q), l = (r() - .4) * 9, d = r();
            c.setSourceRGBA(.03 + .10 * d, .14 + .20 * d, .06 + .05 * d, .95 * (1 - Math.abs(q) ** 4));
            c.setLineWidth(.9 + r() * .8); c.moveTo(X, Y); c.curveTo(X, Y - h * .5, X + l * .3, Y - h * .8, X + l, Y - h); c.stroke();
        }
        c.$dispose();
    });
    A._layer.insert_child_above(front, p.root);
    return [shade, front];
};
const SCENES = {
    async dropped() {
        big(98); await terminal(); await stand(720, 560); look(.3, .9);
        await say("Line 13. You put 220 in quotes.\nThat's not a temperature, that's a poem."); await sl(900);
        await snap(); return [472, 300, 530];
    },
    async permission() {
        big(98); await terminal(); await stand(720, 560); look(-.1, -1);
        await push({type: 'ask', kind: 'change', tool: 'bash', serious: false, why: 'Fix the croissant temperature in oven.py', command: "sed -i 's/\"220\"/220/' oven.py"}); await sl(900);
        await snap(); return [472, 300, 530];
    },
    async mail() {
        big(92); await stand(1262, 886); look(-.1, -1);
        await push({type: 'ask', kind: 'send', tool: 'mcp__gmail__send_email', serious: true, why: "Gmail: send email? This can't be undone.", command: 'To: mia@moonbun.example\nSubject: The oven\n\nFixed. We open at nine.\nThe goose is on the till.'}); await sl(900);
        await snap(); return [1006, 540, 536];
    },
    async voice() {
        big(118);
        await open('org.gnome.TextEditor', `gnome-text-editor ${H}/Documents/notes.md`, 1030, 470, 370, 230);
        await stand(1290, 880); look(-.2, -.6);
        GLib.file_set_contents(`${D}/hear.txt`, 'Buns out in twenty minutes.');
        ptr.key(0xffeb, 1); await sl(40); ptr.key(0x77, 1); await sl(1300); ptr.key(0x77, 0); ptr.key(0xffeb, 0);
        await until(() => A._bubble && !A._ear); await sl(700);
        await snap(); return [1030, 578, 480];
    },
    // the real thing: the archeon command presses the buttons, he runs over to them
    async apps() {
        big(104);
        await open('org.gnome.Calculator', 'gnome-calculator', 830, 260, 380, 616);
        await open('org.gnome.TextEditor', `gnome-text-editor ${H}/Documents/notes.md`, 1222, 560, 370, 300);
        await stand(1330); ptr.key(0xffe3, 1); ptr.key(0xff57, 1); ptr.key(0xff57, 0); ptr.key(0xffe3, 0);
        const poke = p.poke.bind(p); let at = 0;
        p.poke = (x, y) => { const s = poke(x, y); at = now() + s * 1000; return s; };
        const typing = type('bake 42 buns, not 41');
        try {
            for (const k of ['6', '×', '7', '=']) { at = 0; GLib.spawn_command_line_async(`python3 '${REPO}/tools/app' press calculator ${k}`); await until(() => at, 20000); await sl(Math.max(0, at - now()) + (k === '=' ? 650 : 700)); }
        } finally { delete p.poke; }
        await typing; await snap(); return [958, 510, 576];
    },
    async dance() {
        big(210); await stand(1240, 884);
        const B = 60000 / 118, t0 = now(), keep = Math.random; Math.random = () => .5 / 7;
        p.music = true; p.heard = true; p.next = 99;
        const beat = () => p.beat({bpm: 118, conf: .95, at: (t0 + Math.floor((now() - t0) / B) * B) / 1000, loud: .8});
        beat(); p.lastPlay = '_groove'; p._start(p._groove());
        for (let i = 1; i < 9; i++) { await sl(Math.max(0, t0 + i * B + 5 - now())); beat(); }
        await sl(100); Math.random = keep;
        await snap(); p.music = false; p.beat(null); return [1010, 528, 558];
    },
    async tickle() {
        big(160); A._w.tickle = ["Hahaha, stop it!\nNo, don't stop."]; await stand(1270, 860);
        const rub = async (ms, enough = () => false) => { for (const t0 = now(); now() - t0 < ms && !enough(); await sl(12)) { const a = now() / 1000 * 18; ptr.to(p.x + Math.cos(a) * 30, p.y + 28 + Math.sin(a) * 18); } };
        await rub(5000, () => A._bubble); await rub(900); ptr.to(p.x + 18, p.y + 24); await sl(60);
        await snap(true); return [1035, 586, 462];
    },
    async climb() {
        big(210); await stand(1130);
        const keep = Math.random; Math.random = () => .5;
        p._start(p._climb()); await until(() => p.mode === 'wall', 6000); await sl(900); Math.random = keep;
        await snap(); return [Math.round(p.x) - 230, Math.min(520, Math.round(p.y) - 160), 570];
    },
    async settings() {
        big(100);
        await A._brain._call('_set', {watchers: [{name: 'gmail', connector: 'Gmail'}], connectors: [['Notion', 'signIn', 0, 'global'], ['Gmail', 'connected', 14, 'global'], ['GitHub', 'connected', 41, 'global'], ['Linear', 'connected', 23, 'global'], ['Home Assistant', 'connected', 31, 'global']].map(([name, status, tools, where]) => ({name, status, tools, where}))});
        A._s.set_string('prefs-page', 'connectors');
        await open('org.gnome.Shell.Extensions', 'gnome-extensions prefs archeon@realcgslav.github.io', 540, 430, 440, 354); await sl(1000);
        A._s.set_string('prefs-page', 'connectors'); await sl(1200); // once more, now that somebody listens
        GLib.spawn_command_line_async(`python3 '${REPO}/tools/app' scroll Archeon bottom`); await sl(2500);
        await stand(870, 430); look(-.3, 1);
        await snap(); return [510, 326, 500];
    },
    // for social networks: 1280x640, on the hill with the lit hut
    async social() {
        big(286); await stand(1282, 824);
        const all = [...await grass(1282, 836, 170), back(new St.Widget({x: 712, y: 456, width: 440, height: 400, style: 'background-gradient-direction:horizontal;background-gradient-start:rgba(5,14,8,.72);background-gradient-end:rgba(5,14,8,0)'})),
            words('Archeon', 750, 552, 84, 800, '#fdfcf9', 'letter-spacing:-3.4px;'), words('A sarcastic little bastard\nfor your GNOME desktop', 750, 658, 29, 600, '#fdfcf9', 'letter-spacing:-.5px;')];
        hold({grim: 1, hands: [[.36, -.20], [.36, -.24]]}); look(-.9, .1); await sl(900);
        await snap(); all.forEach(a => a.destroy()); return [712, 456, 800, 1280, 640];
    },
    // in front of the film: he stands on his own name
    async poster() {
        big(230); await stand(997, 449);
        const all = [words('Archeon', 0, 340, 236, 800, '#fdfcf9', 'letter-spacing:-10px;'), words('A sarcastic little bastard for your GNOME desktop', 0, 612, 40, 600, '#fdfcf9', 'letter-spacing:-.8px;')];
        for (const l of all) l.x = 800 - l.get_preferred_width(-1)[1] / 2;
        const Cairo = (await import('cairo')).default, play = back(new St.DrawingArea({x: 760, y: 716, width: 80, height: 80}));
        play.connect('repaint', a => { const c = a.get_context(); c.setSourceRGBA(.992, .988, .976, 1); c.setLineJoin(Cairo.LineJoin.ROUND); c.setLineWidth(9); c.moveTo(24, 14); c.lineTo(64, 40); c.lineTo(24, 66); c.closePath(); c.strokePreserve(); c.fill(); c.$dispose(); });
        all.push(play);
        look(0, .2); p.hello(); Main.layoutManager.panelBox.opacity = 0; await sl(700);
        await snap(); Main.layoutManager.panelBox.opacity = 255; all.forEach(a => a.destroy()); return [0, 0, 1600, 1600, 900];
    },
};
ptr.to(100, 120);
await A._brain._call('fresh', {}).catch(() => {});
A._night = new Date(Date.now() - 6 * 3_600_000).toDateString(); // late at night he has other things to say
A._asks = []; A._asking = false; A._close(); A._idle?.();
delete p.windows; delete p._tick; p.act = 0;
for (const w of wins()) w.get_wm_class() === 'org.gnome.Shell.Extensions' ? w.delete(global.get_current_time()) : w.minimize();
await sl(500);
return SCENES[NAME]();
