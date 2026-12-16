import * as fs from 'fs';
import * as path from 'path';
import { KeyId, keyCap, keyFromName, LAYOUT } from './keys';
import { bundledSounds, resolveCustomFile } from './themes';

// ---- The sounds a key can be given -------------------------------------------------------------

export const SILENT = 'silent';

export interface LibrarySound {
    id: string;
    label: string; // at most 3 characters, shown in the key map
    file: string;
    group: string;
}

/** Everything a key can be assigned: the generated kit, the recorded typewriters, silence, or a file of your own. */
export class SoundLibrary {
    public readonly sounds: LibrarySound[] = [];
    private readonly _byId = new Map<string, LibrarySound>();

    constructor(audioRoot: string) {
        const kit = path.join(audioRoot, 'kit');
        const manifest: Record<string, { file: string; label: string }> =
            JSON.parse(fs.readFileSync(path.join(kit, 'manifest.json'), 'utf8'));
        for (const [id, { file, label }] of Object.entries(manifest)) {
            this._add({ id, label, file: path.join(kit, file), group: 'kit' });
        }
        for (const theme of ['classic', 'portable', 'future'] as const) {
            const { keys, returns } = bundledSounds(audioRoot, theme);
            [...keys, ...returns].forEach(file => {
                this._add({ id: `${theme}-${path.basename(file, '.wav')}`, label: 'rec', file, group: 'recording' });
            });
        }
    }

    public get(id: string): LibrarySound | undefined {
        return this._byId.get(id.toLowerCase());
    }

    /** Resolves what is written after a key: a sound name, `silent`, or the path of a sound file. */
    public resolve(value: string): { file: string | null } | { problem: string } {
        const text = value.trim();
        if (text.toLowerCase() === SILENT) {
            return { file: null };
        }
        const known = this.get(text);
        if (known) {
            return { file: known.file };
        }
        if (/^(~|\/|\\|[a-z]:)/i.test(text)) {
            const custom = resolveCustomFile(text);
            return custom && 'path' in custom ? { file: custom.path } : { problem: custom && 'problem' in custom ? custom.problem : 'no file' };
        }
        return { problem: `unknown sound "${text}"` };
    }

    public label(value: string): string {
        const known = this.get(value);
        if (known) {
            return known.label;
        }
        return value.toLowerCase() === SILENT ? '---' : 'fil';
    }

    private _add(sound: LibrarySound) {
        this.sounds.push(sound);
        this._byId.set(sound.id.toLowerCase(), sound);
    }
}

// ---- The preset keyboard -----------------------------------------------------------------------

export type KeyMap = Record<KeyId, string>;

const notes = (timbre: string, keys: string, names: string) =>
    keys.split('').map((key, i) => [key, `${timbre}-${names.split(' ')[i]}`] as const);

// Rows have their own instrument so you can hear where on the keyboard you are, and every key still differs.
export const DEFAULT_KEYMAP: KeyMap = Object.fromEntries([
    ...notes('bass', 'zxcvbnm', 'c3 d3 e3 f3 g3 a3 b3'),
    ...notes('keys', 'asdfghjkl', 'c4 d4 e4 f4 g4 a4 b4 c5 d5'),
    ...notes('glass', 'qwertyuiop', 'c5 d5 e5 f5 g5 a5 b5 c6 d6 e6'),
    ...notes('marimba', '1234567890', 'c4 d4 e4 g4 a4 c5 d5 e5 g5 a5'),
    ...'`-=[]\\;\',./'.split('').map((key, i) =>
        [key, ['tick', 'tock', 'knock', 'rim', 'snap', 'pop', 'clack', 'tap', 'clink', 'thock', 'ping'][i]] as const),
    ['space', 'thud'], ['enter', 'classic-return-1'], ['tab', 'woodblock'],
    ['backspace', 'rewind'], ['delete', 'rewind-up'],
    ['up', 'tick-up'], ['down', 'tick-down'], ['left', 'tick-left'], ['right', 'tick-right'],
]);

