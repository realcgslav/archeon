// The clock and the timers. Nothing ticks while the page is hidden.
const sources = new Map();
let last = 0;

const arm = s => (s.timer = setInterval(() => s.f() || source_remove(s.id), s.ms));

const timeout_add = (_priority, ms, f) => {
    const s = {id: ++last, ms, f};
    sources.set(s.id, s);
    if (!document.hidden)
        arm(s);
    return s.id;
};

const source_remove = id => {
    clearInterval(sources.get(id)?.timer);
    return sources.delete(id);
};

export const listen = () => document.addEventListener('visibilitychange', () => {
    for (const s of sources.values()) {
        clearInterval(s.timer);
        if (!document.hidden)
            arm(s);
    }
});

export default {PRIORITY_DEFAULT: 0, SOURCE_CONTINUE: true, SOURCE_REMOVE: false, get_monotonic_time: () => performance.now() * 1000, timeout_add, source_remove};
