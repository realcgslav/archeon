// The pretend desktop. No model here: a handful of rules for sentences like the ones in the hint.
import en from './gnome/locale/en.js';
import {draggable} from './drag.js';
import {world} from './stand-in/main.js';

const pick = a => a[Math.random() * a.length | 0];
const NAMES = {browser: 'browser', web: 'browser', website: 'browser', firefox: 'browser', terminal: 'terminal', console: 'terminal', shell: 'terminal', files: 'files', file: 'files', folder: 'files', folders: 'files'};
const SIDES = {left: 'left', right: 'right', top: 'top', bottom: 'bottom'};
const REMARKS = {
    sides: ['You could have dragged them.', "Done. My rate just went up.", 'There. Symmetry was not in the order.'],
    grid: ['A grid. How daring.', 'Everything in its little box.'],
    only: ['The others are behind the sofa.', 'One window. Now you have to work.'],
    back: ['So glad we did this.', 'Nobody saw anything.'],
    dark: ['Finally. My eyes.', 'Better. I glow in this.'],
    light: ['Who hurt you?', 'Bright. Bold. Wrong.'],
    lost: ['That one takes a brain. Mine is Pi Roam, and it is not on this page.', 'I nod, but I have no idea. Try the buttons.'],
    real: ['On your desktop, yes. This one is made of HTML.'],
};

// What a sentence means: {do, ...} or null
export const parse = text => {
    const q = en.quick;
    let t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(q.before, '').replace(q.after, '');
    // his own table of short orders, the one that needs no model on the desktop either
    for (const [re, order] of q.all) {
        if (re.test(t))
            return ['dark', 'light', 'back'].includes(order[0]) ? {do: order[0]} : {do: 'real'};
    }
    if (q.level.test(t))
        return {do: 'real'};
    const words = t.split(' '), named = [...new Set(words.map(w => NAMES[w]).filter(Boolean))];
    if (/^(?:put (?:it|them|everything) )?back$|^undo|^restore/.test(t))
        return {do: 'back'};
    if (/\bgrid\b|\btiles?\b|side by side/.test(t) && !(named.length === 2))
        return {do: 'grid'};
    if (/\bonly\b|\bjust\b|\bsolo\b|nothing but/.test(t) && named.length)
        return {do: 'only', names: named};
    if (/side by side|next to|beside/.test(t) && named.length === 2)
        return {do: 'sides', left: [named[0]], right: [named[1]], share: 50};
    // names collect until a side is named; "left: browser" works as well
    const out = {left: [], right: [], top: [], bottom: []}, first = words.find(w => NAMES[w] || SIDES[w]), before = !!SIDES[first];
    let wait = [], side = null;
    for (const w of words) {
        if (NAMES[w]) {
            if (before && side)
                out[side].push(NAMES[w]);
            else
                wait.push(NAMES[w]);
        } else if (SIDES[w]) {
            side = SIDES[w];
            if (!before) {
                out[side].push(...wait);
                wait = [];
            }
        }
    }
    if (Object.values(out).some(l => l.length)) {
        const big = /two thirds|2\/3|big(?:ger)?|wide/.test(t) ? 66 : /one third|1\/3|small|narrow/.test(t) ? 34 : 50;
        return {do: 'sides', ...out, share: big};
    }
    if (named.length && /^(?:show|open|full|maximi[sz]e|big)/.test(t))
        return {do: 'only', names: named};
    return null;
};

// Places in percent of the desktop: {name: [x, y, w, h]}
export const layout = (order, names) => {
    const out = {}, stack = (list, x, y, w, h, down) => list.forEach((n, i) => (out[n] = down ? [x, y + h / list.length * i, w, h / list.length] : [x + w / list.length * i, y, w / list.length, h]));
    if (order.do === 'grid') {
        const n = names.length;
        names.forEach((k, i) => (out[k] = n === 3 && i === 2 ? [0, 50, 100, 50] : n < 3 ? [i * 100 / n, 0, 100 / n, 100] : [i * 50, 0, 50, 50]));
    } else if (order.do === 'only') {
        stack(order.names, 0, 0, 100, 100, false);
    } else {
        const {left, right, top, bottom, share} = {left: [], right: [], top: [], bottom: [], ...order};
        stack(left, 0, 0, share, 100, true);
        stack(right, left.length ? share : 100 - share, 0, left.length ? 100 - share : share, 100, true);
        stack(top, 0, 0, 100, share, false);
        stack(bottom, 0, top.length ? share : 100 - share, 100, top.length ? 100 - share : share, false);
    }
    return out;
};

