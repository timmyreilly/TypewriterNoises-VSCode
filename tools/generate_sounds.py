"""Synthesizes the 'portable' and 'future' sound themes shipped in src/audio.

Usage:  python tools/generate_sounds.py

Needs only numpy. Output is deterministic (fixed seeds), so regenerating gives identical files.
The 'classic' theme is a recording and is not produced here.
"""
import os
import wave

import numpy as np

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'audio')
TAU = 2 * np.pi


def axis(duration):
    return np.arange(int(duration * SR)) / SR


def fft_filter(x, lo=None, hi=None, order=4):
    """Zero-phase high-pass (lo) and/or low-pass (hi) with a Butterworth-shaped magnitude."""
    spectrum = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    gain = np.ones_like(f)
    if lo:
        gain *= 1 / (1 + (lo / np.maximum(f, 1e-9)) ** (2 * order))
    if hi:
        gain *= 1 / (1 + (f / hi) ** (2 * order))
    return np.fft.irfft(spectrum * gain, len(x))


def burst(rng, duration, tau, lo=None, hi=None, attack=0.0002):
    """A decaying burst of filtered noise: the basis of every click and thump."""
    t = axis(duration)
    env = np.exp(-t / tau) * np.minimum(1, t / attack)
    return fft_filter(rng.standard_normal(len(t)) * env, lo, hi)


def ring(freq, tau, duration, phase=0.0):
    t = axis(duration)
    return np.sin(TAU * freq * t + phase) * np.exp(-t / tau)


def place(buf, sig, at):
    i = int(at * SR)
    end = min(len(buf), i + len(sig))
    if i < end:
        buf[i:end] += sig[:end - i]


def echo(x, taps, hi=5000):
    """Adds soft, darker repeats: [(delay_seconds, gain), ...]."""
    out = x.copy()
    for delay, gain in taps:
        place(out, fft_filter(x, hi=hi) * gain, delay)
    return out


def jitter(rng, value, pct=0.06):
    return value * (1 + rng.uniform(-pct, pct))


# ---------------------------------------------------------------- portable: a lighter, snappier typewriter

def portable_key(rng):
    buf = np.zeros(int(0.25 * SR))
    place(buf, 0.35 * burst(rng, 0.012, 0.002, lo=1500, hi=9000), 0)  # finger meets key
    strike = 0.006 + rng.uniform(0, 0.003)  # typebar hits the platen
    place(buf, 1.0 * burst(rng, 0.02, 0.003, lo=2500, hi=10000), strike)
    for freq, gain, tau in [(1900, 0.5, 0.012), (3300, 0.35, 0.008), (5200, 0.2, 0.005)]:
        place(buf, gain * ring(jitter(rng, freq), tau, 0.06, rng.uniform(0, TAU)), strike)
    place(buf, 0.55 * ring(jitter(rng, 230), 0.022, 0.12), strike)  # body thud
    rebound = strike + rng.uniform(0.03, 0.045)  # typebar falls back into the basket
    place(buf, 0.22 * burst(rng, 0.015, 0.003, lo=1200, hi=6000), rebound)
    place(buf, 0.12 * ring(jitter(rng, 320), 0.015, 0.06), rebound)
    return buf


def portable_return(rng):
    buf = np.zeros(int(1.3 * SR))
    # Margin bell: inharmonic partials, as a small struck bell has.
    base = 2350
    for ratio, gain, tau in [(1.0, 1.0, 0.28), (2.0, 0.5, 0.18), (2.76, 0.4, 0.12), (5.4, 0.15, 0.06)]:
        place(buf, 0.3 * gain * ring(base * ratio, tau, 0.8), 0.01)
    place(buf, 0.3 * burst(rng, 0.01, 0.002, lo=3000, hi=12000), 0.01)

    # Carriage slides across: a ratchet that speeds up, then slows down.
    start, end = 0.14, 0.58
    t = start
    while t < end:
        progress = (t - start) / (end - start)
        hump = np.sin(np.pi * progress)
        place(buf, (0.15 + 0.5 * hump) * burst(rng, 0.008, 0.0015, lo=1500, hi=7000), t)
        t += (0.016 - 0.008 * hump) * rng.uniform(0.85, 1.15)
    roll = axis(end - start)
    rolling = fft_filter(rng.standard_normal(len(roll)), lo=800, hi=3500) * np.sin(np.pi * roll / (end - start))
    place(buf, 0.09 * rolling, start)

    # Carriage hits the stop.
    stop = 0.60
    place(buf, 0.9 * ring(95, 0.06, 0.3), stop)
    place(buf, 0.7 * burst(rng, 0.04, 0.007, lo=200, hi=2500), stop)
    place(buf, 0.35 * ring(1250, 0.02, 0.1), stop)
    return buf


