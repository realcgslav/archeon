// Lets Archeon loose on the page. The body is gnome/pet.js as it is on the desktop; this file plays the part of gnome/main.js:
// it gives him settings, windows, a bubble and something to say.
import {Pet} from './gnome/pet.js';
import en from './gnome/locale/en.js';
import * as Main from './stand-in/main.js';
import {desk} from './desk.js';
import {draggable} from './drag.js';
import {sounds} from './sounds.js';

const $ = (q, el = document) => el.querySelector(q);
const pick = a => a[Math.random() * a.length | 0];
const later = (ms, f) => setTimeout(f, ms);
const {world, origin} = Main;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(max-width: 700px)');
const HIDDEN = 'archeon-asleep';

// Same names as in gnome/schemas. Livelier than the default, because a visit is short, and with a slightly meaner look
const settings = () => ({
    values: {size: small.matches ? 74 : 100, fur: 100, eye: 94, mean: 32, activity: calm.matches ? 0 : 78, 'sleep-after': 60, iris: 'ice', 'music-dance': true, moods: true},
    watchers: [],
    get_int(k) {
        return this.values[k];
    },
    get_string(k) {
        return this.values[k];
    },
    get_boolean(k) {
        return this.values[k];
    },
    set(k, v) {
        if (this.values[k] !== v) {
            this.values[k] = v;
            this.watchers.forEach(f => f());
        }
    },
    connect(_n, f) {
        return this.watchers.push(f);
    },
    disconnect() {},
});

// Where the letters of his name can be stood on, in em: from the font's own outlines
const LETTERS = [[0, .25, .51, .728], [1, .04, .38, .515], [2, .05, .53, .525], [3, .04, .23, .728], [3, .23, .57, .52], [4, .04, .54, .525], [5, .04, .56, .525], [6, .04, .57, .525]];

const letters = () => {
    const word = $('.word'), all = [...word.querySelectorAll('i')], line = $('b', word);
    return LETTERS.map(([i, from, to, up]) => new Main.Block(all[i], () => {
        const em = parseFloat(getComputedStyle(word).fontSize), x = all[i].getBoundingClientRect().x, base = line.getBoundingClientRect().bottom;
        return {x: x + from * em, y: base - up * em, width: (to - from) * em, height: up * em};
    }));
};

const bubble = layer => {
    const el = document.createElement('div');
    el.className = 'says';
    layer.append(el);
    let timer = 0, w = 0, h = 0;
    const me = {
        on: false,
        say(text, {sec = 4, actions = []} = {}) {
            clearTimeout(timer);
            el.textContent = text;
            if (actions.length) {
                const row = document.createElement('div');
                row.className = 'do';
                for (const [label, f] of actions) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.tabIndex = -1;
                    b.textContent = label;
                    b.onclick = () => {
                        me.close();
                        f();
                    };
                    row.append(b);
                }
                el.append(row);
            }
            [w, h] = [el.offsetWidth, el.offsetHeight];
            el.classList.add('on');
            me.on = true;
            timer = later(sec * 1000, me.close);
        },
        close() {
            clearTimeout(timer);
            me.on = false;
            el.classList.remove('on');
        },
        place(pet) {
            if (!me.on)
                return;
            const W = document.documentElement.clientWidth, top = origin() + world.bar + 8, r = pet.r;
            let x = Math.min(W - w - 12, Math.max(12, pet.x - w / 2)), y = pet.y - r * 1.42 - h;
            if (y < top) {
                // no room above him: beside him, where there is more of it
                y = Math.max(top, pet.y - h / 2);
                x = pet.x > W / 2 ? pet.x - r * 1.3 - w : pet.x + r * 1.3;
                if (x < 12 || x + w > W - 12)
                    [x, y] = [Math.min(W - w - 12, Math.max(12, pet.x - w / 2)), pet.y + r * 1.3];
            }
            el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
        },
    };
    return me;
};

