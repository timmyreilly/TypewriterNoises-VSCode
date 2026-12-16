// Generates the dev-mode sound kit (src/audio/kit/*.wav and manifest.json). Run: node scripts/make-kit.js
// Deterministic: the committed WAV files are what ships, this script is how they were made.
const fs = require('fs');
const path = require('path');

const RATE = 22050;
const OUT = path.join(__dirname, '..', 'src', 'audio', 'kit');
const NOTE_SEMITONE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const freqOf = (note, octave) => 440 * Math.pow(2, (NOTE_SEMITONE[note] + (octave - 4) * 12 - 9) / 12);

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const buffer = seconds => new Float32Array(Math.round(seconds * RATE));
const env = (t, attack, tau) => Math.min(1, t / attack) * Math.exp(-t / tau);

// Notes: the same pitch in four timbres so rows of the keyboard sound different, not just higher or lower.
const TIMBRES = {
    bass(f, t) {
        return env(t, 0.003, 0.11) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t))
            + 0.6 * env(t, 0.0005, 0.006) * Math.sin(2 * Math.PI * f * 3 * t);
    },
    keys(f, t) {
        const index = 2.2 * Math.exp(-t / 0.05) + 0.25;
        return env(t, 0.002, 0.13) * Math.sin(2 * Math.PI * f * t + index * Math.sin(2 * Math.PI * f * t));
    },
    glass(f, t) {
        return env(t, 0.002, 0.14) * (Math.sin(2 * Math.PI * f * t)
            + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t / 0.05)
            + 0.15 * Math.sin(2 * Math.PI * f * 5.4 * t) * Math.exp(-t / 0.03));
    },
    marimba(f, t) {
        return env(t, 0.001, 0.07) * Math.sin(2 * Math.PI * f * t)
            + 0.5 * env(t, 0.001, 0.02) * Math.sin(2 * Math.PI * f * 4 * t);
    },
};
const TIMBRE_OCTAVE = { bass: 3, keys: 4, glass: 5, marimba: 4 }; // first octave; each timbre spans two octaves
const TIMBRE_LETTER = { bass: 'b', keys: 'k', glass: 'g', marimba: 'm' };

function bandpass(freq, q) {
    const w = 2 * Math.PI * freq / RATE;
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => {
        const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        return y;
    };
}

// Percussion: filtered noise plus a short tone, one per punctuation key.
function percussion({ noiseFreq, q, tau, tone = 0, toneDrop = 0, toneTau = 0.03, seed }) {
    const out = buffer(0.2);
    const rand = rng(seed);
    const filter = bandpass(noiseFreq, q);
    for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        const n = filter(rand() * 2 - 1) * 6;
        const f = tone * (1 - toneDrop * (1 - Math.exp(-t / 0.02)));
        out[i] = env(t, 0.0008, tau) * n + (tone ? env(t, 0.001, toneTau) * Math.sin(2 * Math.PI * f * t) : 0);
    }
    return out;
}
const PERCUSSION = [
    ['tick', 'tik', { noiseFreq: 4200, q: 4, tau: 0.012, seed: 1 }],
    ['tock', 'tok', { noiseFreq: 1500, q: 6, tau: 0.02, tone: 700, toneTau: 0.02, seed: 2 }],
    ['knock', 'knk', { noiseFreq: 600, q: 3, tau: 0.03, tone: 220, toneDrop: 0.3, toneTau: 0.05, seed: 3 }],
    ['rim', 'rim', { noiseFreq: 2400, q: 12, tau: 0.03, tone: 1700, toneTau: 0.015, seed: 4 }],
    ['snap', 'snp', { noiseFreq: 3400, q: 1.5, tau: 0.035, seed: 5 }],
    ['pop', 'pop', { noiseFreq: 900, q: 2, tau: 0.015, tone: 500, toneDrop: 0.6, toneTau: 0.04, seed: 6 }],
    ['clack', 'clk', { noiseFreq: 2000, q: 2.5, tau: 0.02, tone: 1100, toneTau: 0.01, seed: 7 }],
    ['tap', 'tap', { noiseFreq: 5200, q: 6, tau: 0.008, seed: 8 }],
    ['clink', 'lnk', { noiseFreq: 6200, q: 20, tau: 0.06, tone: 3100, toneTau: 0.06, seed: 9 }],
    ['thock', 'thk', { noiseFreq: 400, q: 4, tau: 0.035, tone: 160, toneDrop: 0.5, toneTau: 0.06, seed: 10 }],
    ['ping', 'png', { noiseFreq: 2800, q: 25, tau: 0.09, tone: 2200, toneTau: 0.09, seed: 11 }],
];

