// The first minutes with him: gnome.sh run "$(cat tests/bubbles.js)" in a session started with ARCHEON_FIRST=yes. Answers with
// what failed. The mock bridge changes its answers through POST _set, which A's own brain can send here.
const bad = [], opened = [], s = A.getSettings(), set = x => A._brain._call('../../_set', x).catch(() => {});
const check = (what, ok) => ok || bad.push(`${what}: ${text()} [${labels()}]`);
const text = () => A._bubble?.head.get_child_at_index(0)?.text ?? '(no bubble)';
const buttons = () => A._bubble?.get_children().find(c => c.style_class === 'archeon-actions')?.get_children() ?? [];
const labels = () => buttons().map(b => b.label).join(', '), press = i => buttons()[i].emit('clicked', 1), w = A._w;
A._open = url => opened.push(url);
A._pet.act = 0;
const program = `${GLib.get_home_dir()}/.local/bin/pi-roam`;
GLib.mkdir_with_parents(`${GLib.get_home_dir()}/.local/bin`, 0o700);
GLib.file_set_contents(program, '#!/bin/sh\necho "Open http://127.0.0.1:1/owner/#once"\necho "It works once."\n');
GLib.chmod(program, 0o755);
const models = [{id: 'a/b', name: 'B', provider: 'a'}];

await set({models: []});
A._close();
s.set_boolean('welcomed', false);
await A._welcome();
await sl(300);
check('first hello without a model', text() === w.welcomeNoModel && labels().startsWith(w.signIn));
press(0);
await sl(500);
check('it opens the way into Pi', opened.pop() === 'http://127.0.0.1:1/owner/#once');
await A._help();
await sl(300);
check('what can you do, without a model', text() === w.help.noModel);
A._close();
A._send({text: 'what is on my calendar'});
await sl(900);
check('a question without a model', labels().startsWith(w.signIn));
await set({models});
A._close();
await A._welcome();
await sl(300);
check('first hello', labels().startsWith(w.mHelp));
A._close();

// the reminder comes once, and never to somebody who has asked for something
s.set_boolean('tried', false);
check('the hint', A._hint() && text() === w.hint.text && s.get_boolean('tried'));
A._close();
s.set_boolean('tried', false);
await A._send({text: 'light mode'});
check('no hint after a first try', s.get_boolean('tried') && !A._hintAt);
A._close();

A._listen(false);
await sl(200);
check('no ears', A._bubble?.get_children().some(c => c.text === '~/.local/bin/archeon voice') && labels() === w.copy);
A._close();

// a question answered in Pi: the bubble goes, the next one comes
const ask = (request, why) => A._event({type: 'ask', request, kind: 'change', command: 'true', why, tool: 'bash', serious: false, url: ''});
ask('1', 'first');
ask('2', 'second');
await sl(200);
check('two questions', text() === 'first');
A._event({type: 'settled', request: '1'});
await sl(200);
check('the next question', text() === 'second');
A._event({type: 'settled', request: '2'});
await sl(200);
check('no question left', !A._bubble);

// white whatever the desktop is, unless somebody chose otherwise; high contrast comes on top of either
const looks = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}), contrast = new Gio.Settings({schema_id: 'org.gnome.desktop.a11y.interface'});
const classes = kind => {
    s.set_string('bubble', kind);
    A._say('x', {own: true, sec: 0});
    const c = A._bubble.wrap.style_class;
    A._close();
    return ['dark', 'contrast'].filter(k => c.includes(`archeon-${k}`)).join();
};
looks.set_string('color-scheme', 'prefer-dark');
await sl(300);
const seen = ['light', 'system', 'dark'].map(classes);
contrast.set_boolean('high-contrast', true);
looks.set_string('color-scheme', 'default');
await sl(300);
seen.push(...['light', 'system', 'dark'].map(classes));
contrast.set_boolean('high-contrast', false);
s.reset('bubble');
if (seen.join(' ') !== ' dark dark contrast contrast dark,contrast')
    bad.push(`colours of the bubble: ${seen.join(' | ')}`);
delete A._open;
return bad;
