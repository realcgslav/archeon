// What gnome/pet.js uses of Clutter, on top of the DOM: an actor is an absolutely placed element, a shader effect a WebGL canvas in it.
const EVENT_STOP = true, EVENT_PROPAGATE = false;

export class Signals {
    connect(name, f) {
        ((this._on ??= {})[name] ??= []).push(f);
    }

    emit(name, ...a) {
        for (const f of this._on?.[name] ?? [])
            f(this, ...a);
    }
}

export class Actor extends Signals {
    constructor({width = 0, height = 0, visible = true, reactive = false, style_class = ''} = {}) {
        super();
        this.el = document.createElement('div');
        this.el.className = `actor ${style_class}`;
        this.kids = [];
        this.reactive = reactive;
        this._css = {};
        Object.assign(this, {_x: 0, _y: 0, _sx: 1, _sy: 1, width: 0, height: 0});
        if (reactive)
            this._set('pointerEvents', 'auto');
        this.set_size(width, height);
        this.visible = visible;
    }

    // Touches the element only when something changed
    _set(k, v) {
        if (this._css[k] !== v)
            this.el.style[k] = this._css[k] = v;
    }

    _move() {
        this._set('transform', `translate3d(${this._x.toFixed(2)}px,${this._y.toFixed(2)}px,0)${this._sx === 1 && this._sy === 1 ? '' : ` scale(${this._sx.toFixed(4)},${this._sy.toFixed(4)})`}`);
    }

    get visible() {
        return this._visible;
    }

    set visible(v) {
        this._visible = !!v;
        this._set('display', v ? 'block' : 'none');
    }

    set opacity(v) {
        this._set('opacity', (v / 255).toFixed(3));
    }

    set scale_x(v) {
        this._sx = v;
        this._move();
    }

    show() {
        this.visible = true;
    }

    hide() {
        this.visible = false;
    }

    add_child(a) {
        this.kids.push(a);
        this.el.append(a.el);
    }

    set_position(x, y) {
        [this._x, this._y] = [x, y];
        this._move();
    }

    set_size(w, h) {
        if (this.width === w && this.height === h)
            return;
        [this.width, this.height] = [w, h];
        this._set('width', `${w}px`);
        this._set('height', `${h}px`);
        this.resized?.();
    }

    set_scale(x, y) {
        [this._sx, this._sy] = [x, y];
        this._move();
    }

    set_pivot_point(x, y) {
        this._set('transformOrigin', `${x * 100}% ${y * 100}%`);
    }

    get_resource_scale() {
        return Math.min(devicePixelRatio || 1, 2.5) * Timeline.quality;
    }

    add_effect(fx) {
        fx.attach(this);
    }

    destroy() {
        this.el.remove();
    }
}

// Frames of the screen, at most about 80 in a second. Slow graphics get fewer pixels instead of a stutter.
class Timeline extends Signals {
    static quality = 1;

    is_playing() {
        return !!this._raf;
    }

    start() {
        if (this._raf)
            return;
        this._last = this._late = 0;
        const frame = t => {
            this._raf = requestAnimationFrame(frame);
            const d = t - this._last;
            if (d < 12)
                return;
            this._last = t;
            if (d < 500) {
                this._late = d > 30 ? this._late + 1 : Math.max(0, this._late - .5);
                if (this._late > 45 && Timeline.quality > .5) {
                    Timeline.quality *= .75;
                    this._late = 0;
                }
            }
            this.emit('new-frame');
        };
        this._raf = requestAnimationFrame(frame);
    }

    stop() {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
    }
}

const VERT = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}';

class ShaderEffect {
    attach(actor) {
        const c = this.canvas = document.createElement('canvas');
        this.actor = actor;
        this.values = new Map();
        actor.el.append(c);
        c.addEventListener('webglcontextlost', e => {
            e.preventDefault();
            this.gl = null;
        });
        c.addEventListener('webglcontextrestored', () => this.build());
        this.ready = this.build();
        this.ready.catch(() => {});
    }

    // The same snippet Cogl gets, between the lines Cogl would write around it.
    // The compiler needs up to a second the first time, so it works aside where the browser can, and nothing is drawn until then.
    async build() {
        const gl = this.canvas.getContext('webgl', {premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power'});
        if (!gl)
            throw new Error('no WebGL');
        const {decl, code} = this.vfunc_get_static_snippet(), prog = gl.createProgram();
        const frag = `precision highp float;varying vec2 uv;vec4 cogl_tex_coord_in[1];\n#define cogl_color_out gl_FragColor\n${decl}\nvoid main(){cogl_tex_coord_in[0]=vec4(uv,0.,1.);${code}}`;
        for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            gl.attachShader(prog, s);
        }
        gl.linkProgram(prog);
        const aside = gl.getExtension('KHR_parallel_shader_compile');
        while (aside && !gl.isContextLost() && !gl.getProgramParameter(prog, aside.COMPLETION_STATUS_KHR))
            await new Promise(r => setTimeout(r, 30));
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(prog) || gl.getAttachedShaders(prog).map(s => gl.getShaderInfoLog(s)).join('') || 'the shader did not link');
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
        this.gl = gl;
        this.prog = prog;
        this.places = {};
    }

    set_uniform_float(name, n, v) {
        this.values.set(name, v);
    }

    queue_repaint() {
        const {gl, canvas, actor} = this;
        if (!gl)
            return;
        const px = Math.round(actor.width * actor.get_resource_scale());
        if (canvas.width !== px) {
            canvas.width = canvas.height = px;
            gl.viewport(0, 0, px, px);
        }
        for (const [name, v] of this.values)
            gl[`uniform${v.length}fv`](this.places[name] ??= gl.getUniformLocation(this.prog, name), v);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}

export default {Actor, ShaderEffect, Timeline, EVENT_STOP, EVENT_PROPAGATE};
