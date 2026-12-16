// The keyboard dev mode knows about (US layout). A key is identified by its unshifted character or a name like "enter".
export type KeyId = string;

const ROWS = ['`1234567890-=', 'qwertyuiop[]\\', "asdfghjkl;'", 'zxcvbnm,./'];
const SHIFTED = ['~!@#$%^&*()_+', 'QWERTYUIOP{}|', 'ASDFGHJKL:"', 'ZXCVBNM<>?'];

// Rows as they are drawn in the key map, with the stagger (in cells, doubled) a real keyboard has.
export const LAYOUT: { keys: KeyId[]; indent: number }[] = [
    { keys: [...ROWS[0], 'backspace'], indent: 0 },
    { keys: ['tab', ...ROWS[1]], indent: 1 },
    { keys: [...ROWS[2], 'enter'], indent: 2 },
    { keys: [...ROWS[3]], indent: 3 },
    { keys: ['space', 'left', 'up', 'down', 'right', 'delete'], indent: 4 },
];

export const ALL_KEYS: KeyId[] = LAYOUT.flatMap(r => r.keys);

const CAPS: Record<string, string> = {
    backspace: '⌫', delete: '⌦', enter: '⏎', tab: '⇥', space: '␣', left: '←', right: '→', up: '↑', down: '↓',
};

/** What is printed on the key in the map. */
export function keyCap(key: KeyId): string {
    return CAPS[key] ?? key;
}

const BY_CHAR = new Map<string, KeyId>();
ROWS.forEach((row, r) => [...row].forEach((ch, i) => {
    BY_CHAR.set(ch, ch);
    BY_CHAR.set(SHIFTED[r][i], ch);
}));

const BY_NAME: Record<string, KeyId> = {
    space: 'space', spacebar: 'space', enter: 'enter', return: 'enter', tab: 'tab',
    backspace: 'backspace', bksp: 'backspace', delete: 'delete', del: 'delete',
    left: 'left', right: 'right', up: 'up', down: 'down',
};

/** The key that types this character (shifted characters belong to the same key as their base). */
export function keyForChar(ch: string): KeyId | undefined {
    if (ch === ' ') { return 'space'; }
    if (ch === '\t') { return 'tab'; }
    if (ch === '\n' || ch === '\r') { return 'enter'; }
    return BY_CHAR.get(ch) ?? BY_CHAR.get(ch.toLowerCase());
}

/** Reads a key as written in the key sounds document: "a", "A", "?" (shifted /), "space", "bksp"... */
export function keyFromName(name: string): KeyId | undefined {
    const named = BY_NAME[name.toLowerCase()];
    return named ?? (name.length === 1 ? keyForChar(name) : undefined);
}

export interface TextChange {
    text: string;
    rangeOffset: number;
    rangeLength: number;
}

export interface PreviousSelection {
    start: number;
    end: number;
}

/**
 * Works out which key most likely caused an edit. VS Code doesn't report key presses to extensions, so this
 * reads the edit itself: typed text, auto-closed pairs and auto-indent count as a key, large pastes and
 * completions don't.
 */
export function classifyChange(changes: readonly TextChange[], previous?: PreviousSelection): KeyId | undefined {
    const change = changes[0];
    if (!change) {
        return undefined;
    }
    if (change.text === '') {
        const forward = previous && previous.start === previous.end && previous.start === change.rangeOffset
            && change.rangeLength === 1;
        return change.rangeLength > 0 ? (forward ? 'delete' : 'backspace') : undefined;
    }
    const text = change.text;
    if (/^\r?\n/.test(text)) {
        return 'enter';
    }
    if (/^[ \t]+$/.test(text)) {
        return text === ' ' ? 'space' : 'tab';
    }
    return text.length <= 2 ? keyForChar(text[0]) : undefined;
}
