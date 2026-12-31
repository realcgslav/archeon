// What is heard and when: gnome.sh run "$(cat tests/sounds.js)" in a session started with ARCHEON_AUDIO=yes. Answers with what failed.
const S = A._sounds, s = A.getSettings(), p = A._pet, bad = [], heard = [], real = S.play.bind(S), was = s.get_string('sounds');
const check = (what, ok) => ok || bad.push(`${what}: ${heard.join(' ')}`);
const mode = x => s.set_string('sounds', x), clear = () => heard.splice(0);
const only = () => heard.every(n => !n.startsWith('soft-'));
S.play = (name, touch) => {
    const ok = real(name, touch);
    if (ok)
        heard.push((touch ? '' : 'soft-') + name);
    return ok;
};
const drag = async (dx, dy, n) => {
    const x = p.x, y = p.y;
    ptr.to(x, y);
    await sl(80);
    ptr.down();
    await sl(40);
    for (let i = 1; i <= n; i++) {
        ptr.to(x + dx * i / n, y + dy * i / n);
        await sl(16);
    }
    ptr.up();
};
A._close();
p.undock();
p.act = 0;
mode('touch');
await sl(1500);
clear();
await drag(-400, -400, 6);
await sl(6000);
check('thrown', heard[0] === 'whoosh' && heard.some(n => n === 'thud' || n === 'land') && only());
A._close();
clear();
p._stop();
p.go(p.x + 200);
await sl(2500);
check('own walk while set to touch', !heard.length);
A._write();
await sl(300);
check('bubble', heard.join() === 'pop');
A._close();
clear();
p.eat();
await sl(2500);
check('fed', heard.join() === 'munch,gulp');
clear();
mode('all');
await sl(300);
p._stop();
p.go(p.x - 200);
await sl(2500);
check('own walk while set to all', heard.includes('soft-step'));
clear();
let n = 0;
for (let i = 0; i < 55; i++) {
    n += real('pop', true);
    await sl(16);
}
check(`${n} in a second`, n > 0 && n <= 5);
await sl(1100);
const dnd = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
dnd.set_boolean('show-banners', false);
check('Do Not Disturb', !real('pop', true));
dnd.set_boolean('show-banners', true);
const m = p.monitor();
Object.defineProperty(m, 'inFullscreen', {value: true, configurable: true});
check('full screen', !real('pop', true));
delete m.inFullscreen;
mode('off');
check('off', !real('pop', true));
mode('touch');
check('and back again', real('pop', true));
mode(was);
delete S.play;
return bad;