# ---------------------------------------------------------------- future: glassy, musical, a little holographic

PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0]  # C5 D5 E5 G5 A5, so fast typing sounds like a melody


def glass_tone(freq, duration, tau, bend=0.02):
    """FM tone with a bright start that mellows, plus a faint upper shimmer."""
    t = axis(duration)
    f = freq * (1 + bend * np.exp(-t / 0.012))
    index = 3.0 * np.exp(-t / 0.025)
    phase = TAU * np.cumsum(f) / SR
    tone = np.sin(phase + index * np.sin(2 * phase))
    shimmer = 0.25 * np.sin(3 * phase) * np.exp(-t / 0.03)
    return (tone + shimmer) * np.exp(-t / tau) * np.minimum(1, t / 0.001)


def future_key(rng, freq):
    buf = np.zeros(int(0.45 * SR))
    place(buf, 0.45 * burst(rng, 0.008, 0.0012, lo=3000, hi=14000), 0)
    place(buf, 0.9 * glass_tone(jitter(rng, freq, 0.004), 0.3, 0.07), 0.001)
    place(buf, 0.25 * ring(80, 0.02, 0.1), 0)  # soft sub-bass tap
    return echo(buf, [(0.085, 0.3), (0.17, 0.14)], hi=4500)


def future_return(rng):
    buf = np.zeros(int(1.1 * SR))
    # A rising zip: two detuned chirps under a hump envelope.
    t = axis(0.32)
    freq = 350 * (6000 / 350) ** (t / t[-1])
    hump = np.sin(np.pi * t / t[-1]) ** 1.5
    for detune, gain in [(1.0, 0.5), (1.007, 0.35)]:
        place(buf, gain * hump * np.sin(TAU * np.cumsum(freq * detune) / SR), 0)
    place(buf, 0.1 * hump * fft_filter(rng.standard_normal(len(t)), lo=1500, hi=9000), 0)
    # Three chimes (G5 C6 E6) resolve the line.
    for i, note in enumerate([783.99, 1046.5, 1318.5]):
        place(buf, 0.7 * glass_tone(note, 0.6, 0.16), 0.30 + 0.075 * i)
    place(buf, 0.35 * glass_tone(2093.0, 0.5, 0.2, bend=0), 0.53)  # sparkle on top
    return echo(buf, [(0.14, 0.3), (0.28, 0.16), (0.42, 0.08)], hi=5000)


# ---------------------------------------------------------------- output

def trim(x, threshold=0.002):
    idx = np.where(np.abs(x) > threshold * np.abs(x).max())[0]
    return x[:idx[-1] + 1]


def audible_rms(x):
    active = x[np.abs(x) > 0.01]
    return np.sqrt(np.mean(active ** 2))


def write_wav(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def master(x, rms_target, peak_limit=0.95, fade=0.01):
    """Trims silence, matches loudness across themes, limits peaks softly and fades out the end."""
    x = trim(x)
    x = x * (rms_target / audible_rms(x))
    over = np.abs(x) > peak_limit
    x[over] = np.sign(x[over]) * (peak_limit + (1 - peak_limit) * np.tanh((np.abs(x[over]) - peak_limit) / (1 - peak_limit)))
    n = int(fade * SR)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def classic_key_rms():
    with wave.open(os.path.join(OUT, 'classic', 'key-1.wav')) as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(float) / 32768
        data = data.reshape(-1, w.getnchannels()).mean(axis=1)
    return audible_rms(data)


def main():
    target = classic_key_rms()
    print(f'loudness target (classic key RMS): {target:.3f}')

    rng = np.random.default_rng(1925)
    sounds = {
        'portable/key-1.wav': portable_key(rng),
        'portable/key-2.wav': portable_key(rng),
        'portable/key-3.wav': portable_key(rng),
        'portable/return-1.wav': portable_return(rng),
    }
    rng = np.random.default_rng(2077)
    for i, note in enumerate(PENTATONIC):
        sounds[f'future/key-{i + 1}.wav'] = future_key(rng, note)
    sounds['future/return-1.wav'] = future_return(rng)

    for name, x in sounds.items():
        x = master(x, target)
        write_wav(os.path.join(OUT, name), x)
        print(f'{name:24s} {len(x) / SR * 1000:6.0f} ms  peak {np.abs(x).max():.2f}  rms {audible_rms(x):.3f}')


if __name__ == '__main__':
    main()
