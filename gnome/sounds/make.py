#!/usr/bin/env python3
"""Makes Archeon's sounds, from sines and noise alone, nothing is sampled: gnome/sounds/make.py (needs numpy, scipy and ffmpeg).

NAME-1.ogg, NAME-2.ogg...: variants, so that no two in a row are the same. GNOME's player has no volume of its own, so how
loud each one is, is baked in; soft-NAME are the very quiet ones for what he does by himself."""
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt

SR = 48000
TAU = 2 * np.pi


def n(sec):
    return max(1, int(round(sec * SR)))


def t(sec):
    return np.arange(n(sec)) / SR


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def env(sec, attack=.002, decay=.1, hold=0.0):
    """Quick rise, then an exponential fall; the ends are always at zero, so nothing clicks."""
    x = t(sec)
    e = np.minimum(1, x / max(attack, 1e-4)) * np.exp(-np.maximum(0, x - attack - hold) / decay)
    return e * fade(sec, .0005, min(.012, sec / 4))


def fade(sec, a=.003, b=.01):
    k = n(sec)
    f = np.ones(k)
    i, o = min(k, n(a)), min(k, n(b))
    f[:i] *= .5 - .5 * np.cos(np.pi * np.arange(i) / i)
    f[k - o:] *= .5 + .5 * np.cos(np.pi * np.arange(1, o + 1) / o)
    return f


def sweep(freq):
    """A phase from a frequency at every sample"""
    return TAU * np.cumsum(freq) / SR


def band(x, lo=None, hi=None, order=2, zero=False):
    if lo and hi:
        s = butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
    elif lo:
        s = butter(order, lo, 'highpass', fs=SR, output='sos')
    else:
        s = butter(order, hi, 'lowpass', fs=SR, output='sos')
    return (sosfiltfilt if zero and len(x) > 60 else sosfilt)(s, x)


def moving(x, cut, q=1.2, kind='low'):
    """A filter whose frequency moves: a state variable filter in blocks, for whooshes and plucks"""
    out, lo, bp = np.empty_like(x), 0.0, 0.0
    f = 2 * np.sin(np.pi * np.minimum(cut, SR / 7) / SR)
    d = 1 / q
    for i, (s, g) in enumerate(zip(x.tolist(), f.tolist())):
        lo += g * bp
        hp = s - lo - d * bp
        bp += g * hp
        out[i] = lo if kind == 'low' else bp if kind == 'band' else hp
    return out


def noise(r, sec):
    return r.standard_normal(n(sec))


def soft(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)


def step(r, size=1.0):
    """A furry foot: more brush than knock"""
    sec = .085
    x = t(sec)
    f = r.uniform(155, 190) / size ** .3
    knock = np.sin(sweep(f * (1 + .6 * np.exp(-x / .010)))) * env(sec, .002, .018)
    fur = band(noise(r, sec), r.uniform(650, 850), r.uniform(2600, 3400)) * env(sec, .006, .016)
    return knock * .55 + fur * .50


def hop(r, size=1.0):
    sec = .22
    x = t(sec)
    q = x / sec
    f = (r.uniform(250, 285) + 390 * q ** .7) / size ** .3
    p = sweep(f)
    spring = (np.sin(p) + .3 * np.sin(2 * p) + .12 * np.sin(3 * p)) * env(sec, .010, .075) * (1 + .25 * np.sin(TAU * 31 * x))
    puff = band(noise(r, sec), 700, 3600) * env(sec, .012, .030)
    return spring * .50 + puff * .28


def whoosh(r, sec=.45, size=1.0):
    x = noise(r, sec)
    q = np.linspace(0, 1, len(x))
    hump = np.sin(np.pi * q ** .8) ** 2
    lo = moving(x, (380 + 1700 * hump) / size ** .4, 1.5, 'band')
    return (lo * .62 + band(x, 2500, 6500) * .06) * hump * fade(sec, .01, .03)


