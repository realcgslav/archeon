// The desktop he lives on: the browser's window is his screen, the page's blocks are his windows, the bar at the top is the panel.
import {listen} from './glib.js';
import St from './st.js';

// calm: with reduced motion his world is the whole page, so scrolling never takes the ground from under him
export const world = {calm: false, bar: 44, blocks: [], pointer: [0, 0]};
export const origin = () => world.calm ? scrollY : 0;

const screen = () => {
    const calm = world.calm;
    return {index: 0, x: 0, y: 0, width: document.documentElement.clientWidth, height: innerHeight + (calm ? scrollY : 0)};
};

export const layoutManager = {
    get primaryMonitor() {
        return screen();
    },
    get monitors() {
        return [screen()];
    },
    getWorkAreaForMonitor() {
        const m = screen(), y = world.calm ? 0 : world.bar;
        return {x: 0, y, width: m.width, height: m.height - y};
    },
    get panelBox() {
        return {x: 0, y: origin(), width: innerWidth, height: world.bar};
    },
};

// A block of the page in the shape of a window. edge(): where its top is, when that isn't the top of the element
export class Block {
    constructor(el, edge = null) {
        this.el = el;
        this.edge = edge;
        this.meta_window = this;
        this.minimized = false;
    }

    get visible() {
        const f = this.get_frame_rect(), top = origin();
        return f.width > 0 && !this.el.hidden && (world.calm || f.y + f.height > top && f.y < top + innerHeight);
    }

    is_hidden() {
        return false;
    }

    get_window_type() {
        return 0;
    }

    get_frame_rect() {
        const b = this.edge?.() ?? this.el.getBoundingClientRect();
        return {x: b.x, y: b.y + origin(), width: b.width, height: b.height};
    }
}

export const start = () => {
    St.Widget.origin = origin;
    globalThis.global = {
        stage: {grab: () => ({dismiss() {}})},
        get_pointer: () => [world.pointer[0], world.pointer[1] + origin()],
        get_window_actors: () => world.blocks.filter(b => b.visible),
    };
    globalThis.logError = e => console.error(e);
    addEventListener('pointermove', e => (world.pointer = [e.clientX, e.clientY]), {capture: true, passive: true});
    addEventListener('pointerdown', e => (world.pointer = [e.clientX, e.clientY]), {capture: true, passive: true});
    listen();
};