const live = async () => {
    const layer = document.createElement('div'), button = $('#sleep'), icon = $('img', button);
    layer.id = 'layer';
    layer.setAttribute('aria-hidden', 'true');
    world.calm = calm.matches;
    layer.classList.toggle('calm', world.calm);
    Main.start();
    const conf = settings(), sound = sounds($('#sound')), says = bubble(layer);
    let pet = null, fell = -1e9, look = 0, clicks = 0;

    const say = (t, o) => says.say(t, o);
    const quiet = () => !says.on && !pet.busy && !pet.held && !pet.isDocked;
    const wake = () => {
        pet.pause(false);
        if (pet.isDocked)
            pet.undock();
        pet.wake();
    };
    const awake = on => {
        $('span', button).textContent = on ? 'Put him to sleep' : 'Wake him up';
        icon.src = `gnome/icon${on ? '' : '-sleep'}.svg`;
        try {
            on ? localStorage.removeItem(HIDDEN) : localStorage.setItem(HIDDEN, '1');
        } catch {}
    };

    pet = new Pet(conf, {
        sound,
        click: () => {
            // he has no brain on a web page, and says so
            if (clicks++ % 2)
                say(en.help.noPi, {sec: 9, actions: [['Try that', () => ($('#desk').scrollIntoView(), $('#order').focus({preventScroll: true}))]]});
            else
                say(en.noPi, {sec: 7, actions: [[en.howTo, () => $('#install').scrollIntoView()]]});
            pet.eyeroll();
        },
        // the desktop asks a model what it sees; the page only knows its own blocks
        dropped: w => {
            const text = w.el.closest('[data-say]')?.dataset.say ?? 'I am standing on my own name. As it should be.';
            clearTimeout(look);
            pet.busy = true;
            pet.mood = 'look';
            say(pick(en.look), {sec: 2});
            look = later(1300, () => {
                pet.busy = false;
                pet.mood = 'idle';
                if (!pet.held)
                    say(text, {sec: 4.5});
                look = later(3200, () => pet.release());
            });
        },
        thrown: () => later(1300, () => !pet.isDocked && !says.on && say(pick(en.thrown), {sec: 4})),
        fell: () => {
            const n = performance.now();
            if (says.on || n - fell < 25e3)
                return;
            fell = n;
            later(1500, () => quiet() && say(pick(en.fell), {sec: 3}));
        },
        sulk: on => !pet.isDocked && say(pick(on ? en.sulk : en.forgive), {sec: 4}),
        tickled: () => quiet() && say(pick(en.tickle), {sec: 3}),
        lifted: () => {
            clearTimeout(look);
            pet.busy = false;
            pet.mood = 'idle';
            says.close();
        },
        docked: on => {
            says.close();
            awake(!on);
        },
        iconPos: () => {
            const b = icon.getBoundingClientRect();
            return [b.x + b.width / 2, b.y + b.height / 2 + origin()];
        },
        menu: () => say('', {sec: 6, actions: [[en.mSleep, () => pet.sleep()], [en.mIn, () => pet.dock()]]}),
        placed: () => {
            if (!pet)
                return;
            // On a block he belongs to the page and scrolls with it, to the pixel; otherwise he belongs to the glass
            const rides = !!pet.on && !pet.held;
            layer.style.position = rides ? 'absolute' : 'fixed';
            layer.style.transform = `translateY(${(rides ? scrollY : 0) - origin()}px)`;
            // a jump to another chapter is one very fast frame of scrolling; no need to shoot him into space
            if (pet.mode === 'air' && !pet.held && Math.abs(pet.vy) > 2300)
                pet.vy = Math.sign(pet.vy) * 2300;
            says.place(pet);
            // with reduced motion he stays where he is; out of sight he doesn't have to breathe either
            if (world.calm && !pet.held && (pet.y + pet.r * 2 < scrollY || pet.y - pet.r * 2 > scrollY + innerHeight))
                pet.pause(true);
        },
    });
    layer.append(pet.root.el);
    pet.hit.el.classList.add('touch');
    // a finger on him interrupts his games, or he would hop out from under it before the belly rub starts
    pet.hit.el.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch') {
            pet._stop();
            pet.next = Math.max(pet.next, 2.5);
        }
    });
    layer.append(layer.querySelector('.says'));
    document.body.append(layer);
    // until his fur is ready the picture stands in for him; without WebGL it stays
    await pet.fx.ready;

    world.blocks = [...letters(), ...[...document.querySelectorAll('[data-win]')].map(el => new Main.Block(el))];

    // The picture of him in the headline comes to life where it stands
    const still = $('.still').getBoundingClientRect(), x = still.x + still.width / 2;
    const on = pet.windows().filter(w => x > w.x - 1 && x < w.x + w.W + 1).sort((a, b) => a.y - b.y)[0];
    pet.start();
    pet.motion(!calm.matches);
    pet.hour = 12;
    let asleep = false;
    try {
        asleep = !!localStorage.getItem(HIDDEN);
    } catch {}
    if (asleep) {
        pet.dock();
    } else if (on && on.y > world.bar + pet.r * 2.2) {
        Object.assign(pet, {x, on: {w: on.w, oy: 0, lx: on.x, ly: on.y, cling: false}, mode: 'stand', y: on.y - pet.base(), next: 5});
        // with reduced motion he sits down at once and stays
        if (calm.matches)
            pet.still = 15;
    }
    document.documentElement.classList.add('live');
    button.hidden = false;
    button.onclick = () => pet.pause(false) || pet.isDocked ? (pet.undock(), later(900, () => say(pick(en.back), {sec: 3}))) : pet.dock();
    if (!asleep) {
        if (!calm.matches)
            later(700, () => pet.hello());
        later(1500, () => quiet() && say(en.welcome(''), {sec: 6}));
    }
    // the first minute he is wide awake whatever the time; after that he keeps your hours
    later(60e3, () => (pet.hour = undefined));

    // The world moves under him: look again at every step of it
    const stir = () => !pet.isDocked && pet.pause(false);
    addEventListener('scroll', stir, {passive: true});
    addEventListener('resize', () => {
        conf.set('size', small.matches ? 74 : 100);
        stir();
    });
    calm.addEventListener('change', () => {
        world.calm = calm.matches;
        layer.classList.toggle('calm', world.calm);
        conf.set('activity', calm.matches ? 0 : 78);
        pet.motion(!calm.matches);
        pet.release();
        if (!pet.isDocked)
            pet._lost();
        stir();
    });
    let left = 0;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden)
            left = performance.now();
        else if (!pet.isDocked && performance.now() - left > 90e3)
            later(1200, () => quiet() && say(pick(en.back), {sec: 4}));
    });

    // A file held over the page: he opens his mouth. It is never read, let alone sent.
    const carries = e => e.dataTransfer?.types.includes('Files');
    addEventListener('dragover', e => {
        if (!carries(e) || pet.isDocked)
            return;
        e.preventDefault();
        pet.feed = [e.clientX, e.clientY + origin()];
        wake();
    });
    addEventListener('dragleave', e => !e.relatedTarget && (pet.feed = null));
    addEventListener('drop', e => {
        const at = pet.feed;
        pet.feed = null;
        if (!carries(e))
            return;
        e.preventDefault();
        if (at && Math.hypot(at[0] - pet.x, at[1] - pet.y) < pet.r * 2.2)
            eat(e.dataTransfer.files.length, e.dataTransfer.files[0]?.name);
    });
    const eat = (n, name) => {
        pet.eat();
        later(1900, () => say(`${n > 1 ? en.meal.many(n) : en.meal.one(name)} Kidding. It never left your disk.`, {sec: 5}));
    };

    // The buttons do what a hand would do, through the same events
    const hand = document.createElement('div');
    hand.className = 'actor hand';
    hand.style.opacity = 0;
    hand.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M2 1.500 21 13l-8.300 1.600L8.200 22z" fill="#111" stroke="#fff" stroke-width="1.700" stroke-linejoin="round"/></svg>';
    layer.append(hand);
    let playing = false;
    const gesture = async f => {
        if (playing)
            return;
        playing = true;
        if (pet.isDocked) {
            pet.undock();
            await new Promise(r => later(1300, r));
        }
        wake();
        const ev = (px, py) => ({get_button: () => 1, get_coords: () => [px, py]});
        const move = (px, py, name = 'motion-event') => {
            hand.style.transform = `translate(${px}px,${py}px)`;
            pet.hit.emit(name, ev(px, py));
        };
        const frames = async (ms, step) => {
            const from = performance.now();
            for (let q = 0; q < 1;) {
                q = Math.min(1, (await new Promise(requestAnimationFrame) - from) / ms);
                step(Math.max(0, q));
            }
        };
        hand.style.opacity = 1;
        try {
            await f(move, frames);
        } finally {
            hand.style.opacity = 0;
            playing = false;
        }
    };
    const acts = {
        throw: () => gesture(async (move, frames) => {
            const [x0, y0] = [pet.x, pet.y - pet.r * .3], b = pet.bounds(), d = x0 > (b.l + b.r) / 2 ? -1 : 1, up = Math.min(120, Math.max(20, y0 - b.t - pet.r));
            move(x0, y0, 'button-press-event');
            await frames(480, q => move(x0 - d * 30 * q, y0 - up * .5 * q));
            await frames(130, q => move(x0 - d * 30 + d * 250 * q, y0 - up * (.5 + .5 * q)));
            move(x0 + d * 220, y0 - up, 'button-release-event');
        }),
        tickle: () => gesture((move, frames) => frames(3400, q => move(pet.x + Math.sin(q * 46) * pet.r * .42, pet.y + pet.r * (.36 + .1 * Math.cos(q * 31))))),
        feed: () => {
            wake();
            eat(1, 'homework.pdf');
        },
    };
    $('#play').onclick = e => acts[e.target.dataset.do]?.();

    for (const el of document.querySelectorAll('[data-drag]'))
        draggable(el, $('.title', el), {back: true, stir});
    desk({pet, say, stir, calm, wake});

    // While the film runs he sits still and watches
    addEventListener('film', e => conf.set('activity', calm.matches || e.detail ? 0 : 78));
    // for tests in a real browser, and for the curious
    if (location.hash === '#test')
        Object.assign(window, {pet, world, conf});
};