def thud(r, size=1.0):
    """Fat and soft: a cushion dropped on a wooden floor"""
    sec = .5
    x = t(sec)
    f = (52 + 105 * np.exp(-x / .030)) / size ** .25
    body = soft(np.sin(sweep(f)) * 1.9, 1.6) * env(sec, .002, .10)
    mid = np.sin(sweep(f * 3.1)) * env(sec, .002, .032) * .32
    puff = band(noise(r, sec), 260, 1500) * env(sec, .004, .040) * .62
    wood = band(noise(r, sec), 1500, 4200) * env(sec, .001, .007) * .20
    # the belly goes on for a moment
    wob = np.zeros(len(x))
    k = n(.13)
    wob[k:] = (np.sin(sweep(np.full(len(x) - k, 88.0))) * env((len(x) - k) / SR, .02, .05)) * .30
    return body + mid + puff + wob + wood


def land(r, size=1.0):
    sec = .2
    x = t(sec)
    f = 78 + 105 * np.exp(-x / .018)
    return soft(np.sin(sweep(f)) * 1.4, 1.3) * env(sec, .0015, .042) * .72 + np.sin(sweep(f * 2.7)) * env(sec, .0015, .018) * .2 + band(noise(r, sec), 380, 2300) * env(sec, .003, .020) * .48


def squeal(r, sec, a, b, rough=1.0, curve=1.0):
    """Paws on glass: the skin sticks and slips, so the tone stutters and wanders"""
    x = t(sec)
    q = np.linspace(0, 1, len(x)) ** curve
    drift = band(noise(r, sec + .2), hi=9, order=2)[:len(x)]
    drift /= np.abs(drift).max() + 1e-9
    grit = band(noise(r, sec), hi=240)
    grit /= np.abs(grit).max() + 1e-9
    f = a * (b / a) ** q * (1 + .055 * drift * rough + .012 * grit * rough)
    p = sweep(f)
    tone = np.sin(p) + .34 * np.sin(2 * p + .5) + .12 * np.sin(3 * p)
    rate = 34 + 16 * drift
    stick = .55 + .45 * np.sin(sweep(rate)) ** 3
    air = band(noise(r, sec), 900, 3600) * .20
    return band((tone * (1 - .55 * rough * (1 - stick)) * .5 + air * stick), 300, 6000)


def squeak(r, sec=.22, size=1.0):
    up = r.random() < .5
    a, b = (760, 1180) if up else (1240, 820)
    k = r.uniform(.92, 1.08) / size ** .3
    return squeal(r, sec, a * k, b * k, .8) * np.sin(np.pi * np.linspace(0, 1, n(sec)) ** .7) ** 1.2 * fade(sec, .008, .03) * .62


def slide(r, sec=1.2, size=1.0):
    q = np.linspace(0, 1, n(sec))
    return squeal(r, sec, 1500 / size ** .3, 520 / size ** .3, 1.1, .8) * (.55 + .45 * q) * fade(sec, .03, .06) * .62


def pat(r, size=1.0):
    """A soft paw on glass"""
    sec = .12
    x = t(sec)
    f = r.uniform(560, 660) / size ** .3
    return (np.sin(TAU * f * x) * .5 + np.sin(TAU * f * 2.32 * x) * .16) * env(sec, .001, .018) + band(noise(r, sec), 500, 3200) * env(sec, .0015, .010) * .55 + np.sin(TAU * 150 * x) * env(sec, .001, .02) * .4


def pop(r, size=1.0):
    sec = .11
    x = t(sec)
    f = (330 + 900 * (1 - np.exp(-x / .022))) * r.uniform(.94, 1.06) / size ** .5
    return np.sin(sweep(f)) * env(sec, .002, .020) * .95 + band(noise(r, sec), 1200, 4500) * env(sec, .0005, .003) * .25


def slip(r, size=1.0):
    sec = .30
    q = np.linspace(0, 1, n(sec))
    return squeal(r, sec, 900 / size ** .3, 2050 / size ** .3, .7, 1.6) * np.sin(np.pi * q ** 1.4) * .62 + whoosh(r, sec) * .5


def chirp(r, a, b, sec, g=1.0):
    """One small sound out of a small animal, no word and no voice in it"""
    x = t(sec)
    q = np.linspace(0, 1, len(x))
    f = a * (b / a) ** np.sin(np.pi * q * .8)
    p = sweep(f * (1 + .010 * np.sin(TAU * 27 * x)))
    y = np.sin(p) + .42 * np.sin(2 * p) + .16 * np.sin(3 * p) + .06 * np.sin(4 * p)
    return band(y, 350, 5000) * np.sin(np.pi * q ** .75) ** 1.3 * fade(sec, .004, .01) * g * .5


