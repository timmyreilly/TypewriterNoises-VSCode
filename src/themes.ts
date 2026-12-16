import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export type BundledThemeId = 'classic' | 'portable' | 'future';
export type ThemeId = BundledThemeId | 'custom';

export interface ThemeInfo {
    id: ThemeId;
    label: string;
    description: string;
}

// Variant counts match the files in src/audio/<theme>/ (key-N.wav and return-N.wav, numbered from 1).
const BUNDLED: Record<BundledThemeId, ThemeInfo & { keys: number; returns: number }> = {
    classic: { id: 'classic', label: 'Classic', description: 'A recorded vintage typewriter', keys: 1, returns: 1 },
    portable: { id: 'portable', label: 'Portable', description: 'A lighter, snappier portable typewriter', keys: 3, returns: 1 },
    future: { id: 'future', label: 'Typewriter from the Future', description: 'Glassy, musical keys with a chiming carriage return', keys: 5, returns: 1 },
};

export const THEMES: ThemeInfo[] = [
    ...Object.values(BUNDLED).map(({ id, label, description }) => ({ id, label, description })),
    { id: 'custom', label: 'Custom', description: 'Your own sound files' },
];

export function isThemeId(value: unknown): value is ThemeId {
    return value === 'custom' || (typeof value === 'string' && value in BUNDLED);
}

export function themeLabel(id: ThemeId): string {
    return THEMES.find(t => t.id === id)?.label ?? id;
}

export function bundledSounds(audioRoot: string, id: BundledThemeId): { keys: string[]; returns: string[] } {
    const spec = BUNDLED[id];
    const files = (kind: string, count: number) =>
        Array.from({ length: count }, (_, i) => path.join(audioRoot, id, `${kind}-${i + 1}.wav`));
    return { keys: files('key', spec.keys), returns: files('return', spec.returns) };
}

export type CustomFile = { path: string } | { problem: string } | undefined;

/** Resolves a user-entered sound path: expands "~", and requires an absolute path to an existing file. */
export function resolveCustomFile(raw: string | undefined): CustomFile {
    const value = raw?.trim();
    if (!value) {
        return undefined;
    }
    const expanded = value === '~' || value.startsWith('~/') || value.startsWith('~\\')
        ? path.join(os.homedir(), value.slice(1))
        : value;
    if (!path.isAbsolute(expanded)) {
        return { problem: `"${value}" is not an absolute path` };
    }
    let stat: fs.Stats;
    try {
        stat = fs.statSync(expanded);
    } catch {
        return { problem: `"${expanded}" was not found` };
    }
    return stat.isFile() ? { path: expanded } : { problem: `"${expanded}" is not a file` };
}

/** Picks a random variant, never the same one twice in a row so fast typing doesn't sound like a machine gun. */
export function pickVariant<T>(items: T[], previous: number): number {
    if (items.length <= 1) {
        return 0;
    }
    if (previous < 0 || previous >= items.length) {
        return Math.floor(Math.random() * items.length);
    }
    const next = Math.floor(Math.random() * (items.length - 1));
    return next >= previous ? next + 1 : next;
}