document.documentElement.classList.add('js');
const dim = () => document.documentElement.classList.toggle('down', scrollY > innerHeight * .45);
addEventListener('scroll', dim, {passive: true});
dim();

// The film loads only when somebody wants it
$('#play-film').onclick = e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey)
        return;
    if (!e.currentTarget.getAttribute('href').endsWith('film.mp4'))
        return;
    e.preventDefault();
    const v = Object.assign(document.createElement('video'), {src: e.currentTarget.href, controls: true, autoplay: true, playsInline: true, poster: 'media/film.webp'});
    const tell = on => dispatchEvent(new CustomEvent('film', {detail: on}));
    v.onplay = () => tell(true);
    v.onpause = v.onended = () => tell(false);
    v.onerror = () => {
        tell(false);
        const a = Object.assign(document.createElement('a'), {href: 'https://github.com/realcgslav/archeon/releases', textContent: 'Get it from the releases on GitHub'});
        $('#film-note').replaceChildren('The film would not play here. ', a, '.');
    };
    e.currentTarget.replaceWith(v);
    v.focus();
};

$('#copy').onclick = async e => {
    const b = e.currentTarget;
    try {
        await navigator.clipboard.writeText($('#code').textContent);
        b.textContent = 'Copied';
    } catch {
        getSelection().selectAllChildren($('#code'));
        b.textContent = 'Selected, now press Ctrl+C';
    }
    later(2500, () => (b.textContent = 'Copy'));
};

document.fonts.load('850 100px Archeon').catch(() => {}).then(live).catch(e => {
    // no WebGL: the picture in the headline stays, and everything else works
    console.info(`Archeon stays a picture here: ${e.message}`);
    $('#layer')?.remove();
    document.documentElement.classList.remove('live');
    desk({pet: null, say() {}, stir() {}, calm, wake() {}});
});
