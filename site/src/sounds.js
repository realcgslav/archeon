// His own noises from gnome/sounds. Off until asked for, and nothing is loaded before that.
const COUNT = {giggle: 4, gulp: 1, land: 4, munch: 3, pat: 4, poke: 4, stomp: 4, thud: 4, whoosh: 3};

export const sounds = button => {
    let ctx = null, last = 0;
    const files = new Map();
    if (window.AudioContext && document.createElement('audio').canPlayType('audio/ogg; codecs=vorbis'))
        button.hidden = false;
    const get = url => {
        if (!files.has(url))
            files.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).catch(() => null));
        return files.get(url);
    };
    const on = () => button.getAttribute('aria-pressed') === 'true';
    const play = async (name, touch) => {
        const now = performance.now();
        // like on the desktop: only what you do to him is heard
        if (!touch || !on() || !COUNT[name] || now - last < 90 || document.hidden)
            return;
        last = now;
        const buffer = await get(`gnome/sounds/${name}-${1 + Math.random() * COUNT[name] | 0}.ogg`);
        if (!buffer || !on())
            return;
        const s = ctx.createBufferSource();
        s.buffer = buffer;
        s.connect(ctx.destination);
        s.start();
    };
    button.onclick = () => {
        ctx ??= new AudioContext();
        ctx.resume();
        button.setAttribute('aria-pressed', String(!on()));
        play('giggle', true);
    };
    return play;
};
