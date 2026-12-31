// Doubles the pixels of the virtual monitor: a 1600x900 desktop, crisp enough for the camera to come close
for (let i = 0; i < 60 && Main.layoutManager._startingUp; i++)
    await sl(200);
if (Main.layoutManager._startingUp)
    return 'startup hangs';
const D = 'org.gnome.Mutter.DisplayConfig', P = '/org/gnome/Mutter/DisplayConfig';
const call = (m, a) => new Promise((ok, no) => Gio.DBus.session.call(D, P, D, m, a, null, 0, 20000, null, (b, r) => { try { ok(b.call_finish(r)); } catch (e) { no(e); } }));
const [serial, mons] = (await call('GetCurrentState', null)).recursiveUnpack();
await call('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, [[0, 0, global.stage.width / 1600, 0, true, [[mons[0][0][0], mons[0][1][0][0], {}]]]], {}]));
return 1;