export const desk = ({pet, say, stir, calm, wake}) => {
    const el = document.querySelector('.desk'), apps = Object.fromEntries([...el.querySelectorAll('.app')].map(a => [a.dataset.app, a]));
    const answer = document.querySelector('#answer'), input = document.querySelector('#order'), past = [];
    let z = 3, busy = 0;
    const read = () => Object.fromEntries(Object.entries(apps).map(([k, a]) => [k, {css: a.style.cssText, hidden: a.hidden}]));
    const keep = () => past.push({apps: read(), dark: el.classList.contains('dark')}) > 30 && past.shift();
    const put = (a, [x, y, w, h]) => {
        const gap = .9, k = gap * el.clientWidth / el.clientHeight;
        a.style.setProperty('--x', `${x + gap / 2}%`);
        a.style.setProperty('--y', `${y + k / 2}%`);
        a.style.setProperty('--ww', `${w - gap}%`);
        a.style.setProperty('--hh', `${h - k}%`);
    };
    // he rides on them, so he has to look at every frame of the move
    const glide = f => {
        el.classList.add('move');
        f();
        const end = performance.now() + 700;
        const frame = () => {
            stir();
            if (performance.now() < end)
                requestAnimationFrame(frame);
            else
                el.classList.remove('move');
        };
        calm.matches ? el.classList.remove('move') : frame();
    };

    const run = order => {
        const D = en.desk;
        if (!order || order.do === 'real')
            return order ? '' : `${D.unknown[0].toUpperCase()}${D.unknown.slice(1)}.`;
        if (order.do === 'back') {
            const was = past.pop();
            if (!was)
                return `Failed: ${D.noBack}.`;
            glide(() => {
                for (const [k, s] of Object.entries(was.apps)) {
                    apps[k].style.cssText = s.css;
                    apps[k].hidden = s.hidden;
                }
                el.classList.toggle('dark', was.dark);
            });
            return `${D.back}.`;
        }
        keep();
        if (order.do === 'dark' || order.do === 'light') {
            el.classList.toggle('dark', order.do === 'dark');
            return `${D.mode(order.do === 'dark')}.`;
        }
        const names = Object.keys(apps), places = layout(order, names), listed = l => l.join(', ');
        glide(() => {
            for (const k of names) {
                if (order.do !== 'sides')
                    apps[k].hidden = !places[k];
                if (places[k]) {
                    apps[k].hidden = false;
                    apps[k].style.zIndex = ++z;
                    put(apps[k], places[k]);
                }
            }
        });
        if (order.do === 'grid')
            return D.grid(2, 2, listed(names));
        if (order.do === 'only')
            return `${D.solo(listed(order.names))}.`;
        return `${['left', 'right', 'top', 'bottom'].filter(s => order[s]?.length).map(s => `${order[s].join(' and ')} ${D.put[s]}`).join(', ')}.`.replace(/^./, c => c.toUpperCase());
    };

    const obey = text => {
        if (!text.trim() || busy)
            return;
        const order = parse(text), kind = order?.do ?? 'lost';
        wake();
        const done = () => {
            busy = 0;
            const remark = pick(REMARKS[kind]);
            answer.textContent = `${run(order)} ${remark}`.trim();
            setTimeout(() => say(remark, {sec: 4}), calm.matches ? 0 : 650);
        };
        // the desktop has to be in sight, or the joke is lost
        const b = el.getBoundingClientRect(), gone = b.top < world.bar || b.bottom > innerHeight;
        busy = 1;
        if (gone)
            scrollBy({top: b.top - world.bar - Math.max(16, Math.min(120, innerHeight - b.height - 290)), behavior: calm.matches ? 'instant' : 'smooth'});
        setTimeout(() => pet && order && !calm.matches ? reach(done) : done(), gone && !calm.matches ? 700 : 0);
    };

    const reach = (done, tries = 9) => {
        // he goes and pokes the desktop himself, as he does with real buttons
        const from = apps[Object.keys(apps).find(k => !apps[k].hidden)].getBoundingClientRect();
        const wait = pet.poke(from.x + from.width * .6, from.y + 18);
        // sitting on his butt or hanging in somebody's hand he needs a moment; then it happens without him
        if (!wait && tries)
            setTimeout(() => reach(done, tries - 1), 180);
        else
            setTimeout(done, wait ? wait * 1000 + 120 : 0);
    };

    document.querySelector('#ask').onsubmit = e => {
        e.preventDefault();
        obey(input.value || input.placeholder);
        input.select();
    };
    document.querySelector('#orders').onclick = e => {
        if (e.target.closest('button'))
            obey(input.value = e.target.textContent);
    };

    for (const a of Object.values(apps)) {
        a.addEventListener('pointerdown', () => (a.style.zIndex = ++z));
        let from = null;
        const grip = a.querySelector('.title');
        grip.addEventListener('pointerdown', () => {
            keep();
            from = null;
        });
        draggable(a, grip, {touch: true, stir, move(dx, dy, first) {
            const d = el.getBoundingClientRect(), W = el.clientWidth, H = el.clientHeight, cx = d.x + el.clientLeft, cy = d.y + el.clientTop;
            from ??= [first.x - cx, first.y - cy];
            // stays reachable: the title never leaves the desktop
            const x = Math.min(W - 60, Math.max(60 - first.width, from[0] + dx)), y = Math.min(H - 34, Math.max(0, from[1] + dy));
            a.style.setProperty('--x', `${x / W * 100}%`);
            a.style.setProperty('--y', `${y / H * 100}%`);
        }});
    }
};
