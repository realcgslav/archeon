// The bubble by keyboard, with less motion and in the overview: gnome.sh run "$(cat tests/keyboard.js)". Answers with what failed.
const bad = [], p = A._pet, answers = [], was = A._brain.answer.bind(A._brain), w = A._w;
const check = (what, ok) => ok || bad.push(`${what} [${who()}]`);
const who = () => {
    const f = global.stage.get_key_focus();
    return f?.label ?? f?.accessible_name ?? String(f);
};
const key = async (k, wait = 220) => {
    ptr.key(k, 1);
    ptr.key(k, 0);
    await sl(wait);
};
const ESC = 0xff1b, TAB = 0xff09, ENTER = 0xff0d, SUPER = 0xffeb;
const talk = async () => {
    ptr.key(SUPER, 1);
    ptr.key(0x77, 1);
    await sl(70);
    ptr.key(0x77, 0);
    ptr.key(SUPER, 0);
    await sl(450);
};
const ask = (request, why, more = {}) => A._event({type: 'ask', request, kind: 'change', command: 'true', why, tool: 'bash', serious: false, url: '', ...more});
const text = () => A._bubble?.head.get_child_at_index(0)?.text;
A._brain.answer = async (...a) => answers.push(a);
A._asks = [];
A._close();
p.undock();
p.act = 0;
await sl(1500);

// writing: Escape closes, Tab goes round
await talk();
check('Super+W opens the field', !!A._entry && Main.modalCount === 1);
const seen = [];
for (let i = 0; i < 6; i++) {
    await key(TAB);
    seen.push(who());
}
check(`Tab reaches the icons and the cross: ${seen}`, [w.mFresh, w.close, w.inPi].every(n => seen.includes(n)));
await key(ESC);
check('Escape closes it', !A._bubble && Main.modalCount === 0);

// a question: Super+W goes to it and never covers it
ask('q1', 'Restart it?');
await sl(250);
await talk();
check('Super+W goes to the question, onto No', text() === 'Restart it?' && who() === w.no);
await key(ESC);
check('Escape leaves it open and unanswered', text() === 'Restart it?' && !answers.length && Main.modalCount === 0);
await talk();
await key(ENTER);
check('Enter on No says no', answers.length === 1 && answers[0][0] === 'q1' && answers[0][1] === false);
answers.length = 0;
ask('q2', 'And now?');
await sl(250);
await talk();
await key(TAB);
await key(TAB);
check('Tab leads from No over the cross to Allow', who() === w.allow);
await key(ENTER);
check('Enter on Allow says yes', answers[0]?.[1] === true);
answers.length = 0;

// something else covers it for a while: its cross is no answer, and the question comes back
ask('q3', 'Third?');
await sl(250);
A._say('Something else', {own: true, sec: 0});
A._bubble.x_.emit('clicked', 1);
await sl(800);
check('the cross of another bubble answers nothing', !answers.length);
check('a covered question comes back', text() === 'Third?');
A._asks = [];
A._close();
p.busy = false;
p.mood = 'idle';

// a bubble with buttons alone gets a field, and keeps its buttons
A._say('Hello', {own: true, sec: 0, acts: [[w.ok, () => A._close(), true]]});
await talk();
check('a bubble with buttons gets a field', text() === 'Hello' && !!A._entry);
await key(ESC);

// less motion
const looks = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
looks.set_boolean('enable-animations', false);
await sl(400);
p.act = p.set;
p._load();
p.next = 0;
p.music = true;
const at = p.x;
p.hop(200, -400);
p.go(p.x + 200);
p.cheer();
p.nag = 1;
await sl(1500);
check('without animations he stays where he is', !p.moves && !p.play && !p.walk && !p.crouch && p.mode === 'stand' && p.x === at);
p.nag = 0;
// the good mood takes a while
await sl(4500);
check('and rests', !p.tl.is_playing());
p.music = false;
looks.set_boolean('enable-animations', true);
await sl(300);
check('and moves again afterwards', p.moves);

// nobody sees him in the overview
Main.overview.show();
await sl(900);
check('he stands still in the overview', !p.slow && !p.tl.is_playing());
Main.overview.hide();
await sl(900);
check('and goes on after it', !!p.slow || p.tl.is_playing());

// switched off while he waits for Pi: nothing may break
A._brain.fresh = () => new Promise(ok => GLib.timeout_add(0, 300, () => {
    ok({});
    return false;
}));
let threw = false;
A._fresh().catch(() => (threw = true));
const u = 'archeon@realcgslav.github.io';
await Main.extensionManager.disableExtension(u);
await sl(700);
check('switched off in the middle of a question to Pi', !threw);
await Main.extensionManager.enableExtension(u);
return bad;
