import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {CODE, DECL} from './shader.js';

const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const IR = {honey: [.95, .50, .10], ice: [.25, .62, .95], moss: [.35, .72, .30], heather: [.68, .38, .88]};
const GR = 2300;
const FIT = 1.5 / .9;
// Drawing units per radius: the body has a radius of about 0.8 units
const UNIT = 2 * FIT / 3;
const RUB = 1; // seconds of belly rubbing before he starts to enjoy it
const LEG = .13;
// The longest an arm gets, shoulder to tip, in drawing units
const ARM = .34;
const TAU = Math.PI * 2;
// Grip while climbing and on the bar: for GRIP of a cycle the paw holds a fixed point, then it moves on to the next
const GRIP = .6;
const PULL = .34;
const REACH = .26;
// Where a paw is in its cycle: [offset from the middle, how far it is lifted off]
const step = (phase, len) => {
    const p = (phase % 1 + 1) % 1;
    if (p < GRIP)
        return [len * (.5 - p / GRIP), 0];
    const q = (p - GRIP) / (1 - GRIP), z = q * q * (3 - 2 * q);
    return [len * (z - .5), Math.sin(q * Math.PI)];
};
// Length of a step in drawing units
const STRIDE = .34;
// Dance moves. q: beats since the move began, n: which one, f: fraction of a beat, hit: 1 on the beat and quickly fading,
// up: highest between beats, sw: sway from left to right, at its extreme on the beat
export const MOVES = [
    // swaying
    Object.assign(({sw, hit}) => ({lean: sw * .10, comp: .06 * hit, shut: 1, hands: [[.86, -.24 + .12 * sw], [.86, -.24 - .12 * sw]]}), {calm: 1}),
    Object.assign(({q, sw}) => ({away: Math.sin(q * Math.PI / 2) * .3, lean: sw * .06, hands: [[.90, -.08 + .14 * Math.sin(q * Math.PI)], [.90, -.08 - .14 * Math.sin(q * Math.PI)]]}), {calm: 1}),
    // pumps the paws in turn
    Object.assign(({n, up, hit, sw}) => ({lean: sw * .17, bob: up * .10, comp: .26 * hit, hands: [[.93, n % 2 ? -.30 : .40], [.93, n % 2 ? .40 : -.30]], feet: [[0, n % 2 ? .13 * up : 0, -.2 * up], [0, n % 2 ? 0 : .13 * up, .2 * up]]}), {flip: 1}),
    // jumps with paws in the air
    Object.assign(({n, up, hit}) => ({bob: up * .42, comp: .42 * hit, mouth: .35 * up, lean: (n % 4 - 1.5) * .05, hands: [[.93, .30 + .16 * up], [.93, .30 + .16 * up]], feet: [[-.04 * up, 0, -.4 * up], [.04 * up, 0, .4 * up]]}), {flip: 1}),
    // twist: down and up
    ({q, sw}) => ({away: sw * .62, comp: .10 + .42 * (.5 - .5 * Math.cos(q * Math.PI / 4)), lean: -sw * .07, hands: [[.90, -.02 + .20 * sw], [.90, -.02 - .20 * sw]], feet: [[.03 * sw, 0, sw * .3], [.03 * sw, 0, sw * .3]]}),
    // step to the side and close
    Object.assign(({n, q, up, hit, sw}) => ({lean: Math.cos(q / 8 * TAU) * .16, bob: up * .13, comp: .20 * hit, hands: [[.94, .10 + .26 * sw], [.94, .10 - .26 * sw]], feet: [[n % 2 ? -.10 * up : 0, n % 2 ? .15 * up : 0, 0], [n % 2 ? 0 : .10 * up, n % 2 ? 0 : .15 * up, 0]]}), {wide: 1, flip: 1}),
    // a two-beat pirouette and a pose
    ({q, up, hit}) => {
        const p = q % 4, z = cl(p / 2, 0, 1), d = q % 8 < 4 ? 1 : -1;
        return p < 2 ? {turn: d * TAU * z * z * (3 - 2 * z), bob: .10 * Math.sin(z * Math.PI), hands: [[.95, .06], [.95, .06]]}
            : {lean: -d * .16, comp: .24 * hit, bob: .06 * up, hands: d > 0 ? [[.62, -.40], [.93, .44]] : [[.93, .44], [.62, -.40]]};
    },
    // saturday night fever
    ({q, hit}) => {
        const g = Math.floor(q / 2) % 2, k = q % 2 < 1, a = [.93, k ? .46 : -.22], b = [.62, -.40];
        return {lean: (g ? 1 : -1) * (k ? -.17 : .12), comp: .24 * hit, away: (g ? 1 : -1) * .25, hands: g ? [b, a] : [a, b]};
    },
    // headbanging
    ({hit, up, sw}) => ({smile: 0, shut: 1, nod: -.62 * hit + .16, comp: .30 * hit, bob: .05 * up, lean: sw * .06, mouth: .45 * up, hands: [[.94, .24 + .14 * up], [.94, .24 + .14 * up]]}),
    // sits and kicks his legs
    ({n, up, hit, sw}) => ({sit: 1, lean: sw * .13, bob: up * .05, comp: .10 * hit, mouth: .25 * up, hands: [[.94, .12 + .28 * sw], [.94, .12 - .28 * sw]], feet: [[0, n % 2 ? .16 * up : 0, 0], [0, n % 2 ? 0 : .16 * up, 0]]}),
];
const SOUND = {vx: 0, vy: 0, ang: 0, av: 0, sq: 0, sv: 0, sa: 0, cx: 0, cy: 0, yaw: 0, pit: 0, comp: 0, cv: 0, leg: 1, sit: 0, pace: 0, step: 0, barX: 0, barP: 0, barV: 0, ear: 0, wide: 0, happy: 0, touch: 0};
// A limb with a broken number would stay invisible for ever: it goes back to its rest place
const mend = (o, rest) => Object.keys(rest).forEach(k => Number.isFinite(o[k]) || (o[k] = rest[k]));
const near0 = a => a - Math.round(a / TAU) * TAU;
const TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG, Meta.WindowType.UTILITY];

// The type name has to be new each time the code is loaded
const Fur = GObject.registerClass({GTypeName: `ArcheonFur${GLib.get_monotonic_time()}`}, class extends Clutter.ShaderEffect {
    vfunc_get_static_snippet() {
        const s = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECL, null);
        s.set_replace(CODE);
        return s;
    }

    // Handing a number over to the graphics card costs more than working it out, so only what changed goes
    u(name, ...v) {
        const was = (this.given ??= {})[name];
        if (was && v.every((x, i) => Math.abs(x - was[i]) <= 1e-7))
            return;
        this.given[name] = v;
        this.set_uniform_float(name, v.length, v);
    }
});

export class Pet {
    // hooks: click(), dropped(win), thrown(), docked(), menu(event), sound(name, touch), area(monitor)?
    constructor(settings, hooks) {
        this.s = settings;
        this.hooks = hooks;
        this.look = {};
        this.jab = null;
        // false: the person asked the desktop for less motion
        this.moves = true;
        this.paused = false;
        this.root = new Clutter.Actor({reactive: false});
        this.aim = new St.Widget({style_class: 'archeon-aim', visible: false});
        this.shade = new St.DrawingArea({width: 100, height: 20});
        this.shade.connect('repaint', a => {
            const c = a.get_context(), [w, h] = a.get_surface_size();
            c.scale(w / 100, h / 20);
            for (let i = 0; i < 10; i++) {
                c.save();
                c.translate(50, 10);
                c.scale(50 - i * 4.4, 10 - i * .9);
                c.arc(0, 0, 1, 0, 7);
                c.restore();
                c.setSourceRGBA(0, 0, 0, .065);
                c.fill();
            }
            c.$dispose();
        });
        this.shade.set_pivot_point(.5, .5);
        this.body = new Clutter.Actor({background_color: new Cogl.Color({red: 255, green: 255, blue: 255, alpha: 255})});
        this.body.set_pivot_point(.5, .5);
        this.fx = new Fur();
        this.body.add_effect(this.fx);
        this.hit = new St.Widget({reactive: true, accessible_name: 'Archeon', track_hover: true});
        this.bug = new St.DrawingArea({width: 26, height: 20, visible: false});
        this.bug.connect('repaint', a => {
            const c = a.get_context();
            for (const d of [-1, 1]) {
                for (const [x, y, w, h, k] of [[6, 7, 6, 5.5, [.98, .74, .36]], [5, 14, 4, 4, [.95, .58, .34]]]) {
                    c.save();
                    c.translate(13 + d * x, y);
                    c.scale(w, h);
                    c.arc(0, 0, 1, 0, 7);
                    c.restore();
                    c.setSourceRGBA(...k, 1);
                    c.fillPreserve();
                    c.setSourceRGBA(.27, .22, .23, .9);
                    c.setLineWidth(1.1);
                    c.stroke();
                }
            }
            c.setSourceRGBA(.27, .22, .23, 1);
            c.setLineWidth(2);
            c.moveTo(13, 4);
            c.lineTo(13, 17);
            c.stroke();
            c.$dispose();
        });
        this.bug.set_pivot_point(.5, .5);
        for (const a of [this.aim, this.shade, this.body, this.bug, this.hit])
            this.root.add_child(a);

        Object.assign(this, {x: 0, y: 0, vx: 0, vy: 0, ang: 0, av: 0, sq: 0, sv: 0, sa: 0, on: null, held: false, cx: 0, cy: 0,
            yaw: 0, pit: 0, mode: 'air', tumble: false, leg: 1, comp: 0, cv: 0, walk: null, step: 0, pace: 0, crouch: null, sit: 0, still: 0,
            feet: [{x: 0, y: 0, a: 0, s: 0, hx: -.25, hy: -.52}, {x: 0, y: 0, a: 0, s: 0, hx: .25, hy: -.52}], hands: [{x: -.74, y: -.34, rx: -.64, ry: -.13}, {x: .74, y: -.34, rx: .64, ry: -.13}], arms: 0, wave: 0, happy: 0, wide: 0, dizzy: 0, touch: 0, tx: 0, ty: 0, tdx: 0, tdy: 0, k: 1, ear: 0,
            tickle: 0, rub: 0, rubAt: -9, pets: 0, petAt: -9, giggle: 0, play: null, pose: {}, ouch: 0, oops: null, wall: null, ghost: false, barV: 0, barP: .3, hang: 0, aimed: null, flip: null, rv: [0, 0], nap: Infinity, seen: null, music: false, humor: 0, nag: 0, feed: null, night: false, hourAt: -99, isDocked: false, mood: 'idle', busy: false, talking: false, T: 0, until: 0, next: 3, idle: 0, blink: 2, roll: 0, glance: null});
        this.Y = {gx: 0, gy: 0, vx: 0, vy: 0, ox: 0, oy: 0, hx: 0, hy: 0, sac: 0, c: [0, 0], top: [1.15, 1.15], tilt: 0, q: 0, s: 0,
            pu: 1, pv: 0, sc: 1, sv: 0, dz: 0, br: 0, bl: -1, dbl: false, out: [0, 0]};
        this.mouse = [0, 0];
        this.moved = 0;
        this._load();
        this._sid = settings.connect('changed', () => this._load());
        this._scale = St.ThemeContext.get_for_stage(global.stage);
        this._scid = this._scale.connect('notify::scale-factor', () => this._load());
        this._events();

        this.tl = new Clutter.Timeline({actor: this.root, duration: 1000, repeat_count: -1});
        this.tl.connect('new-frame', () => this._tick());
        this.slow = 0;
        this.last = GLib.get_monotonic_time();
    }

    _load() {
        for (const k of ['size', 'fur', 'eye', 'mean'])
            this.look[k] = this.s.get_int(k);
        // 1 unless the whole desktop is scaled by an integer in physical pixels
        this.look.size *= St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.set = this.s.get_int('activity') / 100;
        this.act = this.moves ? this.set : 0;
        this.sleepAfter = this.s.get_int('sleep-after');
        this.dances = this.s.get_boolean('music-dance');
        this.moods = this.s.get_boolean('moods');
        this.hourAt = -99;
        this.look.iris = IR[this.s.get_string('iris')] ?? IR.ice;
        const w = this.look.size * FIT;
        this.body.set_size(w, w);
        if (this.tl)
            this.wake();
    }

    get r() {
        return this.look.size / 2;
    }

    start() {
        this._lost();
        this.active();
    }

    // Falls in from the top of the main screen: at the start, or when his place got lost
    _lost() {
        const m = Main.layoutManager.primaryMonitor;
        this.x = m ? m.x + m.width * .72 : 0;
        this.y = m ? m.y + 120 : 0;
        Object.assign(this, {mode: 'air', on: null, walk: null, tumble: false});
    }

    // Less motion: he stands, breathes and blinks, and still falls when he is thrown
    motion(on) {
        if (on === this.moves)
            return;
        this.moves = on;
        this.act = on ? this.set : 0;
        this._stop();
        this.walk = this.crouch = null;
        this.wave = this.arms = 0;
        this.active();
    }

    // Nobody can see him: in the overview nothing of him runs
    pause(on) {
        this.paused = on;
        if (on)
            this._halt();
        else
            this.active();
    }