def giggle(r, sec=.9, size=1.0):
    out = np.zeros(n(sec + .15))
    at, i = 0.0, 0
    while at < sec - .06:
        d = r.uniform(.055, .075)
        a = (760 + 170 * np.sin(i * 1.9) + 110 * (i % 2)) * (1 - .15 * at / sec) / size ** .3
        q = chirp(r, a, a * r.uniform(1.25, 1.5), d, .75 + .25 * r.random())
        k = int(at * SR)
        out[k:k + len(q)] += q[:len(out) - k]
        at += d + r.uniform(.030, .055)
        i += 1
    return out


def poke(r, midi=79):
    """A finger that is a paw: a round tap with a note in it"""
    sec = .26
    x = t(sec)
    f = hz(midi)
    boop = (np.sin(sweep(f * (1 - .25 * np.exp(-x / .012)))) + .22 * np.sin(TAU * 2 * f * x)) * env(sec, .002, .055)
    return boop * .62 + np.pad(pat(r), (0, n(sec) - n(.12))) * .62


def crunch(r, sec):
    """Crumbs: a gate that opens and shuts at random, but never in no time"""
    g = np.repeat(r.random(int(sec * 420) + 2) > .45, SR // 420)[:n(sec)].astype(float)
    return .25 + .75 * band(np.pad(g, (0, max(0, n(sec) - len(g)))), hi=700)


def munch(r, sec=.9):
    out, at = np.zeros(n(sec + .2)), 0.0
    while at < sec - .05:
        d = .11
        q = band(noise(r, d), 600, 3600) * env(d, .002, .020) * crunch(r, d) + np.sin(TAU * r.uniform(170, 210) * t(d)) * env(d, .003, .02) * .5
        k = int(at * SR)
        out[k:k + len(q)] += q
        at += r.uniform(.15, .19)
    return band(out, 120, 5000) * .7


def gulp(r):
    x = t(.2)
    f = 420 - 240 * np.sin(np.pi * np.minimum(1, x / .12)) + 90 * (x > .12) * (x - .12) / .08
    return np.sin(sweep(f)) * np.sin(np.pi * x / .2) ** .8 * .7


# name: (sound of a random generator, variants, peak in dB, or None, peak of the soft one, or None)
SOUNDS = {
    'whoosh': (lambda r: whoosh(r, r.uniform(.36, .5)), 3, -15, None),
    'thud': (lambda r: thud(r, r.uniform(.9, 1.15)), 4, -9, -27),
    'land': (land, 4, -13, -29),
    'giggle': (lambda r: giggle(r, r.uniform(.75, 1.0)), 4, -17, None),
    'munch': (lambda r: munch(r, 1.2), 3, -14, None),
    'gulp': (gulp, 1, -16, None),
    'pop': (pop, 4, -18, None),
    'poke': (lambda r: poke(r, int(r.choice([76, 79, 81, 84]))), 4, -15, None),
    'stomp': (lambda r: land(r, 1.3), 4, -14, None),
    'pat': (pat, 4, -17, -30),
    'step': (step, 4, None, -31),
    'hop': (hop, 3, None, -31),
    'squeak': (squeak, 3, None, -33),
    'slide': (lambda r: slide(r, .9), 2, None, -32),
    'slip': (slip, 3, None, -31),
}


def main():
    here = Path(__file__).resolve().parent
    for old in here.glob('*.ogg'):
        old.unlink()
    with tempfile.TemporaryDirectory() as folder:
        wav = Path(folder, 'x.wav')
        for i, (name, (make, count, loud, quiet)) in enumerate(SOUNDS.items()):
            for v in range(1, count + 1):
                y = make(np.random.default_rng([i, v]))
                y = y / np.abs(y).max()
                for prefix, peak in (('', loud), ('soft-', quiet)):
                    if peak is None:
                        continue
                    wavfile.write(wav, SR, np.round(y * 10 ** (peak / 20) * 32767).astype(np.int16))
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', here / f'{prefix}{name}-{v}.ogg'], check=True)
    files = list(here.glob('*.ogg'))
    print(len(files), 'files,', sum(f.stat().st_size for f in files) // 1024, 'KB')


if __name__ == '__main__':
    main()
