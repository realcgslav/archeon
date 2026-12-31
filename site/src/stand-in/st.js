// What gnome/pet.js uses of St: a widget that hears the pointer, a drawing area that speaks Cairo, the scale of the theme.
import {Actor} from './clutter.js';

const event = (e, x = e.clientX, y = e.clientY) => ({get_button: () => e.button === 2 ? 3 : e.button + 1, get_coords: () => [x, y + (Widget.origin?.() ?? 0)]});

class Widget extends Actor {
    constructor(p) {
        super(p);
        if (this.reactive)
            this._listen();
    }

    _listen() {
        const el = this.el;
        let id = null, touch = null;
        el.addEventListener('contextmenu', e => e.preventDefault());
        el.addEventListener('pointerdown', e => {
            if (id !== null)
                return;
            e.preventDefault();
            id = e.pointerId;
            // captured by hand: the grab of the shell has no pointer of its own to ask for
            el.setPointerCapture(id);
            if (e.pointerType === 'touch')
                touch = {x: e.clientX, y: e.clientY, at: e.timeStamp, way: 0, last: [e.clientX, e.clientY]};
            else
                this.emit('button-press-event', event(e));
        });
        el.addEventListener('pointermove', e => {
            if (id !== null && e.pointerId !== id)
                return;
            if (touch) {
                // A finger can't hover. While it stays on him it strokes; once it leaves, it has picked him up.
                // When it is he who hops away from a resting finger, nothing happens.
                const b = el.getBoundingClientRect(), dx = e.clientX - b.x - b.width / 2, dy = e.clientY - b.y - b.height / 2;
                touch.way += Math.hypot(e.clientX - touch.last[0], e.clientY - touch.last[1]);
                touch.last = [e.clientX, e.clientY];
                if (Math.hypot(dx, dy) > b.width * .52 && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > b.width * .4) {
                    this.emit('button-press-event', event({button: 0}, touch.x, touch.y));
                    touch = null;
                }
            }
            this.emit('motion-event', event(e));
        });
        const up = e => {
            if (e.pointerId !== id)
                return;
            id = null;
            if (touch) {
                const tap = touch.way < 12 && e.timeStamp - touch.at < 600 && e.type === 'pointerup';
                touch = null;
                if (!tap)
                    return;
                this.emit('button-press-event', event({button: 0}, e.clientX, e.clientY));
            }
            this.emit('button-release-event', event({button: Math.max(0, e.button)}, e.clientX, e.clientY));
        };
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    }
}

// Cairo's words for what a 2D canvas does. In Cairo filling ends the path.
class Cairo {
    constructor(c) {
        this.c = c;
        c.beginPath();
    }

    setSourceRGBA(r, g, b, a) {
        this.c.fillStyle = this.c.strokeStyle = `rgba(${r * 255},${g * 255},${b * 255},${a})`;
    }

    fill() {
        this.c.fill();
        this.c.beginPath();
    }

    fillPreserve() {
        this.c.fill();
    }

    stroke() {
        this.c.stroke();
        this.c.beginPath();
    }

    setLineWidth(w) {
        this.c.lineWidth = w;
    }

    $dispose() {}
}
for (const k of ['save', 'restore', 'translate', 'scale', 'arc', 'moveTo', 'lineTo'])
    Cairo.prototype[k] = function (...a) {
        this.c[k](...a);
    };

class DrawingArea extends Actor {
    connect(name, f) {
        super.connect(name, f);
        this.resized();
    }

    resized() {
        if (!this._on?.repaint || !this.width)
            return;
        const k = Math.min(devicePixelRatio || 1, 2);
        if (!this.canvas)
            this.el.append(this.canvas = document.createElement('canvas'));
        this.canvas.width = Math.ceil(this.width * k);
        this.canvas.height = Math.ceil(this.height * k);
        this.pen = this.canvas.getContext('2d');
        this.pen.scale(k, k);
        this.emit('repaint');
    }

    get_context() {
        return new Cairo(this.pen);
    }

    get_surface_size() {
        return [this.width, this.height];
    }
}

const theme = {scale_factor: 1, connect: () => 0, disconnect: () => {}};

export default {Widget, DrawingArea, ThemeContext: {get_for_stage: () => theme}};