    _halt() {
        this.tl.stop();
        if (this.slow)
            GLib.source_remove(this.slow);
        this.slow = 0;
    }

    // Full frame rate only while something moves
    active() {
        if (this.paused)
            return;
        if (this.slow) {
            GLib.source_remove(this.slow);
            this.slow = 0;
        }
        if (!this.tl.is_playing()) {
            this.last = GLib.get_monotonic_time();
            this.tl.start();
        }
    }

    // A frame every ms. pace: how fast his own time goes then; at rest he breathes slower than he plays
    _calm(ms, pace = 1) {
        if (this.paused)
            return;
        if (this.tl.is_playing())
            this.tl.stop();
        this.slowPace = pace;
        if (this.slow && this.slowMs === ms)
            return;
        if (this.slow)
            GLib.source_remove(this.slow);
        this.slowMs = ms;
        this.slow = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._tick();
            return this.slow ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
        });
    }

    monitor() {
        const ms = Main.layoutManager.monitors;
        return ms.find(m => this.x >= m.x && this.x < m.x + m.width && this.y >= m.y - 50 && this.y < m.y + m.height + 50) ?? Main.layoutManager.primaryMonitor;
    }

    bounds() {
        const m = this.monitor(), a = this.hooks.area?.(m) ?? Main.layoutManager.getWorkAreaForMonitor(m.index);
        return {l: m.x, r: m.x + m.width, t: a.y, b: a.y + a.height};
    }

    windows() {
        const out = [];
        for (const a of global.get_window_actors()) {
            const w = a.meta_window;
            if (!w || !a.visible || w.minimized || w.is_hidden() || !TYPES.includes(w.get_window_type()))
                continue;
            const f = w.get_frame_rect();
            out.push({w, a, x: f.x, y: f.y, W: f.width, H: f.height});
        }
        return out;
    }

    under(x, y, ws = this.windows()) {
        return ws.findLast(w => x > w.x && x < w.x + w.W && y > w.y && y < w.y + w.H) ?? null;
    }

    _events() {
        const h = this.hit;
        let g = null;
        h.connect('button-press-event', (_a, e) => {
            if (e.get_button() === 3) {
                this.hooks.menu();
                return Clutter.EVENT_STOP;
            }
            if (e.get_button() !== 1 || g)
                return Clutter.EVENT_PROPAGATE;
            const [px, py] = e.get_coords();
            g = {ox: this.x - px, oy: this.y - py, sx: px, sy: py, tr: [], mv: false, grab: global.stage.grab(h)};
            this.wake();
            return Clutter.EVENT_STOP;
        });
        h.connect('motion-event', (_a, e) => {
            const [px, py] = e.get_coords(), n = GLib.get_monotonic_time() / 1000;
            if (g) {
                if (!g.mv && Math.hypot(px - g.sx, py - g.sy) > 5) {
                    g.mv = true;
                    this.held = true;
                    this._stop();
                    this.on = this.walk = this.crouch = this.oops = this.aimed = this.flip = null;
                    this.ouch = this.hang = 0;
                    this.mode = 'air';
                    this.hooks.lifted();
                }
                if (g.mv) {
                    this.hx = px + g.ox;
                    this.hy = py + g.oy;
                    g.px = px;
                    g.py = py;
                    g.tr.push([this.hx, this.hy, n]);
                    while (g.tr.length > 2 && n - g.tr[0][2] > 90)
                        g.tr.shift();
                    const w = this._overPanel(px, py) ? null : this.under(this.hx, this.hy);
                    this.aim.visible = !!w;
                    if (w) {
                        this.aim.set_position(w.x - 3, w.y - 3);
                        this.aim.set_size(w.W + 6, w.H + 6);
                    }
                }
                this.active();
            } else {
                const l = this.lastM ?? [px, py], mx = px - l[0], my = py - l[1], m = Math.hypot(mx, my);
                this.lastM = [px, py];
                if (m < 60) {
                    this.tx = (px - this.x) / this.r * .95;
                    this.ty = -(py - this.y) / this.r * .95;
                    this.tdx = this.tdx * .7 + cl(mx * .12, -1, 1);
                    this.tdy = this.tdy * .7 - cl(my * .12, -1, 1);
                    // the belly is ticklish, but only after a second of rubbing; passing over it does nothing
                    const belly = this.ty < -.02 && this.ty > -.98 && Math.abs(this.tx) < .62;
                    if (belly && m > .5)
                        this.rubAt = this.T;
                    if (m > .5)
                        this.petAt = this.T;
                    // the head enjoys it sooner, though not from a mere pass either
                    if (this.ty < 0 ? this.rub < RUB : this.pets < .4) {
                        this.touch = Math.max(this.touch, Math.min(.4, this.touch + m * .012));
                    } else {
                        this.touch = Math.min(1, this.touch + m * .012);
                        if (belly)
                            this.tickle = Math.min(1.25, this.tickle + m * .011);
                    }
                    if (this.touch > .3)
                        this.wake();
                    this.active();
                }
            }
            return Clutter.EVENT_STOP;
        });
        const up = () => {
            if (!g)
                return;
            const q = g;
            g = null;
            q.grab.dismiss();
            this.held = false;
            this.aim.hide();
            this.active();
            if (!q.mv) {
                this.hooks.click();
                return;
            }
            if (this._overPanel(q.px, q.py)) {
                this.dock();
                return;
            }
            const a = q.tr[0], b = q.tr.at(-1), dt = Math.max(16, GLib.get_monotonic_time() / 1000 - a[2]) / 1000;
            this.vx = cl((b[0] - a[0]) / dt, -2800, 2800);
            this.vy = cl((b[1] - a[1]) / dt, -2800, 2800);
            const sp = Math.hypot(this.vx, this.vy), w = this.under(this.x, this.y);
            // let go gently he lands on his feet, thrown he curls into a ball
            this.tumble = this.tossed = sp > 650;
            if (this.tossed)
                this.hooks.sound('whoosh', true);
            this.av = this.tumble ? this.vx / this.r * .55 : 0;
            if (w && sp < 420) {
                this.vx = this.vy = 0;
                this.perch(w);
                this.hooks.dropped(w.w);
            } else if (sp > 1500) {
                this.humor -= .3;
                this.hooks.thrown();
            }
        };
        h.connect('button-release-event', (_a, e) => {
            if (e.get_button() !== 1)
                return Clutter.EVENT_PROPAGATE;
            up();
            return Clutter.EVENT_STOP;
        });
        this._cancelDrag = () => {
            if (g) {
                g.grab.dismiss();
                g = null;
                this.held = false;
                this.aim.hide();
            }
        };
    }

    _overPanel(x, y) {
        const p = Main.layoutManager.panelBox;
        return y < p.y + p.height + 4 && y >= p.y && x >= p.x && x < p.x + p.width;
    }

    // From the body's centre to the ground: higher on his legs, lower when curled up
    base() {
        return this.r * (.9 + LEG * this.leg * (1 - this.comp) * (1 - this.sit) - (this.on && !this.on.cling ? .07 * this.sit : 0));
    }

    // Stands on the top edge; where there is no room (a maximised window) he clings to where he was dropped
    perch(w) {
        const room = w.y - this.r * 2.1 > this.bounds().t;
        this.on = {w: w.w, oy: this.y - w.y, lx: w.x, ly: w.y, cling: !room};
        this.mode = 'stand';
        this.tumble = false;
        this.walk = null;
        this.av = 0;
        this.ang = near0(this.ang);
        this.cv = 3;
    }

    wake() {
        this.idle = 0;
        this.tired = false;
        this.nap = Infinity;
        if (this.mood === 'sleep') {
            this.mood = 'idle';
            this.wide = 1;
        }
        this.active();
    }

    sleep() {
        this._stop();
        this.busy = false;
        this.nap = Infinity;
        this.mood = 'sleep';
        this.active();
    }

    // A jump starts with a crouch, the take-off comes after it
    hop(vx, vy, more = {}) {
        if (!this.moves || this.mode !== 'stand' || this.held || this.isDocked || this.crouch || this.on?.cling)
            return;
        this.walk = null;
        this.crouch = {t: 0, vx, vy, ...more};
        this.active();
    }

    go(x) {
        if (!this.moves || this.mode !== 'stand' || this.crouch || this.on?.cling)
            return;
        this.walk = {x};
        this.active();
    }

    // Jumps to a place on the screen, sticks to the glass there and pokes it. Answers in how many seconds the paw
    // arrives; 0: not now. Works while he is busy, unlike his games.
    poke(x, y) {
        if (!this.moves || this.held || this.isDocked || this.oops || this.ouch > 0 || this.on?.cling)
            return 0;
        this.wake();
        this._stop();
        const b = this.bounds(), r = this.r, u = r * UNIT, m = Main.layoutManager.monitors.find(q => x >= q.x && x < q.x + q.width && y >= q.y && y < q.y + q.height);
        if (!m)
            return 0;
        const top = Main.layoutManager.getWorkAreaForMonitor(m.index).y;
        // beside the place, on the side he comes from, so that it stays in sight
        let g = this.x > x ? 1 : -1;
        if (x + g * u < m.x + r || x + g * u > m.x + m.width - r)
            g = -g;
        const X = x + g * u * .98, Y = cl(y + u * .12, top + r, m.y + m.height - r), far = Math.hypot(X - this.x, Y - this.y);
        const T = far < 4 ? .06 : cl(.2 + far / 1500, .24, .6), wait = this.mode === 'stand' ? .15 : 0;
        this.jab = {g, x, y, X, Y, T, wait, t: 0, hit: false};
        this.walk = null;
        this.active();
        return T + wait;
    }

    _poking(dt) {
        const j = this.jab;
        if (this.held || this.isDocked || this.oops) {
            this.jab = null;
            return;
        }
        j.t += dt;
        if (j.wait > 0) {
            j.wait -= dt;
            this.walk = this.crouch = null;
            this.comp = .7;
            if (j.wait > 0)
                return;
            j.t = 0;
        }
        this.glance = [cl((j.x - this.x) / this.r, -1, 1), cl((this.y - j.y) / this.r, -1, 1), this.T + .3];
        if (!j.stuck) {
            if (!j.from) {
                j.from = [this.x, this.y];
                Object.assign(this, {mode: 'air', on: null, tumble: false, crouch: null, flip: null, aimed: null, wall: null});
            }
            // the same arc as any jump of his, but it ends exactly there
            const q = Math.min(1, j.t / j.T), lift = GR * j.T * j.T / 8;
            this.x = j.from[0] + (j.X - j.from[0]) * q;
            this.y = j.from[1] + (j.Y - j.from[1]) * q - lift * 4 * q * (1 - q);
            [this.vx, this.vy] = [(j.X - j.from[0]) / j.T, 0];
            if (q < 1)
                return;
            j.stuck = true;
            j.t = 0;
            this.vx = 0;
            this.mode = 'wall';
            this.wall = {x: j.X, t: 0, T: .25, p: 0, rest: true, slide: false, v: 0};
            this.sa = Math.PI / 2;
            this.sv += 2.4;
            this.hooks.sound('poke', true);
        }
        // stays a moment: the next button is often close by
        if (j.t > 1.1) {
            this.jab = null;
            this.mode = 'air';
            this.vx = j.g * 150;
            this.vy = -260;
        }
    }

    cheer() {
        this.happy = 1;
        this.until = this.T + 2.4;
        this.arms = this.moves ? 1.5 : 0;
        this.hop(0, -430);
        this.active();
    }

    yawn() {
        if (this.moves && this.mood === 'idle' && this.mode === 'stand' && !this.busy)
            this._start(this._yawn());
    }

    // Eats a file: snaps, chews and swallows
    eat() {
        this.wake();
        if (this.moves)
            this._start(this._eating());
    }

    hello() {
        this.wave = this.moves ? 1.8 : 0;
        this.active();
    }

    eyeroll() {
        this.roll = 1.1;
        this.active();
    }

    release() {
        if (this.on?.cling) {
            this.on = null;
            this.mode = 'air';
        }
        this.active();
    }

    dock() {
        this._cancelDrag();
        this._stop();
        this.oops = this.aimed = this.flip = null;
        this.ouch = this.hang = 0;
        this.isDocked = true;
        this.on = null;
        this.walk = this.crouch = null;
        this.mode = 'air';
        this.hooks.docked(true);
        this.active();
    }

    undock() {
        if (!this.isDocked)
            return;
        this.isDocked = false;
        this.mode = 'air';
        this.tumble = false;
        this.ang = this.av = 0;
        const [x, y] = this.hooks.iconPos();
        const b = this.bounds();
        this.x = cl(x, b.l + 60, b.r - 60);
        this.y = y + 6;
        this.vx = rnd(-160, -60);
        this.vy = 120;
        this.hooks.docked(false);
        this.wake();
    }

    grounded() {
        return this.mode !== 'air' && this.mode !== 'bar' && this.mode !== 'wall' && !this.held;
    }

    _tick() {
        // no screen at all for a moment: a closed lid, a dock being unplugged
        if (!Main.layoutManager.primaryMonitor)
            return;
        const n = GLib.get_monotonic_time();
        const el = (n - this.last) / 1e6;
        if (el < 1e-3)
            return;
        this.last = n;
        // the same for the body: one broken number would spread and leave him invisible
        if (!Number.isFinite(this.x + this.y))
            this._lost();
        mend(this, SOUND);
        mend(this.Y, {gx: 0, gy: 0, vx: 0, vy: 0, hx: 0, hy: 0, pu: 1, pv: 0, sc: 1, sv: 0, tilt: 0, q: 0, s: 0, dz: 0, br: 0});
        // no eye is ever this big or small: a spring that got out of hand starts again
        for (const [v, k] of [['pu', 'pv'], ['sc', 'sv']]) {
            if (this.Y[v] < .2 || this.Y[v] > 3)
                [this.Y[v], this.Y[k]] = [1, 0];
        }
        const dt = this.slow ? Math.min(el, this.slowMs / 700) * this.slowPace : Math.min(.04, el);
        this._seat();
        const [mx, my] = global.get_pointer();
        if (Math.hypot(mx - this.mouse[0], my - this.mouse[1]) > 2) {
            this.mouse = [mx, my];
            this.moved = this.T;
            this.seen = n;
        }
        // at rest the windows are looked over twice a second; the one he stands on tells by itself when it moves
        if (!this.slow || this.slowMs < 100 || n - (this.scanned ?? 0) > 5e5) {
            this.around = this.isDocked ? [] : this.windows();
            this.scanned = n;
        }
        const ws = this.around;
        // sleep and rest count real time, movement at most 40 ms per frame, or as slowly as the rest goes
        this.idle += el - dt;
        // At rest a frame covers a long time. His springs only hold in short steps: in long ones they swing up until his
        // eyes are bigger than the universe, and the whole of him turns black
        const steps = Math.ceil(dt / .034), h = dt / steps;
        for (let i = 0; i < steps; i++) {
            this._phys(h / 2, ws);
            this._phys(h / 2, ws);
            this._mind(h, ws);
            this._limbs(h);
        }
        this._draw(ws);
        this._pace();
    }

    // At rest he looks at the window under him only a few times a second, so it says itself when it moves
    _seat() {
        const w = this.on?.w ?? null;
        if (w === this.seat)
            return;
        for (const id of this.seatIds ?? [])
            this.seat.disconnect(id);
        this.seat = w;
        this.seatIds = w?.get_id ? ['position-changed', 'size-changed', 'notify::minimized', 'unmanaging'].map(s => w.connect(s, () => this.active())) : [];
    }

    _pace() {
        const Y = this.Y;
        if (this.isDocked && this.k < .02) {
            this._put(this.root, 'visible', false);
            this.hooks.placed();
            // in the panel only the dots of a bubble move
            if (this.busy)
                this._calm(60);
            else
                this._halt();
            return;
        }
        if (this.jab || (this.play && !this.pose.rest) || this.ouch > 0 || this.nag && this.moves || this.feed) {
            this.active();
            return;
        }
        const still = this.grounded() && !this.held && Math.abs(this.vx) + Math.abs(this.vy) < 4 && Math.abs(this.av) < .03 && Math.abs(this.sq) < .004 && this.k > .99 && this.mode === 'stand' && !this.walk && !this.crouch && this.wave <= 0 && this.arms <= 0 && Math.abs(this.comp) < .01 && this.leg > .98 && Math.abs(this.sit - Math.round(this.sit)) < .02;
        // somebody plays with him, or his whole head moves
        const lively = this.on?.cling || this.roll > 0 || this.dizzy > .05 || this.touch > .05 || this.tickle > 0 || this.happy > .02;
        // only the eyes move: half the frames are enough for them
        const face = this.mood === 'work' || this.mood === 'look' || Y.bl >= 0 || this.wide > .05 || Math.abs(Y.vx) + Math.abs(Y.vy) > .15 || this.T - this.moved < .35;
        if (!still || lively)
            this.active();
        else if (this.mood === 'sleep' && this.idle > this.sleepAfter + 45)
            this._calm(1000, .04);
        else if (face)
            this._calm(33);
        else if (this.mood === 'sleep')
            this._calm(300, .33);
        else if (this.sit > .5 && this.on)
            this._calm(45);
        else
            this._calm(200, .47);
    }

    _phys(dt, ws) {
        const r = this.r;
        if (this.isDocked) {
            this.k += (0 - this.k) * Math.min(1, dt * 11);
            const [x, y] = this.hooks.iconPos();
            this.x += (x - this.x) * Math.min(1, dt * 12);
            this.y += (y - this.y) * Math.min(1, dt * 12);
            return;
        }
        this.k += (1 - this.k) * Math.min(1, dt * 9);
        const px = this.x, py = this.y, b = this.bounds();
        if (this.jab)
            this._poking(dt);
        // on his way to a button nothing else moves him
        const poking = this.jab && !this.jab.stuck;
        if (this.held)
            this._hang(dt);
        else if (this.mode === 'bar')
            this._bar(dt, b);
        else if (this.mode === 'wall')
            this._cling(dt, b);
        else if (this.mode === 'air' && !poking)
            this._fly(dt, ws, b);
        else if (!poking)
            this._ground(dt, ws, b);
        if (!this.held)
            this._walls(b);
        // legs tuck in while rolling and sleeping
        const leg = this.mode === 'roll' || (this.mode === 'air' && this.tumble && !this.held) || (this.flip && this.flip.t < this.flip.T * .72) ? 0 : 1;
        this.leg += (leg - this.leg) * Math.min(1, dt * (leg ? 9 : 22));
        this.cv += (((this.pose.comp ?? 0) - this.comp) * 330 - this.cv * 21) * dt;
        this.comp = cl(this.comp + this.cv * dt, -.35, .95);
        if (!this.held || Math.hypot(this.vx, this.vy) < 90) {
            this.sv += (-this.sq * 300 - this.sv * 17) * dt;
            this.sq += this.sv * dt;
        }
        this.sq = cl(this.sq, -.30, .38);
        const ax = (this.x - px) / dt / 900, ay = (this.y - py) / dt / 900, k = Math.min(1, dt * 9);
        this.cx += (cl(ax, -1.2, 1.2) - this.cx) * k;
        this.cy += (cl(-ay, -1.2, 1.2) + .22 - this.cy) * k;
    }

    // In hand: hangs and swings like a pendulum
    _hang(dt) {
        const f = Math.min(1, dt * 26), ax = (this.hx - this.x) * f, ay = (this.hy - this.y) * f;
        this.x += ax;
        this.y += ay;
        this.vx = ax / dt;
        this.vy = ay / dt;
        this.ang = near0(this.ang);
        this.av += ((cl(-this.vx * .0011, -.9, .9) - this.ang) * 95 - this.av * 7) * dt;
        this.ang += this.av * dt;
        const sp = Math.hypot(this.vx, this.vy);
        if (sp > 90) {
            this.sa = Math.atan2(this.vy, this.vx);
            this.sq += (-cl(sp / 6000, 0, .20) - this.sq) * Math.min(1, dt * 14);
        }
        if (sp > 1700)
            this.dizzy = Math.min(2.4, this.dizzy + dt * 2.2);
    }

    _fly(dt, ws, b) {
        const r = this.r, py = this.y;
        if (this.hang > 0) {
            // a moment in the air before he realises the window is gone
            this.hang -= dt;
            this.vx = this.vy = 0;
            return;
        }
        if (this.aimed) {
            const q = ws.find(z => z.w === this.aimed.w);
            if (!q || Math.abs(q.x - this.aimed.x) > 40 || Math.abs(q.y - this.aimed.y) > 25)
                this._oops();
        }
        this.vy += GR * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        // nothing brakes his spin in the air; in a plain jump he keeps upright
        if (!this.tumble) {
            this.ang = near0(this.ang);
            this.av += (((this.oops ? Math.sin(this.T * 13) * .3 : cl(this.vx * .0006, -.16, .16)) - this.ang) * 120 - this.av * 16) * dt;
        }
        this.ang += this.av * dt;
        if (this.flip) {
            // somersault: one whole turn fits into the jump
            this.flip.t += dt;
            const q = cl(this.flip.t / this.flip.T, 0, 1);
            this.ang = this.flip.d * TAU * q * q * (3 - 2 * q);
            this.av = 0;
        }
        const d = this.base();
        if (this.vy > 0) {
            for (let i = ws.length - 1; i >= 0; i--) {
                const w = ws[i];
                if (py + d > w.y + 5 || this.y + d < w.y || this.x < w.x - r * .1 || this.x > w.x + w.W + r * .1 || w.y - r * 2.1 < b.t)
                    continue;
                if (ws.slice(i + 1).some(q => this.x > q.x && this.x < q.x + q.W && w.y > q.y && w.y < q.y + q.H))
                    continue;
                this._land(w.y, {w: w.w, oy: 0, lx: w.x, ly: w.y, cling: false});
                return;
            }
        }
        if (this.grip && this.vy < 0 && this.y < b.t + r * 1.3) {
            this.grip = false;
            this.mode = 'bar';
            this.barT = 0;
            this.barX = this.x;
            this.av = cl(this.vx / r * .5, -3, 3) || 1.5;
            return;
        }
        if (this.y + d > b.b && this.vy >= 0)
            this._land(b.b, null);
        else if (this.y < b.t + r * .5 && this.vy < 0) {
            this.y = b.t + r * .5;
            this.vy *= -.3;
        }
    }

    _land(ground, on) {
        const v = this.vy, R = this.r * .9;
        this.sa = Math.PI / 2;
        this.grip = false;
        if (this.oops) {
            // on his butt: bounces once and stays on it
            const o = this.oops;
            o.v = Math.max(o.v, v);
            this.sit = 1;
            this.ang = near0(this.ang);
            this.y = ground - this.base();
            this.sv += cl(v / 260, 1, 6);
            this.hooks.sound(o.b ? 'land' : 'thud', this.tossed);
            this.vx *= .3;
            if (!o.b && v > 380) {
                o.b = true;
                this.vy = -Math.min(v * .24, 330);
                return;
            }
            this.oops = null;
            this.mode = 'stand';
            this.on = on;
            this.tossed = false;
            this.vx = this.vy = 0;
            this.ouch = 2.9;
            this.dizzy = cl(o.v / 1100, .5, 1.3);
            this.humor -= .06;
            this.hooks.fell();
            return;
        }
        const sure = this.aimed || this.flip || this.sure;
        this.sure = false;
        this.aimed = this.flip = null;
        if (!this.tumble && (sure || Math.abs(this.vx) < 330)) {
            // on his feet: the knees take the blow, momentum turns into a few steps
            this.mode = 'stand';
            this.on = on;
            if (v > 200)
                this.hooks.sound('land', this.tossed);
            this.tossed = false;
            this.y = ground - this.base();
            this.cv += cl(v / 62, 3, 17);
            this.sv += cl(v / 420, .3, 3);
            this.ang = near0(this.ang);
            const run = !this.moves ? 0 : sure ? cl(this.vx * .06, -this.r * .5, this.r * .5) : this.vx * .16;
            this.pace = this.vx * .5;
            this.walk = Math.abs(run) > 9 ? {x: this.x + run, brisk: true} : null;
            this.vx = this.vy = 0;
            this.av = 0;
            return;
        }
        // a ball: friction with the ground matches spin to movement, so nothing slides
        this.tumble = true;
        this.y = ground - R;
        const vx = (5 * this.vx + 2 * R * this.av) / 7;
        this.vx = vx;
        this.av = vx / R;
        this.sv += cl(v / 330, .3, 5);
        if (v > 1500)
            this.dizzy = 1.5;
        if (v > 260) {
            this.hooks.sound(v > 750 ? 'thud' : 'land', this.tossed);
            this.vy = -v * .36;
        } else {
            this.vy = 0;
            this.mode = 'roll';
            this.on = on;
        }
    }

    _ground(dt, ws, b) {
        const r = this.r;
        let ground = b.b, lo = b.l + r, hi = b.r - r, w = null;
        if (this.on) {
            w = ws.find(q => q.w === this.on.w);
            if (!w) {
                this._drop(0, true);
                return;
            }
            const dx = w.x - this.on.lx, dy = w.y - this.on.ly;
            this.on.lx = w.x;
            this.on.ly = w.y;
            this.rv[0] += (dx / dt - this.rv[0]) * Math.min(1, dt * 25);
            this.rv[1] += (dy / dt - this.rv[1]) * Math.min(1, dt * 25);
            if (this.on.cling) {
                // clings to a window in the air: sways and paddles his legs
                this.x += dx;
                this.y = w.y + this.on.oy + Math.sin(this.T * 2.1) * r * .035;
                this.ang = near0(this.ang);
                this.av += ((Math.sin(this.T * 1.55) * .085 - dx * .012 - this.ang) * 70 - this.av * 9) * dt;
                this.ang += this.av * dt;
                return;
            }
            // the window moves under his feet: he rides along, leaning; a sudden yank throws him off
            this.x += dx;
            this.av -= dx * .012;
            this.cx -= dx * .03;
            if (this.walk)
                this.walk.x += dx;
            if (Math.abs(dx) + Math.abs(dy) > 5) {
                this.wide = 1;
                this.arms = Math.max(this.arms, .35);
                this.wake();
            }
            ground = w.y;
            lo = w.x + r * .35;
            hi = w.x + w.W - r * .35;
            const i = ws.indexOf(w), covered = ws.slice(i + 1).some(q => this.x > q.x && this.x < q.x + q.W && w.y > q.y && w.y < q.y + q.H);
            const off = this.x < w.x - r * .1 || this.x > w.x + w.W + r * .1;
            const yank = dy > 22 || this.rv[1] > 750 || Math.abs(dx) > 90 || Math.abs(this.rv[0]) > 1500 || covered || ground - r * 2 < b.t - 2;
            if (yank || off) {
                const up = dy < -14 ? dy * 22 : 0;
                this._drop(up, yank || !this.walk && this.mode === 'stand');
                return;
            }
        }
        if (this.mode === 'roll') {
            // A weight in the belly: rolls without sliding and rocks until he is upright
            const R = r * .9;
            this.av += (-38 * Math.sin(this.ang) - this.av * (Math.abs(this.av) < 5 ? 3.8 : .5)) * dt;
            this.ang += this.av * dt;
            this.vx = this.av * R;
            this.x += this.vx * dt;
            this.y = ground - R;
            this.leg = 0;
            this.comp = this.cv = 0;
            // rocks for too long or got stuck at a wall: gets up by himself
            this.lull = Math.abs(this.av) < 5 ? (this.lull ?? 0) + dt : 0;
            if (this.lull > 1.1 || (Math.abs(this.av) < .35 && Math.abs(near0(this.ang)) < .05)) {
                this.lull = 0;
                this.ang = near0(this.ang);
                this.vx = 0;
                this.mode = 'stand';
                this.tumble = this.tossed = false;
            }
            return;
        }
        this.vy = 0;
        let lean = 0, bob = 0;
        if (this.crouch) {
            const c = this.crouch, T = .15;
            c.t += dt;
            const q = Math.min(1, c.t / T);
            this.comp = .85 * Math.sin(q * Math.PI / 2);
            this.cv = 0;
            this.sq = .13 * q;
            this.sa = Math.PI / 2;
            lean = cl(c.vx * .0007, -.14, .14) * q;
            if (q >= 1) {
                this.crouch = null;
                this.mode = 'air';
                this.tumble = false;
                this.y = ground - this.base();
                this.on = null;
                this.vx = c.vx;
                this.vy = c.vy;
                this.hooks.sound('hop');
                this.aimed = c.aim ?? null;
                this.grip = c.grip ?? false;
                this.sure = c.sure ?? false;
                this.flip = c.flip ? {d: c.flip, t: 0, T: -2 * c.vy / GR} : null;
                if (c.spin) {
                    this.tumble = true;
                    this.av = c.spin;
                }
                this.comp = -.25;
                this.sq = -.17;
                this.sv = 0;
                return;
            }
        } else if (this.walk) {
            const goal = cl(this.walk.x, lo, hi), d = goal - this.x, top = r * (this.walk.brisk ? 3 : 1.65);
            const want = Math.sign(d) * Math.min(top, Math.sqrt(2 * r * 7 * Math.abs(d)));
            this.pace += cl(want - this.pace, -r * 9 * dt, r * 9 * dt);
            if (Math.abs(d) < 1.2 && Math.abs(this.pace) < r * .5) {
                this.walk = null;
                this.pace = 0;
            } else {
                this.x += this.pace * dt;
                // the phase of a step comes from the distance walked: a foot on the ground must not slide
                const foot = Math.floor(this.step * 2);
                this.step += this.pace * dt / (STRIDE / .6 * r * UNIT);
                if (Math.floor(this.step * 2) !== foot)
                    this.hooks.sound('step');
                const s = Math.sin(this.step * TAU), go = Math.min(1, Math.abs(this.pace) / r);
                lean = s * .075 * go + this.pace / r * .025;
                bob = Math.abs(Math.cos(this.step * TAU)) * .045 * go;
            }
        }
        if (this.tickle > .3) {
            // shakes all over
            const q = Math.min(1, this.tickle);
            lean += Math.sin(this.T * 15) * .085 * q;
            bob += Math.abs(Math.sin(this.T * 19)) * .05 * q;
            this.sa = Math.PI / 2;
            this.sv += Math.sin(this.T * 27) * 9 * q * dt * 10;
            this.walk = null;
        }
        if (this.ouch > 0) {
            this.walk = null;
        } else {
            lean += this.pose.lean ?? 0;
            bob += this.pose.bob ?? 0;
        }
        this.vx = 0;
        this.ang = near0(this.ang);
        this.av += ((lean - this.ang) * 210 - this.av * 21) * dt;
        this.ang += this.av * dt;
        this.y = ground - this.base() - bob * r;
    }

    _drop(vy, taken = false) {
        this.on = this.walk = this.crouch = null;
        this.tumble = this.mode === 'roll';
        this.mode = 'air';
        this.vy = vy;
        this.rv = [0, 0];
        if (taken && !this.tumble) {
            this._oops();
            this.hang = vy ? 0 : .42;
        }
    }

    // Somebody took the window from under his paws or from before his nose
    _oops() {
        this._stop();
        if (this.mood === 'sleep')
            this.wake();
        this.oops = {v: 0, b: false};
        this.aimed = this.flip = null;
        this.wide = 1;
    }

    // Hangs by his paws under the top bar and swings
    _bar(dt, b) {
        const r = this.r, L = r * 1.03;
        this.barT += dt;
        if (this.barV) {
            // moving along, he shifts his weight under the paw that holds
            this.barP += Math.abs(this.barV) * dt / (REACH / GRIP * r * UNIT);
            this.av += ((Math.sin(this.barP * TAU + .6) * .17 * Math.sign(this.barV) - this.ang) * 90 - this.av * 12) * dt;
        } else {
            this.av += (-Math.sin(this.ang) * 16 - this.av * .35) * dt;
        }
        this.ang = cl(this.ang + this.av * dt, -.6, .6);
        this.barX = cl(this.barX + this.barV * dt, b.l + r, b.r - r);
        this.x = this.barX - Math.sin(this.ang) * L;
        this.y = b.t + Math.cos(this.ang) * L;
        this.vx = this.vy = 0;
    }

    // Climbs the glass of the screen, belly to the viewer: a pull up, then a little slip down
    _cling(dt, b) {
        const r = this.r, w = this.wall;
        w.t += dt;
        // one pull = half a cycle: a diagonal pair holds, the other reaches higher. Then the claws give a little.
        const p = w.t / w.T % 1, half = PULL / GRIP / 2 * r * UNIT;
        const v = w.slide ? w.v : w.rest ? 0 : p < .75 ? -half / w.T * Math.PI / 1.5 * Math.sin(p / .75 * Math.PI) : half * .28 / w.T;
        const paw = Math.floor(w.p * 2);
        if (v < 0)
            w.p -= v * dt / (half * 2);
        if (Math.floor(w.p * 2) !== paw)
            this.hooks.sound(Math.random() < .2 ? 'squeak' : 'pat');
        this.y = cl(this.y + v * dt, b.t + r * .98, b.b - r);
        // the body shifts under the paw that holds
        this.x += (w.x + (w.slide || w.rest ? 0 : Math.sin(w.p * TAU) * r * .06) - this.x) * Math.min(1, dt * 14);
        this.vx = this.vy = 0;
        this.ang = near0(this.ang);
        const lean = w.slide ? Math.sin(w.t * 31) * .02 : w.rest ? Math.sin(w.t * 5) * .03 : Math.sin(w.p * TAU) * .11;
        this.av += ((lean - this.ang) * 150 - this.av * 18) * dt;
        this.ang += this.av * dt;
        if (!w.slide && !w.rest && p < .75) {
            this.sa = Math.PI / 2;
            this.sq += (-.07 - this.sq) * Math.min(1, dt * 12);
        }
    }

    // Whether a piece of floor he can stand on is visible at this point of the edge
    _clear(w, x, ws) {
        return !ws.slice(ws.indexOf(w) + 1).some(q => x > q.x - 8 && x < q.x + q.W + 8 && w.y > q.y && w.y < q.y + q.H);
    }

    // Windows he can jump to right now, with a landing place
    spots() {
        const ws = this.windows(), b = this.bounds(), r = this.r, me = this.on?.w, own = ws.find(q => q.w === me), out = [];
        for (const w of ws) {
            if (w.w === me || w.y - r * 2.3 < b.t || w.y > b.b - r * .6 || w.W < r * 1.6)
                continue;
            const h = this.y - (w.y - this.base()), xs = [];
            if (h > 1000 || Math.abs(h) < 6 && !own)
                continue;
            for (let x = w.x + r * .7; x <= w.x + w.W - r * .7; x += r * .6) {
                // a lower window has to stick out from the one he stands on
                const past = !own || h > 12 || x < own.x - r * .8 || x > own.x + own.W + r * .8;
                if (past && x > b.l + r && x < b.r - r && this._clear(w, x, ws))
                    xs.push(x);
            }
            if (xs.length)
                out.push({w: w.w, x: xs.reduce((p, q) => Math.abs(q - this.x) < Math.abs(p - this.x) ? q : p), xs});
        }
        return out;
    }

    // ---- What he does on his own. Every game is a generator: one step per frame.

    _start(g) {
        this._stop();
        this.play = g;
        this.active();
    }

    _stop() {
        if (this.play) {
            this.play = null;
            this.walk = null;
        }
        this.pose = {};
        this.bug.hide();
        this.barV = 0;
        if (this.ghost) {
            // hidden behind the edge, he comes back into view
            const b = this.bounds();
            this.x = cl(this.x, b.l + this.r * .95, b.r - this.r * .95);
            this.ghost = false;
        }
        if (this.mode === 'bar' || this.mode === 'wall')
            this.mode = 'air';
    }

    *_wait(s) {
        while (s > 0)
            s -= yield;
    }

    *_settle() {
        yield;
        while (this.mode !== 'stand' || this.crouch)
            yield;
    }

    *_walkTo(x) {
        this.go(x);
        while (this.walk)
            yield;
    }

    *_jump(vx, vy, more) {
        this.hop(vx, vy, more);
        yield* this._settle();
    }

    // Takes aim, butt wiggling, and jumps onto a given window
    *_leap(w) {
        const r = this.r;
        let s = this.spots().find(q => q.w === w);
        if (!s)
            return false;
        const own = this.on && this.windows().find(q => q.w === this.on.w);
        if (own && (s.x < own.x || s.x > own.x + own.W))
            yield* this._walkTo(s.x < own.x ? own.x + r * .5 : own.x + own.W - r * .5);
        else if (Math.abs(s.x - this.x) > 620)
            yield* this._walkTo(s.x - Math.sign(s.x - this.x) * rnd(250, 480));
        const f = this.windows().find(q => q.w === w);
        if (!f)
            return false;
        this.glance = [cl((s.x - this.x) / 200, -1, 1), cl((this.y - f.y) / 200, -1, 1), this.T + 1.2];
        for (let t = 0; t < .75; t += yield)
            this.pose = {comp: .45, lean: t > .25 ? Math.sin(t * 34) * .10 : 0, hands: [[.80, -.44], [.80, -.44]]};
        this.pose = {};
        s = this.spots().find(q => q.w === w);
        const g = this.windows().find(q => q.w === w);
        if (!s || !g)
            return false;
        // lands a bit further than the very edge, if there is room
        const near = s.xs.filter(x => Math.abs(x - s.x) < r * 3), x = near.length ? pick(near) : s.x;
        const h = this.y - (g.y - r * (.9 + LEG)), over = cl(g.y - this.bounds().t - r * 1.7, 18, 62), up = Math.max(h, 0) + over;
        const vy = Math.sqrt(2 * GR * up), tt = vy / GR + Math.sqrt(2 * Math.max(4, up - h) / GR);
        yield* this._jump(cl((x - this.x) / tt, -1100, 1100), -vy, {aim: {w, x: g.x, y: g.y}});
        return this.on?.w === w;
    }

    *_tour() {
        let last = this.on?.w;
        for (let n = 1 + Math.random() * 4 | 0; n > 0; n--) {
            const all = this.spots(), fresh = all.filter(q => q.w !== last), s = pick(fresh.length ? fresh : all);
            if (!s)
                break;
            last = this.on?.w;
            if (!(yield* this._leap(s.w)))
                break;
            yield* this._wait(rnd(.3, 1));
        }
        if (Math.random() < .5 && this.on)
            yield* this._sitdown();
    }

    *_stroll() {
        const r = this.r, on = this.on && this.windows().find(q => q.w === this.on.w), b = this.bounds();
        const lo = on ? on.x + r * .5 : b.l + r, hi = on ? on.x + on.W - r * .5 : b.r - r;
        yield* this._walkTo(cl(this.x + pick([-1, 1]) * rnd(r * 2, r * 7), lo, hi));
    }

    *_sitdown() {
        this.pose = {sit: 1, rest: true};
        for (let n = rnd(2, 5) | 0; n > 0; n--) {
            this.glance = [rnd(-1, 1), rnd(-.5, .7), this.T + rnd(1, 2)];
            yield* this._wait(rnd(1.5, 3.2));
            if (Math.random() < .35) {
                // hums and rocks from side to side
                for (let t = 0; t < 3.2; t += yield)
                    this.pose = {sit: 1, lean: Math.sin(t * 3.9) * .11, shut: 1, smile: 1};
                this.pose = {sit: 1, rest: true};
            }
        }
        this.pose = {};
        yield* this._wait(.4);
    }

    *_dance() {
        const T = rnd(3.5, 5.5);
        for (let t = 0; t < T; t += yield) {
            const p = t * 7, s = Math.sin(p), k = Math.max(0, s), l = Math.max(0, -s);
            this.pose = {lean: s * .15, bob: Math.abs(s) * .07, smile: 1, shut: 1, hands: [[.92, -.30 + .62 * k], [.92, -.30 + .62 * l]],
                feet: [[0, .11 * k, -.25 * k], [0, .11 * l, .25 * l]]};
        }
        this.pose = {};
        yield* this._jump(0, -480, {flip: pick([-1, 1])});
        this.wave = 1.2;
    }

    *_flipping() {
        const d = pick([-1, 1]);
        yield* this._jump(d * 130, -760, {flip: d});
        this.happy = 1;
        this.arms = .9;
        this.until = this.T + .9;
        yield* this._wait(1);
    }

    *_ball() {
        const b = this.bounds(), d = this.x < (b.l + b.r) / 2 ? 1 : -1;
        yield* this._jump(d * 380, -430, {spin: d * 8});
        yield* this._wait(.3);
        yield* this._shake();
    }

    *_shake() {
        for (let t = 0; t < .75; t += yield) {
            this.pose = {lean: Math.sin(t * 46) * .16, shut: 1, hands: [[.92, -.12], [.92, -.12]]};
            this.cx = Math.sin(t * 46) * 1.1;
        }
        this.pose = {};
    }

    *_yawn() {
        for (let t = 0; t < 1.9; t += yield) {
            const q = Math.sin(Math.min(1, t / 1.9) * Math.PI) ** .6;
            this.pose = {comp: -.3 * q, shut: q > .4 ? 1 : 0, mouth: q, hands: [[.80 + .04 * q, -.36 + .86 * q], [.80 + .04 * q, -.36 + .86 * q]]};
        }
        this.pose = {};
    }

    // Three squats and that is enough sport for today
    *_squats() {
        for (let n = 0; n < 3; n++) {
            const T = .8 + n * .45;
            for (let t = 0; t < T; t += yield)
                this.pose = {comp: .45 * (1 - Math.cos(t / T * TAU)), lean: n === 2 ? Math.sin(t * 30) * .03 : 0, mouth: n === 2 ? .35 : 0, hands: [[.90, .02], [.90, .02]]};
        }
        this.sv += 2.5;
        this.sa = Math.PI / 2;
        for (let t = 0; t < 3; t += yield)
            this.pose = {sit: 1, mouth: .3 + .2 * Math.sin(t * 9), bob: 0};
        this.pose = {};
    }

    *_sneeze() {
        for (let t = 0; t < 1.1; t += yield)
            this.pose = {lean: Math.sin(t * 20) * .02, comp: -.28 * t, shut: 1, mouth: .35 * t, hands: [[.62, -.02], [.62, -.02]]};
        this.pose = {shut: 1, mouth: .8};
        this.cy = -1.2;
        this.sa = Math.PI / 2;
        this.sv += 4.5;
        yield* this._jump(pick([-1, 1]) * 110, -240);
        this.pose = {};
        this.wide = 1;
        yield* this._wait(.8);
    }

    // Walks to the edge of the window and looks down
    *_peek() {
        const on = this.on && this.windows().find(q => q.w === this.on.w);
        if (!on)
            return;
        const r = this.r, d = this.x > on.x + on.W / 2 ? 1 : -1, far = d > 0 ? on.x + on.W - this.x : this.x - on.x;
        if (far > r * 9) {
            yield* this._stroll();
            return;
        }
        yield* this._walkTo(d > 0 ? on.x + on.W - r * .4 : on.x + r * .4);
        this.glance = [d, -1, this.T + 2.2];
        for (let t = 0; t < 2.1; t += yield) {
            const q = Math.min(1, t * 3), w = t > .7 ? 1 : 0;
            this.pose = {lean: d * (.20 * q + .07 * w * Math.sin(t * 15)), hands: [[.96, .05 + w * .22 * Math.sin(t * 21)], [.96, .05 - w * .22 * Math.sin(t * 21)]]};
        }
        this.pose = {};
        if (Math.random() < .5)
            yield* this._jump(d * r * 5, -330);
        else
            yield* this._walkTo(this.x - d * r * 2.5);
    }

    // Jumps to the bar at the top and hangs until his paws give way
    *_hangout() {
        const b = this.bounds(), h = this.y - b.t - this.r * .94;
        for (let t = 0; t < .7; t += yield) {
            this.pose = {comp: .5, lean: Math.sin(t * 34) * .08};
            this.glance = [0, 1, this.T + .4];
        }
        this.pose = {};
        this.hop(rnd(-60, 60), -Math.sqrt(2 * GR * (h + 30)), {grip: true});
        yield;
        while (this.crouch || (this.mode === 'air' && this.vy < 0))
            yield;
        if (this.mode !== 'bar') {
            yield* this._settle();
            return;
        }
        const T = rnd(2.5, 4.5);
        while (this.barT < T) {
            this.glance = [0, .5, this.T + 1.4];
            yield;
        }
        this.pose = {slip: 1};
        this.hooks.sound('slip');
        yield* this._wait(1);
        this.pose = {};
        this.mode = 'air';
        this.vx = this.av * this.r;
        this._oops();
    }

    // Runs in leaps when it is far
    *_dash(x) {
        for (let n = 0; n < 14 && Math.abs(x - this.x) > this.r * 2.4; n++) {
            const d = x - this.x;
            yield* this._jump(Math.sign(d) * Math.min(520, Math.abs(d) * 2.2), -470, {aim: null, sure: true});
        }
        yield* this._walkTo(x);
    }

    _edge(d) {
        const b = this.bounds();
        return !Main.layoutManager.monitors.some(m => this.y >= m.y && this.y < m.y + m.height && (d > 0 ? Math.abs(m.x - b.r) < 2 : Math.abs(m.x + m.width - b.l) < 2));
    }

    // The nearer side of the screen with no other monitor behind it
    _side() {
        const b = this.bounds(), near = this.x > (b.l + b.r) / 2 ? 1 : -1;
        return this._edge(near) ? near : this._edge(-near) ? -near : 0;
    }

    // Climbs the glass near the side of the screen, then slides down, jumps off with a somersault or goes hand over hand under the bar
    *_climb() {
        const r = this.r, b = this.bounds(), d = this.x > (b.l + b.r) / 2 ? 1 : -1;
        if (this.on)
            return;
        const X = (d > 0 ? b.r : b.l) - d * r * rnd(1.6, 3);
        yield* this._dash(X);
        this.glance = [0, 1, this.T + 1.4];
        for (let t = 0; t < .6; t += yield)
            this.pose = {comp: .5, lean: t > .15 ? Math.sin(t * 34) * .09 : 0};
        this.pose = {};
        this.hop(0, -760);
        yield;
        while (this.crouch || (this.mode === 'air' && this.vy < -60))
            yield;
        if (this.mode !== 'air') {
            yield* this._settle();
            return;
        }
        this.mode = 'wall';
        this.wall = {x: this.x, t: 0, T: .25, p: 0, rest: false, slide: false, v: 0};
        // splat against the glass
        this.sa = Math.PI / 2;
        this.sv += 3.2;
        const full = Math.random() < .55, goal = full ? b.t + r * 1.02 : b.t + (b.b - b.t) * rnd(.2, .55);
        let rest = rnd(1.6, 3.2);
        while (this.y > goal + 2) {
            this.glance = [0, .8, this.T + .3];
            rest -= yield;
            if (rest < 0) {
                // catches his breath and looks how high he is
                rest = rnd(2, 4);
                this.wall.rest = true;
                this.glance = [-d * .6, -1, this.T + 1];
                yield* this._wait(.9);
                this.wall.rest = false;
                this.wall.t = 0;
            }
        }
        const c = Math.random();
        if (full && c < .6) {
            // grabs the bar and goes hand over hand
            this.mode = 'bar';
            this.barT = 0;
            this.barX = this.x;
            this.av = 0;
            const T = rnd(3, 6);
            while (this.barT < T) {
                this.barV = this.barT < .45 ? 0 : -d * r * 1.15 * (.55 + .45 * Math.abs(Math.sin(this.barP * TAU)));
                this.glance = [-d * .7, .2, this.T + .3];
                yield;
            }
            this.barV = 0;
            this.pose = {slip: 1};
            this.hooks.sound('slip');
            yield* this._wait(.8);
            this.pose = {};
            this.mode = 'air';
            this.vx = this.av * r;
            this._oops();
        } else if (c < .8) {
            // the claws don't hold: slides down with a squeal
            Object.assign(this.wall, {slide: true, v: 0});
            this.hooks.sound('slide');
            this.wide = 1;
            while (this.y < b.b - r * 1.1) {
                this.wall.v = Math.min(430, this.wall.v + 260 * (yield));
                this.wide = 1;
                this.glance = [-d * .5, .1, this.T + .2];
                this.pose = {mouth: .55};
            }
            this.pose = {};
            this.mode = 'air';
            this.vy = 200;
            this._oops();
        } else {
            this.mode = 'air';
            this.vx = -d * 260;
            this.vy = -420;
            this.flip = {d: -d, t: 0, T: .62};
            yield* this._settle();
            this.happy = 1;
            this.until = this.T + 1;
            this.arms = .9;
            yield* this._wait(1);
        }
    }

    // Hides behind the edge of the screen and peeks whether you are looking
    *_lurk() {
        const r = this.r, d = this._side(), b = this.bounds(), wall = d > 0 ? b.r : b.l;
        if (!d || this.on)
            return;
        yield* this._dash(wall - d * r);
        this.ghost = true;
        const go = function* (x, quick) {
            while (Math.abs(x - this.x) > 1.5) {
                const dt = yield, s = Math.sign(x - this.x), v = Math.min(r * quick, Math.abs(x - this.x) * 9 + 12);
                this.x += s * v * dt;
                this.step += s * v * dt / (STRIDE / .6 * r * UNIT);
                this.pose = {lean: -s * .10};
            }
            this.pose = {};
        }.bind(this);
        yield* go(wall + d * r * 1.15, 3);
        for (let n = rnd(2, 4) | 0; n > 0; n--) {
            yield* this._wait(rnd(.8, 1.8));
            // one eye sticks out
            this.glance = [-d, .1, this.T + 2.6];
            yield* go(wall + d * r * rnd(.05, .3), 2.2);
            this.pose = {lean: -d * .12};
            yield* this._wait(rnd(.8, 1.6));
            if (n > 1)
                yield* go(wall + d * r * 1.15, 7);
        }
        yield* go(wall - d * r * 1.1, 3);
        this.ghost = false;
        this.wave = 1.4;
        yield* this._wait(1.4);
    }

    // Pointer near and at his height: runs up and tries to bat it
    *_hunt() {
        for (let n = 0; n < 3; n++) {
            const d = this.mouse[0] - this.x, s = Math.sign(d) || 1;
            if (Math.abs(d) > this.r * 14)
                break;
            this.wide = .6;
            if (Math.abs(d) > this.r * 2.2) {
                yield* this._jump(s * Math.min(280, Math.abs(d) * 1.5), -360);
            } else {
                for (let t = 0; t < .5; t += yield)
                    this.pose = {comp: .5, lean: Math.sin(t * 36) * .1};
                this.pose = {};
                this.arms = 1;
                this.happy = .5;
                yield* this._jump(0, -520);
                yield* this._wait(.25);
            }
        }
        if (Math.random() < .5)
            this.roll = 1.1;
        yield* this._wait(.8);
    }

    // Butterfly: he stares, he chases, and in the end it sits on his head
    *_butterfly() {
        const r = this.r, b = this.bounds(), side = pick([-1, 1]);
        let x = this.x + side * r * 7, y = this.y - r * 4, k = 0, leapt = 0;
        const T = rnd(6, 9);
        this.bug.show();
        for (let t = 0; t < T + 4.5; ) {
            const dt = yield;
            t += dt;
            k += dt;
            const land = t > T, away = t > T + 3;
            const tx = away ? this.x + side * r * 14 : land ? this.x : this.x + Math.sin(t * 1.1 + side) * r * 3.2, ty = away ? this.y - r * 12 : land ? this.y - r * 1.02 : this.y - r * (1.9 + .5 * Math.sin(t * 2.3));
            const e = Math.min(1, dt * (land && !away ? 5 : 1.6));
            x += (cl(tx, b.l + 15, b.r - 15) - x) * e;
            y += (Math.max(b.t + 12, ty) - y) * e + (land && !away ? 0 : Math.sin(k * 9) * .8);
            this.bug.set_position(x - 13, y - 10);
            this.bug.scale_x = land && !away && t > T + .7 ? .75 + .25 * Math.sin(k * 3) : .25 + .75 * Math.abs(Math.sin(k * 17));
            this.glance = [cl((x - this.x) / (r * 2), -1, 1), cl((this.y - y) / (r * 1.6), -1, 1), this.T + .2];
            if (land && !away && t > T + .7)
                this.pose = {smile: 1, sit: 0, hands: [[.74, -.42], [.74, -.42]]};
            else
                this.pose = away ? {hands: [[.80, -.36], [.93 + Math.sin(k * 13) * .04, .22]]} : {};
            if (!land && t < T - 1.4 && k > leapt && this.mode === 'stand' && !this.crouch && t > 1.2) {
                leapt = k + rnd(1.1, 1.9);
                this.arms = .7;
                this.hop(this.on ? 0 : cl((x - this.x) * 1.2, -260, 260), -rnd(380, 560));
            }
        }
        this.bug.hide();
        this.pose = {};
    }

    // Mood from -1 to 1: throwing spoils it, petting mends it, time evens it out
    _humor(dt, pet) {
        if (this.T - this.hourAt > 20) {
            const h = this.hour ?? new Date().getHours();
            this.hourAt = this.T;
            this.night = this.moods && (h >= 22 || h < 6);
        }
        this.humor = this.moods ? cl(this.humor * Math.exp(-dt / 1500) + (pet ? dt * .22 : 0), -1, 1) : 0;
        if (this.sulks && this.humor > -.15) {
            this.sulks = false;
            this.happy = 1;
            this.hooks.sulk(false);
        }
        if (this.music && !this.heard) {
            this.heard = true;
            if (this.dances && this.act > 0) {
                this.next = 0;
                this.idle = 0;
                this.tired = false;
                if (this.mood === 'sleep' && this.nap < Infinity)
                    this.wake();
                // drops everything to dance, unless he is hanging or flying right now
                if (this.play && this.grounded() && !this.crouch)
                    this._stop();
            }
        } else if (!this.music) {
            this.heard = false;
        }
    }

    // Reminds of himself by stomping, or opens his mouth at a file being dragged
    _urge(dt) {
        if (this.feed) {
            const [x, y] = this.feed, r = this.r, d = Math.hypot(x - this.x, y - this.y), q = cl(1.6 - d / (r * 3.2), 0, 1);
            this.glance = [cl((x - this.x) / (r * 3), -1, 1), cl((this.y - y) / (r * 3), -1, 1), this.T + .3];
            this.wide = Math.max(this.wide, .5 * q);
            const j = Math.sin(this.T * 17) * .04 * q;
            this.pose = {mouth: q, lean: cl((x - this.x) / (r * 14), -.12, .12), hands: [[.90, .02 + j + .16 * q], [.90, .02 - j + .16 * q]]};
            return;
        }
        this.nag += dt;
        this.idle = 0;
        // first he stomps without a break, then in bursts, to spare the battery
        const t = this.nag, on = this.moves && (t < 25 || t % 14 < 3);
        if (this.mode !== 'stand')
            return;
        if (on) {
            const p = t * 13, k = Math.max(0, Math.sin(p)), l = Math.max(0, -Math.sin(p));
            this.pose = {lean: Math.sin(p) * .07, bob: .03 * Math.abs(Math.cos(p)), hands: [[.93, .02 + .20 * l], [.93, .02 + .20 * k]], feet: [[0, .13 * k, 0], [0, .13 * l, 0]]};
            if (t % 4 < dt)
                this.hop(0, -420);
            // stomping is heard for a moment, then only as a short knock now and then, and not for ever
            if ((t < 3 || t < 90 && t % 14 < 1.2) && Math.floor(p / Math.PI) !== Math.floor((p - dt * 13) / Math.PI))
                this.hooks.sound('stomp', true);
        } else {
            this.pose = {hands: [[.60, -.36], [.60, -.36]], feet: [[0, 0, 0], [0, Math.max(0, Math.sin(t * 9)) * .05, 0]]};
        }
        this.glance = [0, .1, this.T + .3];
    }

    *_eating() {
        this.sa = Math.PI / 2;
        this.sv -= 4;
        this.hooks.sound('munch', true);
        for (let t = 0; t < 1.35; t += yield)
            this.pose = {mouth: Math.max(0, .15 + .5 * Math.sin(t * 19)), shut: 1, smile: t > .9, bob: Math.abs(Math.sin(t * 9.5)) * .03, hands: [[.46, -.10 + Math.sin(t * 19) * .03], [.46, -.10 - Math.sin(t * 19) * .03]]};
        // swallows
        this.pose = {shut: 1, smile: 1};
        this.sv += 4.5;
        this.hooks.sound('gulp', true);
        yield* this._wait(.4);
        this.happy = .8;
        this.until = this.T + .8;
        this.pose = {};
    }

    // Offended: turns away, crosses his arms and taps a foot
    *_sulk() {
        const d = pick([-1, 1]);
        if (!this.sulks) {
            this.sulks = true;
            this.hooks.sulk(true);
        }
        for (let t = 0, T = rnd(9, 16); t < T; t += yield) {
            const peek = t % 5 > 4.2;
            this.pose = {away: peek ? d * .25 : d * 1.05, grim: 1, hands: [[.36, -.20], [.36, -.24]], feet: d > 0 ? [[0, 0, 0], [0, Math.max(0, Math.sin(t * 10)) * .06, 0]] : [[0, Math.max(0, Math.sin(t * 10)) * .06, 0], [0, 0, 0]]};
        }
        this.pose = {};
    }

    // A beat from voice/rhythm: {bpm, conf, at, loud}
    beat(b) {
        if (!b) {
            this.rhythm = null;
            return;
        }
        const r = this.rhythm;
        // loudness against the rest of the track tells a chorus from the quiet before it
        b.avg = r ? r.avg + (b.loud - r.avg) * .04 : b.loud;
        b.sure = r ? r.sure + (b.conf - r.sure) * .3 : b.conf;
        this.rhythm = b;
    }

    // Beat counter: runs by itself and is gently nudged towards what is heard
    _count(dt) {
        const r = this.rhythm, w = (r?.bpm ?? 112) / 60;
        this.bt = (this.bt ?? 0) + dt * w;
        if (r && r.sure > .2) {
            // joints follow a pose with a delay, so he moves a moment before the beat
            const d = (GLib.get_monotonic_time() / 1e6 + .07 - r.at) * w - this.bt, off = d - Math.round(d);
            this.bt += off * Math.min(1, dt * (Math.abs(off) > .2 ? 9 : 4));
        }
        return this.bt;
    }

    // Dances to the rhythm, changing the move every eight beats; next to a bubble calmly, on the spot
    *_groove() {
        const x0 = this.x, r = this.r, end = this.T + rnd(35, 80), step = MOVES;
        let was = null, bar = null, m = null, dt = 0, from = this._count(0), last = null;
        while (this.music && (this.T < end || this.talking)) {
            const b = this._count(dt), n = Math.floor(b), f = b - n, R = this.rhythm;
            const now = Math.floor(b / 8), calm = this.talking || this.on?.cling || R && (R.sure < .3 || R.loud < R.avg * .5);
            if (now !== bar || calm && !m.calm) {
                bar = now;
                const all = step.filter(q => q !== m && (calm ? q.calm : !q.calm) && !(q.wide && this.on));
                m = pick(all);
                from = Math.floor(b / 8) * 8;
                last = this.x;
            }
            const hit = (1 - f) ** 2.2, up = Math.sin(f * Math.PI), sw = Math.cos(b * Math.PI);
            if (n !== was) {
                was = n;
                if (!calm) {
                    this.sa = Math.PI / 2;
                    this.sv += 1.9;
                }
            }
            const q = b - from;
            this.pose = {smile: 1, ...m({q, n: Math.floor(q), f, hit, up, sw})};
            if (m.wide && !calm) {
                // moves sideways and returns to where he began
                const B = this.bounds(), c = cl(last, B.l + r * 2.3, B.r - r * 2.3), k = Math.min(1, dt * 14);
                this.x += (c + Math.sin(q / 8 * TAU) * r * 1.1 - this.x) * k;
            }
            // a somersault to end the eight: lands right on the beat
            const w = (R?.bpm ?? 112) / 60, air = 560, T = .15 + 2 * air / GR;
            if (!calm && m.flip && q > 4 && (8 - q) / w < T && (8 - q) / w > T - .12) {
                this.pose = {};
                yield* this._jump(0, -air, {flip: pick([-1, 1])});
                this._count(T);
                dt = 0;
                bar = Math.round(this.bt / 8);
                from = bar * 8;
                m = pick(step.filter(v => v !== m && !v.calm && !(v.wide && this.on)));
                last = this.x;
                continue;
            }
            dt = yield;
        }
        this.pose = {};
        if (!this.on && Math.abs(this.x - x0) > r * 2)
            this.go(x0);
    }

    // Picks a game that suits the place; never the same one twice in a row
    _choose() {
        const spots = this.spots(), on = !!this.on, b = this.bounds(), [mx, my] = this.mouse;
        const cursor = Math.abs(mx - this.x) < this.r * 11 && Math.abs(my - this.y) < this.r * 3.5 && this.T - this.moved < 4;
        const all = [['_tour', spots.length ? 9 : 0], ['_stroll', 3], ['_sitdown', (on ? 3 : 1.5) * (this.night ? 3 : 1)], ['_peek', on ? 2.5 : 0], ['_climb', on ? 0 : spots.length ? 1.6 : 6], ['_lurk', on || !this._side() ? 0 : spots.length ? .7 : 2], ['_sulk', this.humor < -.5 ? 300 : 0], ['_dance', this.night ? .3 : 1.4], ['_flipping', this.night ? .3 : this.humor > .4 ? 3 : 1.6],
            ['_ball', on ? .4 : 1.6], ['_butterfly', 1.3], ['_squats', 1], ['_sneeze', .7], ['_yawn', this.night ? 7 : .6], ['_shake', .5], ['_hunt', cursor && !on ? 4 : 0],
            ['_hangout', this.y - b.t > this.r * 4 ? spots.length ? .9 : 1.6 : 0]].filter(([n, w]) => w && (n !== this.lastPlay || w > 20));
        let c = Math.random() * all.reduce((s, q) => s + q[1], 0);
        const n = (all.find(q => (c -= q[1]) < 0) ?? all[0])[0];
        this.lastPlay = n;
        this._start(this[n]());
    }

    _walls(b) {
        if (this.ghost)
            return;
        const r = this.r, side = (x, d) => {
            this.x = x;
            if (this.vx * d > 120) {
                this.sa = 0;
                this.sv += cl(Math.abs(this.vx) / 340, 0, 4.5);
                this.hooks.sound('pat', this.tossed);
            }
            this.vx = -d * Math.abs(this.vx) * .5;
            this.av = this.tumble || this.mode === 'roll' ? this.vx / (r * .9) : this.av;
            this.walk = null;
        };
        const next = d => Main.layoutManager.monitors.some(m => this.y >= m.y && this.y < m.y + m.height && (d > 0 ? Math.abs(m.x - b.r) < 2 : Math.abs(m.x + m.width - b.l) < 2));
        if (this.x < b.l + r * .9 && !next(-1))
            side(b.l + r * .9, -1);
        if (this.x > b.r - r * .9 && !next(1))
            side(b.r - r * .9, 1);
    }

    // Where feet and paws are, in drawing units from the body's centre (y up)
    _limbs(dt) {
        const u = this.r * UNIT, T = this.T, floor = -this.base() / u + .085, over = !!this.on && !this.on.cling, asleep = this.mood === 'sleep';
        const standing = this.mode === 'stand' && !this.on?.cling, side = Math.min(1, Math.abs(this.pace) / this.r);
        const sit = standing && !this.walk && !this.crouch && (asleep || this.still > 14 || this.tickle > .35 || this.pose.sit || this.ouch > .3) || this.oops ? 1 : 0, fun = this.held ? 0 : cl(this.tickle * 1.4 - .3, 0, 1);
        this.sit += (sit - this.sit) * Math.min(1, dt * 5);
        const e = k => 1 - Math.exp(-dt * k), ca = Math.cos(this.ang), sa = Math.sin(this.ang);
        // turn: from the body's frame to the screen; back: from the screen to the body's frame
        const turn = (x, y) => [x * ca + y * sa, -x * sa + y * ca], back = (x, y) => [x * ca - y * sa, x * sa + y * ca];
        for (let i = 0; i < 2; i++) {
            const g = i ? 1 : -1, f = this.feet[i];
            let x, y, a = 0, sole = 0, quick = 26, hip = null;
            if (standing) {
                const spread = .235 - .03 * side;
                x = g * spread;
                y = floor;
                if (this.walk && Math.abs(this.pace) > 2) {
                    const p = ((this.step + i * .5) % 1 + 1) % 1, dir = 1;
                    if (p < .6) {
                        x += STRIDE * (.5 - p / .6) * dir;
                    } else {
                        const q = (p - .6) / .4, z = q * q * (3 - 2 * q);
                        x += STRIDE * (z - .5) * dir;
                        y += Math.sin(q * Math.PI) * .12;
                        a = Math.sin(q * TAU) * .35 * Math.sign(this.pace);
                    }
                    quick = 1e3;
                }
                if (this.sit > .02) {
                    // sitting: on the ground he shows his soles, from a window's edge his legs dangle
                    const k = this.sit, w = asleep ? Math.sin(T * 1.1 + i * .5) * .12 : Math.sin(T * 2.7 + i * 2.6);
                    const to = over ? [g * .31 + .02 * w, -.925 + .03 * w, g * .30 + .20 * w, .50 + (asleep ? .5 : .42) * w] : [g * .37, -.655 + (asleep ? 0 : .012 * w), g * (.32 + .05 * w), 1];
                    x += (to[0] - x) * k;
                    y += (to[1] - y) * k;
                    a += (to[2] - a) * k;
                    sole = Math.max(0, to[3]) * k;
                }
            } else {
                // in the air they hang and trail behind the movement, before landing they reach for the ground
                const down = cl(this.vy / 700, 0, 1);
                x = g * .24 - cl(this.vx / 1500, -.16, .16) + (this.held ? Math.sin(T * 9 + i * 2.6) * .035 : this.on?.cling ? Math.sin(T * 3.4 + i * Math.PI) * .045 : 0);
                y = -.94 - .05 * down + (this.held ? .02 : this.on?.cling ? Math.max(0, Math.sin(T * 3.4 + i * Math.PI)) * .05 : 0);
                a = -g * .25 * (1 - down);
                quick = 15;
                if (this.oops) {
                    // paddles in panic, then sticks them out in front
                    const z = this.hang > 0 ? 1 : .4;
                    x = g * .34 + Math.sin(T * 32 + i * Math.PI) * .10 * z;
                    y = -.76 + Math.cos(T * 32 + i * Math.PI) * .07 * z;
                    a = g * .3;
                    sole = this.hang > 0 ? 0 : .9;
                    quick = 30;
                } else if (this.mode === 'wall') {
                    // soles pressed to the glass, crosswise to the paws
                    const w = this.wall, [o, up] = w.slide ? [.05 * g, 0] : step(w.p + i * .5 + .5, PULL * .8);
                    x = g * (.40 - up * .03) - (this.x - w.x) / u;
                    y = -.66 + o + (w.slide ? Math.sin(T * 33 + i * 2) * .012 : 0);
                    a = g * .30;
                    sole = 1;
                    quick = w.t < .16 ? 34 : 1e3;
                } else if (this.mode === 'bar') {
                    x = g * .20 - this.av * .05 + Math.sin(T * 5 + i * Math.PI) * .03;
                    y = -.95;
                }
            }
            const more = this.pose.feet?.[i];
            if (more && standing) {
                x += more[0];
                y += more[1];
                a += more[2];
            }
            if (fun > 0) {
                // kicks with laughter
                const q = Math.sin(T * 23 + i * Math.PI);
                x += g * .05 * fun;
                y += Math.max(0, q) * .15 * fun;
                a += -g * q * .30 * fun;
                quick = 40;
            }
            hip ??= turn(g * .25, -.52);
            f.hx += (hip[0] - f.hx) * e(60);
            f.hy += (hip[1] - f.hy) * e(60);
            f.x += (x - f.x) * e(quick);
            f.y += (y - f.y) * e(quick);
            f.a += (a - f.a) * e(18);
            f.s += (sole - f.s) * e(this.oops ? 20 : 11);
            mend(f, {x: g * .235, y: -.94, a: 0, s: 0, hx: g * .25, hy: -.52});
        }
        this.arms = Math.max(0, this.arms - dt);
        this.wave = Math.max(0, this.wave - dt);
        for (let i = 0; i < 2; i++) {
            const g = i ? 1 : -1, h = this.hands[i];
            // loose at his sides, breathing lightly
            let x = .80, y = -.36 + Math.sin(T * 2.6 + i) * .008, quick = 13, held = false, root = null, pad = 0;
            if (this.oops)
                [x, y, quick] = [.95, .20 + Math.sin(T * 27 + i * 2) * .20, 30];
            else if (this.ouch > 0)
                [x, y] = this.ouch > 1.5 ? [.84, -.52] : [.60, -.42];
            else if (this.mode === 'bar') {
                if (this.pose.slip && i === 0) {
                    // one paw slips off first
                    [x, y, quick] = [.96, .1 + Math.sin(T * 22) * .2, 20];
                } else {
                    // a shuffling step: the leading paw reaches out, the other catches up; they never cross
                    const dir = Math.sign(this.barV) || 1, [o, up] = this.barV ? step(this.barP + i * .5, REACH) : [0, 0];
                    [x, y] = back((this.barX - this.x) / u + g * .76 + dir * o, (this.y - this.bounds().t) / u + .01 - up * .17);
                    root = back(g * .63 + dir * o * .25, .40);
                    [x, quick, held] = [g * x, this.barT < .2 ? 30 : 1e3, true];
                }
            } else if (this.jab?.stuck && g !== this.jab.g) {
                // the paw at the button: two quick taps, then it rests there
                const j = this.jab, tap = j.t < .5 ? Math.abs(Math.sin(j.t * TAU * 2)) * .13 : .1;
                [x, y] = back((j.x - this.x) / u + j.g * tap, (this.y - j.y) / u);
                [x, quick, held] = [g * x, 40, true];
            } else if (this.mode === 'wall') {
                // one paw holds the glass, the other reaches higher; each on its own side
                const w = this.wall, [o, up] = w.slide ? [.12 + g * .04, 0] : step(w.p + i * .5, PULL);
                [x, y] = back(g * (.80 - up * .05) - (this.x - w.x) / u, .36 + o + (w.slide ? Math.sin(T * 37 + i * 2) * .012 : 0));
                [x, quick, held, pad] = [g * x, w.t < .16 ? 34 : 1e3, true, 1];
            } else if (this.pose.hands)
                [x, y, quick] = [...this.pose.hands[i], 24];
            else if (asleep)
                [x, y] = [.46, -.38];
            else if (this.held)
                [x, y] = [.95, .06 + Math.sin(T * 11 + i * 2.4) * .06];
            else if (this.arms > 0 && this.happy > .3)
                [x, y] = [.93, .22 + Math.sin(T * 14 + i) * .05];
            else if (this.mode === 'air')
                [x, y] = this.vy < 0 ? [.82, -.42] : [.98, .08];
            else if (this.comp > .3 && !this.crouch || this.arms > 0)
                [x, y] = [.97, -.02];
            else if (this.crouch)
                [x, y] = [.76, -.46];
            else if (this.walk)
                [x, y] = [.81 + Math.sin(this.step * TAU + i * Math.PI) * .05 * g, -.36 + Math.cos(this.step * TAU + i * Math.PI) * .06];
            else if (this.mood === 'work' || this.mood === 'look')
                [x, y] = [.40, -.41 + Math.sin(T * 13 + i * Math.PI) * .045];
            else if (this.mood === 'wait')
                [x, y] = [.66, -.42];
            else if (this.sit > .5)
                [x, y] = [.56, -.44];
            if (i === 1 && this.wave > 0 && this.mode === 'stand')
                [x, y, quick] = [.95 + Math.sin(T * 13) * .06, .20 - Math.sin(T * 13) * .03, 18];
            if (fun > .1) {
                x = .93 + Math.sin(T * 21 + i * 1.7) * .05;
                y = .08 + Math.sin(T * 24 + i * 2.4) * .24 * fun;
                quick = 34;
            }
            h.x += (g * x - h.x) * e(quick);
            h.y += (y - h.y) * e(quick);
            h.held = held;
            h.pad = (h.pad ?? 0) + (pad - (h.pad ?? 0)) * e(16);
            if (!root) {
                // a raised paw goes up together with the shoulder instead of stretching
                const z = cl((h.y + .25) / .85, 0, 1), up = z * z * (3 - 2 * z);
                root = [g * (.64 - .05 * up), -.13 + .50 * up];
            }
            const k = e(60);
            h.rx += (root[0] - h.rx) * k;
            h.ry += (root[1] - h.ry) * k;
            mend(h, {x: g * .80, y: -.36, pad: 0, rx: g * .64, ry: -.13});
        }
    }

    _mind(dt, ws) {
        this.T += dt;
        this.idle += dt;
        this.blink -= dt;
        this.roll = Math.max(0, this.roll - dt);
        this.dizzy = Math.max(0, this.dizzy - dt * .8);
        this.touch *= Math.exp(-dt * 1.1);
        this.tickle = Math.max(0, this.tickle - dt * .75);
        this.pets = this.T - this.petAt < .2 ? Math.min(.8, this.pets + dt) : Math.max(0, this.pets - dt * 1.5);
        this.rub = this.T - this.rubAt < .2 ? Math.min(RUB + .4, this.rub + dt) : Math.max(0, this.rub - dt * 1.5);
        this.giggle = this.tickle > .5 ? this.giggle + dt : 0;
        if (this.tickle > .5 && this.T > (this.laughs ?? 0)) {
            this.laughs = this.T + 1.3;
            this.hooks.sound('giggle', true);
        }
        if (this.giggle > 1.6) {
            this.giggle = -30;
            this.hooks.tickled();
        }
        this.wide *= this.mood === 'look' || this.mood === 'listen' ? 1 : Math.exp(-dt * .8);
        const hurt = this.ouch > 0;
        this.ouch = this.held ? 0 : Math.max(0, this.ouch - dt);
        if (hurt && !this.ouch && this.moves && this.mood === 'idle' && !this.held && !this.busy && this.mode === 'stand')
            this._start(this._shake());
        // while you are at the computer he plays for longer and only takes short naps
        const here = GLib.get_monotonic_time() - (this.seen ?? 0) < this.sleepAfter * 1e6;
        if (this.mood === 'idle' && !this.held && !this.busy && !this.talking && !this.play && this.grounded() && this.ouch <= 0 && this.idle > this.sleepAfter * (here ? 1 + (this.night ? .6 : 2.5) * this.act : 1) && !this.nag && !this.feed && !(this.music && this.dances && here)) {
            if (this.tired) {
                this.tired = false;
                this.mood = 'sleep';
                this.nap = this.idle + rnd(45, 100) * (1.6 - this.act) * (this.night ? 4 : 1);
            } else {
                this.tired = true;
                if (this.moves)
                    this._start(this._yawn());
            }
        }
        if (this.mood === 'sleep' && this.idle > this.nap && this.act > 0 && GLib.get_monotonic_time() - (this.seen ?? 0) < 2e7) {
            this.wake();
            this.wide = 0;
            this._start(this._yawn());
        }
        const pet = (this.touch > .45 || this.tickle > .3) && !this.held && this.mood !== 'sleep';
        if (pet) {
            this.idle = 0;
            this.until = this.T + .5;
        }
        const glad = this.T < this.until || pet;
        this.happy += ((glad ? 1 : 0) - this.happy) * Math.min(1, dt * (glad ? 7 : 5));
        const party = this.music && this.dances && this.act > 0;
        this.grooves = !!this.play && this.lastPlay === '_groove';
        const free = !this.busy && !this.held && (!this.talking || party) && !pet && this.mood === 'idle' && !this.isDocked && this.grounded();
        const may = !this.busy && !this.held && (!this.talking || party && this.grooves) && !pet && this.mood === 'idle' && !this.isDocked && this.ouch <= 0;
        if (this.play && (!may || this.nag || this.feed))
            this._stop();
        this._humor(dt, pet);
        if (this.nag || this.feed)
            this._urge(dt);
        else if (this.urged)
            this.pose = {};
        this.urged = !!(this.nag || this.feed);
        if (this.play) {
            try {
                const g = this.play;
                if (g.next(dt).done && this.play === g)
                    this._stop();
            } catch (e) {
                logError(e, 'archeon');
                this._stop();
            }
        } else if (free && !this.nag && !this.feed && this.ouch <= 0 && this.act > 0 && !this.tired && (this.next -= dt) < 0) {
            this.next = (rnd(.8, 3.5) + 14 * (1 - this.act) ** 2) * (this.night ? 2.6 : this.humor > .4 ? .7 : 1);
            if (party) {
                // with music hardly any breaks; with you away he rests more often
                this.next = here ? rnd(.1, .6) : rnd(5, 15);
            }
            if (party && (this.talking || this.humor >= -.5 && (this.lastPlay !== '_groove' || Math.random() < .75))) {
                this.lastPlay = '_groove';
                this._start(this._groove());
            } else {
                this._choose();
            }
        }
        this.still = this.mode === 'stand' && !this.walk && !this.crouch && !this.busy && !this.play ? this.still + dt : 0;
        // at work he paces back and forth, like somebody thinking
        if (this.mood === 'work' && this.mode === 'stand' && !this.walk && !this.on?.cling && (this.next -= dt) < 0) {
            this.next = rnd(.8, 2.4);
            this.home ??= this.x;
            this.go(this.home + pick([-1, 1]) * rnd(this.r * .6, this.r * 1.6));
        } else if (this.mood !== 'work') {
            this.home = null;
        }
        const near = [cl((this.mouse[0] - this.x) / 340, -1, 1), cl(-(this.mouse[1] - this.y) / 340, -1, 1)];
        let [gx, gy] = near;
        if (this.mood === 'look' || this.mood === 'work')
            [gx, gy] = [Math.sin(this.T * 1.3) * .35, this.on?.cling ? .2 : -.75];
        else if (this.mood === 'wait')
            [gx, gy] = [near[0], .1];
        else if (this.mood === 'sleep')
            [gx, gy] = [0, -.5];
        else if (this.glance && this.T < this.glance[2])
            [gx, gy] = this.glance;
        // walking, he looks where he is going
        if (this.walk && !this.walk.brisk)
            [gx, gy] = [Math.sign(this.pace) * .95, -.1];
        const k = Math.min(1, dt * 7);
        // with raised paws he turns his head less, or they would cover his eyes; he looks with the eyes alone then
        const turn = this.mode === 'bar' || this.pose.hands || this.tickle > .3 ? .12 : this.wave > 0 || this.arms > 0 || this.oops || this.mode === 'wall' || this.held ? .20 : .42;
        this.yaw += (gx * turn - this.yaw) * k * (turn < .4 ? 1.4 : .6);
        this.pit += (gy * .30 - this.pit) * k * .6;
        if (this.hang > 0)
            [gx, gy] = this.hang > .2 ? [0, -1] : [0, .1];
        if (this.pose.turn !== undefined)
            this.yaw = this.pose.turn;
        else
            this.yaw = near0(this.yaw);
        if (this.pose.away)
            this.yaw += (this.pose.away - this.yaw) * Math.min(1, dt * (this.grooves ? 16 : 7));
        if (this.pose.nod !== undefined)
            this.pit += (this.pose.nod - this.pit) * Math.min(1, dt * 20);
        let ex = gx * .34, ey = gy * .26;
        if (this.roll > 0) {
            const a = (1.1 - this.roll) / 1.1 * Math.PI;
            ex = -Math.cos(a) * .5;
            ey = Math.sin(a) * .62;
        }
        if (this.dizzy > .15) {
            ex = Math.cos(this.T * 11) * .36;
            ey = Math.sin(this.T * 11) * .36;
        }
        const ear = this.mood === 'sleep' ? -.8 : this.mode === 'bar' ? -.9 : this.held ? -.5 : this.roll > 0 ? -.35 : this.wide;
        this.ear += (ear - this.ear) * Math.min(1, dt * 9);
        this._eyes(dt, ex, ey);
    }

    _eyes(dt, ex, ey) {
        const Y = this.Y, m = this.look.mean / 100, asleep = this.mood === 'sleep';
        const smile = this.pose.smile || this.T < this.until || ((this.touch > .45 || this.tickle > .3) && !this.held && !asleep);
        const free = this.roll <= 0 && this.dizzy <= .15 && !asleep;
        const spr = (v, k, t, K, D, h) => {
            Y[k] += ((t - Y[v]) * K - Y[k] * D) * h;
            Y[v] += Y[k] * h;
        };
        Y.sac -= dt;
        const jump = Math.hypot(ex - Y.hx, ey - Y.hy);
        if (!free || jump > .10 || Y.sac < 0) {
            if (free && jump > .42 && Y.bl < 0 && Math.random() < .7)
                Y.bl = 0;
            Y.hx = ex;
            Y.hy = ey;
            if (Y.sac < 0) {
                Y.sac = rnd(.45, 1.9);
                Y.ox = rnd(-.055, .055);
                Y.oy = rnd(-.04, .04);
            }
        }
        const f = free ? 1 : 0, K = this.roll > 0 ? 260 : 620, D = this.roll > 0 ? 30 : 34;
        for (let i = 0; i < 3; i++) {
            spr('gx', 'vx', Y.hx + Y.ox * f, K, D, dt / 3);
            spr('gy', 'vy', Y.hy + Y.oy * f, K, D, dt / 3);
        }
        let top = 1.20 - m * 1.10 + this.wide, tilt = m * .50 * (1 - Math.min(1, this.wide)), q = m * .18, c = [0, 0], s = 0;
        let pu = 1 + this.wide * .28, sc = 1 + this.wide * .09, br = m > .6 ? (m - .6) * 1.6 : 0, as = m * .14;
        if (this.night && !asleep)
            top = Math.min(top, .62 + this.wide * .6 + Math.sin(this.T * .37) * .12);
        const grim = cl(-this.humor - .25, 0, .75);
        if (grim > 0)
            [top, tilt, br] = [Math.min(top, 1.1 - grim * .7), Math.max(tilt, grim * .5), Math.max(br, grim)];
        if (this.pose.grim)
            [top, tilt, br] = [.42, .40, 1];
        if (this.mood === 'look')
            [pu, br] = [1.25, 0];
        if (this.mood === 'wait')
            [br, as, tilt, top] = [.9, .55, .16, Math.min(top, .55)];
        if (this.roll > 0)
            [top, tilt, q, br] = [1.2, 0, 0, .8];
        if (this.held || this.oops || this.pose.slip)
            [top, tilt, pu, sc, q, br, as] = [1.3, -.32, .62, 1.12, 0, .9, 0];
        if (this.touch > .12 && !this.held && !asleep)
            [pu, top, tilt, q, br] = [1.45, Math.max(top, .95), tilt * .3, .25, 0];
        if (smile)
            [c, s, br] = [[1, 1], 1, 0];
        if (asleep) {
            [c, s, br] = [[1, 1], 0, 0];
            const z = this.T % 11;
            if (z > 9.2 && z < 10.4)
                c[0] = .55;
        }
        if (this.ouch > 0 && this.ouch < 1.9)
            [top, tilt, br, pu] = [.62, .42, 1, .8];
        if (this.pose.shut && !smile)
            [c, s, br] = [[1, 1], 0, 0];
        if (this.dizzy > .15)
            [top, q, sc, c, br] = [1.2, 0, 1.06, [0, 0], 0];
        const e = k => 1 - Math.exp(-dt * k);
        Y.top[0] += (top - Y.top[0]) * e(16);
        Y.top[1] += (top + as - Y.top[1]) * e(16);
        Y.tilt += (tilt - Y.tilt) * e(12);
        Y.q += (q - Y.q) * e(12);
        Y.s += (s - Y.s) * e(s ? 26 : Math.max(...Y.c) > .5 ? 9 : 30);
        for (let i = 0; i < 2; i++)
            Y.c[i] += (c[i] - Y.c[i]) * e(c[i] > Y.c[i] ? asleep ? 5 : 19 : asleep ? 4 : 13);
        spr('pu', 'pv', pu, 240, 20, dt);
        spr('sc', 'sv', sc, 300, 18, dt);
        Y.dz += ((this.dizzy > .15 ? 1 : 0) - Y.dz) * e(14);
        Y.br += (br - Y.br) * e(11);
        if (Y.bl < 0 && this.blink < 0 && c[0] < .5) {
            Y.bl = 0;
            this.blink = rnd(1.9, 5.6);
            Y.dbl = Math.random() < .22;
        }
        let b = 0;
        if (Y.bl >= 0) {
            Y.bl += dt;
            const p = Y.bl;
            b = p < .075 ? (p / .075) ** 1.6 : p < .115 ? 1 : p < .30 ? (1 - (p - .115) / .185) ** 2 : 0;
            if (p > .30) {
                Y.bl = -1;
                if (Y.dbl) {
                    Y.dbl = false;
                    this.blink = .05;
                }
            }
        }
        Y.out = Y.c.map(v => Math.max(v, b));
    }

    // Sets a property of an actor only when it changed: asking Clutter each time is what costs
    _put(actor, what, ...v) {
        const was = (this.given ??= new Map()).get(actor) ?? this.given.set(actor, {}).get(actor);
        if (was[what]?.every((x, i) => x === v[i] || Math.abs(x - v[i]) < 1e-5))
            return;
        was[what] = v;
        if (typeof actor[`set_${what}`] === 'function' && v.length > 1)
            actor[`set_${what}`](...v);
        else
            actor[what] = v[0];
    }

    _draw(ws) {
        const r = this.r, w = this.look.size * FIT, b = this.bounds(), Y = this.Y, L = this.look;
        this._put(this.root, 'visible', true);
        this._put(this.body, 'position', this.x - w / 2, this.y - w / 2);
        this._put(this.body, 'scale', Math.max(.01, this.k), Math.max(.01, this.k));
        this._put(this.hit, 'visible', !this.isDocked);
        this._put(this.hit, 'size', r * 2, r * 2.15);
        this._put(this.hit, 'position', this.x - r, this.y - r);
        let gy = b.b;
        for (const q of ws) {
            if (this.x > q.x && this.x < q.x + q.W && q.y >= this.y + r * .6 && q.y < gy && q.y - r * 2.1 > b.t && this._clear(q, this.x, ws))
                gy = q.y;
        }
        const hh = Math.max(0, gy - this.y - this.base()), sc = 1 / (1 + hh / 130);
        this._put(this.shade, 'visible', !this.isDocked && !this.on?.cling && this.mode !== 'wall' && this.mode !== 'bar' && !this.ghost);
        this._put(this.shade, 'size', r * 1.9, r * .34);
        this._put(this.shade, 'position', this.x - r * .95, gy - r * .19);
        this._put(this.shade, 'scale', 1.1 - sc * .15, 1);
        this._put(this.shade, 'opacity', 255 * sc * .8);

        const br = this.mood === 'sleep' ? Math.sin(this.T * 1.7) * .035 : Math.sin(this.T * 2.6) * .012;
        const c = Math.cos(-this.sa), n = Math.sin(-this.sa), A = 1 / (1 - this.sq), P = 1 / (1 + this.sq * .62), kb = 1 - br;
        const ca = Math.cos(this.ang), sa = Math.sin(this.ang), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pit), sp = Math.sin(this.pit);
        const mul = (p, q) => p.map(v => q[0].map((_, j) => v[0] * q[0][j] + v[1] * q[1][j] + v[2] * q[2][j]));
        const M = mul([[1, 0, 0], [0, cp, -sp], [0, sp, cp]], mul([[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]], [[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]]));
        const u = this.fx, m = L.mean / 100;
        u.u('pxs', 3 / (w * (this.body.get_resource_scale() || 1)));
        u.u('t', this.T % 1000);
        u.u('ear', this.ear);
        u.u('fl', L.fur / 100);
        u.u('es', L.eye / 100);
        u.u('happy', this.happy);
        u.u('mean', m);
        u.u('wide', cl(this.wide, 0, 1));
        u.u('ang', this.ang % (Math.PI * 2));
        u.u('mouth', Math.max(.35, m * 2) * (1 - this.happy));
        for (let i = 0; i < 3; i++)
            u.u(`R${i}`, M[0][i], M[1][i], M[2][i]);
        const o = c * n * (A - P) * kb;
        u.u('Qv', (c * c * A + n * n * P) * kb, o, o, (n * n * A + c * c * P) * kb);
        u.u('comb', this.cx, this.cy, 0);
        // paws are worked out in the screen's frame, so they go through the same squash as the body
        const q00 = (c * c * A + n * n * P) * kb, q11 = (n * n * A + c * c * P) * kb, ext = cl(this.leg, 0, 1), roots = [], hips = [];
        const turn = (x, y) => [x * ca + y * sa, -x * sa + y * ca];
        for (let i = 0; i < 2; i++) {
            const f = this.feet[i], h = this.hands[i], S = i ? 'R' : 'L';
            const len = Math.hypot(h.x - h.rx, h.y - h.ry), q = Math.min(1, (h.held ? .54 : ARM) / Math.max(len, .01));
            let [hx, hy] = turn(h.rx + (h.x - h.rx) * q, h.ry + (h.y - h.ry) * q);
            // the grip is a place on the screen, so it takes in the squash of the body too
            if (h.held)
                [hx, hy] = [hx * q00 + hy * o, hx * o + hy * q11];
            roots.push(...turn(h.rx, h.ry));
            hips.push(f.hx, f.hy);
            u.u(`foot${S}`, f.x * q00 + f.y * o, f.x * o + f.y * q11, f.a, ext);
            u.u(`hand${S}`, hx, hy, h.pad ?? 0, ext);
        }
        u.u('arms', ...roots);
        u.u('hips', ...hips);
        u.u('sole', this.feet[0].s, this.feet[1].s);
        u.u('iris', ...L.iris);
        u.u('touch', this.tx, this.ty, this.touch, 0);
        u.u('tdir', -this.tdx, -this.tdy);
        u.u('gaze', Y.gx, Y.gy);
        u.u('lid', Y.top[0], Y.top[1]);
        u.u('shut', Y.out[0], Y.out[1]);
        const open = this.oops ? .7 : this.pose.mouth ?? 0;
        this.laugh = (this.laugh ?? 0) + ((this.tickle > .35 && !this.held ? .65 + .35 * Math.sin(this.T * 22) : open) - (this.laugh ?? 0)) * .35;
        u.u('eA', this.laugh, Y.tilt, Y.q, Y.s);
        u.u('eP', Math.max(.4, Y.pu), Y.sc, Y.dz, Y.br);
        u.queue_repaint();
        this.hooks.placed();
    }

    destroy() {
        this._cancelDrag();
        this._halt();
        this.on = null;
        this._seat();
        this.s.disconnect(this._sid);
        this._scale.disconnect(this._scid);
        this.root.destroy();
    }
}