// ---- The key sounds document -------------------------------------------------------------------

export const EDIT_MARKER = '# -------------------- edit below this line --------------------';

export interface Problem {
    line: number; // zero-based, in the whole document
    message: string;
}

export interface ParsedKeyMap {
    // What the document says for every key (defaults fill in the keys it leaves out or gets wrong).
    keyMap: KeyMap;
    problems: Problem[];
}

/** Reads the lines under the marker as `key  sound`; the map above the marker is ignored. */
export function parseKeyMap(text: string, library: SoundLibrary): ParsedKeyMap {
    const lines = text.split(/\r?\n/);
    const marker = lines.findIndex(l => l.trim() === EDIT_MARKER);
    const keyMap: KeyMap = { ...DEFAULT_KEYMAP };
    const problems: Problem[] = [];
    const seen = new Set<KeyId>();

    lines.forEach((raw, line) => {
        const content = raw.trim();
        if (line <= marker || content === '' || content.startsWith('#')) {
            return;
        }
        const split = /^(\S+)\s+(.+)$/.exec(content);
        if (!split) {
            problems.push({ line, message: 'write a key, some space, then a sound (for example: a  keys-c4)' });
            return;
        }
        const key = keyFromName(split[1]);
        if (!key) {
            problems.push({ line, message: `"${split[1]}" is not a key this keyboard has` });
            return;
        }
        const resolved = library.resolve(split[2]);
        if ('problem' in resolved) {
            problems.push({ line, message: resolved.problem });
            return;
        }
        if (seen.has(key)) {
            problems.push({ line, message: `${key} is already set above; this line wins` });
        }
        seen.add(key);
        keyMap[key] = split[2].trim();
    });
    return { keyMap, problems };
}

/** The keyboard drawn in text, one line per row: `a:kC4` is the A key playing the keys-timbre C4. */
export function renderKeyboard(keyMap: KeyMap, library: SoundLibrary): string[] {
    return LAYOUT.map(row => '#   ' + ' '.repeat(row.indent * 2)
        + row.keys.map(key => `${keyCap(key)}:${library.label(keyMap[key] ?? '???').padEnd(3)} `).join('').trimEnd());
}

const HEADER_TITLE = '# TYPEWRITER SOUNDS · DEV MODE · every key has its own sound. This map updates as you edit.';

/** The block above the marker. Always the same number of lines, so rewriting it never moves your cursor. */
export function buildHeader(keyMap: KeyMap, library: SoundLibrary, problems: number): string[] {
    return [
        HEADER_TITLE,
        '#',
        ...renderKeyboard(keyMap, library),
        '#',
        problems > 0
            ? `# ${problems} line${problems === 1 ? '' : 's'} need attention (underlined below); the preset sound plays for those keys.`
            : '# Each line below is "key  sound". Put the cursor on a line to hear it, press Ctrl+Space to see the sounds.',
        '# A sound is a kit name, a recording (classic-key-1, future-key-3 ...), silent, or the full path of your own file.',
        EDIT_MARKER,
    ];
}

const GROUPS: { title: string; keys: KeyId[] }[] = LAYOUT.map((row, i) => ({
    title: ['Number row', 'Top row', 'Home row', 'Bottom row', 'Space, arrows and delete'][i],
    keys: row.keys,
}));

export function buildDocument(keyMap: KeyMap, library: SoundLibrary): string {
    const body = GROUPS.flatMap(group => [
        '', `# ${group.title}`,
        ...group.keys.map(key => `${key.padEnd(10)}${keyMap[key]}`),
    ]);
    return [...buildHeader(keyMap, library, 0), ...body, ''].join('\n');
}

/** Index of the last header line (the marker), or -1 when someone deleted it. */
export function headerEnd(text: string): number {
    return text.split(/\r?\n/).findIndex(l => l.trim() === EDIT_MARKER);
}