function glide(from, to, seconds, tau) {
    const out = buffer(seconds);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        phase += 2 * Math.PI * (from + (to - from) * (t / seconds)) / RATE;
        out[i] = env(t, 0.004, tau) * Math.sin(phase);
    }
    return out;
}
function tone(freq, seconds, tau, partials = [[1, 1]]) {
    const out = buffer(seconds);
    for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        out[i] = env(t, 0.002, tau) * partials.reduce((s, [r, g]) => s + g * Math.sin(2 * Math.PI * freq * r * t), 0);
    }
    return out;
}

const sounds = []; // { id, label, samples }
for (const [timbre, firstOctave] of Object.entries(TIMBRE_OCTAVE)) {
    for (let octave = firstOctave; octave < firstOctave + 2; octave++) {
        for (const note of 'cdefgab') {
            const f = freqOf(note, octave);
            const samples = buffer(0.22);
            for (let i = 0; i < samples.length; i++) {
                samples[i] = TIMBRES[timbre](f, i / RATE);
            }
            sounds.push({ id: `${timbre}-${note}${octave}`, label: `${TIMBRE_LETTER[timbre]}${note.toUpperCase()}${octave}`, samples });
        }
    }
}
for (const [id, label, spec] of PERCUSSION) {
    sounds.push({ id, label, samples: percussion(spec) });
}
sounds.push(
    { id: 'thud', label: 'thd', samples: glide(130, 55, 0.18, 0.07) },
    { id: 'rewind', label: 'rwd', samples: glide(900, 220, 0.14, 0.08) },
    { id: 'rewind-up', label: 'fwd', samples: glide(220, 900, 0.14, 0.08) },
    { id: 'woodblock', label: 'wod', samples: tone(880, 0.12, 0.018, [[1, 1], [1.5, 0.6]]) },
    { id: 'tick-up', label: 'tu', samples: tone(1500, 0.06, 0.012) },
    { id: 'tick-down', label: 'td', samples: tone(900, 0.06, 0.012) },
    { id: 'tick-left', label: 'tl', samples: tone(1150, 0.06, 0.012, [[1, 1], [2, 0.3]]) },
    { id: 'tick-right', label: 'tr', samples: tone(1300, 0.06, 0.012, [[1, 1], [2, 0.3]]) },
    { id: 'bell', label: 'bel', samples: tone(1320, 0.5, 0.18, [[1, 1], [2.4, 0.4], [4.1, 0.2]]) },
);

function wav(samples) {
    let peak = 0;
    samples.forEach(s => peak = Math.max(peak, Math.abs(s)));
    const gain = peak > 0 ? 0.5 / peak : 1; // quieter than the recordings' peaks, because sustained notes sound louder and overlap
    const data = Buffer.alloc(samples.length * 2);
    samples.forEach((s, i) => {
        const fade = Math.min(1, (samples.length - i) / (RATE * 0.003)); // so no sound ends on a click
        data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s * gain * fade)) * 32767), i * 2);
    });
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + data.length, 4);
    header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(RATE, 24);
    header.writeUInt32LE(RATE * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(data.length, 40);
    return Buffer.concat([header, data]);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const manifest = {};
for (const { id, label, samples } of sounds) {
    fs.writeFileSync(path.join(OUT, `${id}.wav`), wav(samples));
    manifest[id] = { file: `${id}.wav`, label };
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const bytes = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`Wrote ${sounds.length} sounds (${(bytes / 1024).toFixed(0)} KB) to ${OUT}`);
