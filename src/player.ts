import * as vscode from 'vscode';
import { DEFAULT_KEYMAP, KeyMap, SoundLibrary } from './devmode';
import { KeyId } from './keys';
import * as ourSound from './sound';
import { bundledSounds, isThemeId, pickVariant, resolveCustomFile, ThemeId } from './themes';

export interface PlayEvent {
    kind: 'keystroke' | 'return';
    file: string;
    // Set in dev mode: the key that was pressed.
    key?: KeyId;
    theme: ThemeId;
    // True for the short demo played while choosing a theme, as opposed to real typing.
    preview: boolean;
    // Settles when the OS audio player has played the sound (on Windows: started it); rejects if it fails.
    completed: Promise<void>;
}

export interface SoundSettings {
    enabled: boolean;
    theme: ThemeId;
    volume: number;
    customKeystrokeSound: string;
    customReturnSound: string;
    // Dev mode: every key has its own sound (see devmode.ts) instead of the theme's keystroke and return.
    devMode: boolean;
}

export interface SoundState extends SoundSettings {
    keys: string[];
    returns: string[];
    // Why the custom sounds can't be used (the bundled classic sound plays instead); empty when all is well.
    problems: string[];
}

export function readSettings(): SoundSettings {
    const config = vscode.workspace.getConfiguration('typewriterSounds');
    const theme = config.get<string>('theme');
    const volume = Number(config.get('volume', 0.5));
    return {
        enabled: config.get<boolean>('enabled', true),
        theme: isThemeId(theme) ? theme : 'classic',
        volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.5,
        customKeystrokeSound: config.get<string>('customKeystrokeSound', ''),
        customReturnSound: config.get<string>('customReturnSound', ''),
        devMode: config.get<boolean>('devMode', false),
    };
}

const PREVIEW_GAP_MS = 150;
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export class AudioPlay {
    private _emitter = new vscode.EventEmitter<PlayEvent>();
    private _stateEmitter = new vscode.EventEmitter<SoundState>();
    private _state: SoundState;
    private _signature = '';
    private _lastKey = -1;
    private _lastReturn = -1;
    private _previewId = 0;
    private _keyMap: KeyMap = { ...DEFAULT_KEYMAP };
    // The file each key plays; null means the key is silent.
    private _keyFiles = new Map<KeyId, string | null>();

    public readonly onDidPlay = this._emitter.event;
    public readonly onDidChangeState = this._stateEmitter.event;
    public readonly library: SoundLibrary;

    constructor(private readonly _audioRoot: string) {
        this.library = new SoundLibrary(_audioRoot);
        this._applyKeyMap(this._keyMap);
        this._state = this._resolve(readSettings());
    }

    public get state(): SoundState {
        return this._state;
    }

    public get keyMap(): KeyMap {
        return this._keyMap;
    }

    /** Changes which sound each key plays in dev mode. */
    public setKeyMap(keyMap: KeyMap) {
        this._keyMap = { ...keyMap };
        this._applyKeyMap(this._keyMap);
        this._preloadKeys();
    }

    public playKey(key: KeyId) {
        if (!this._state.enabled || !this._state.devMode) {
            return;
        }
        const file = this._keyFiles.get(key);
        if (file) {
            this._play(key === 'enter' ? 'return' : 'keystroke', file, this._state.theme, false, this._state.volume, key);
        }
    }

    /** Plays one sound by its name or path, for trying it out while editing key sounds. */
    public previewSound(value: string, key?: KeyId) {
        const resolved = this.library.resolve(value);
        if ('file' in resolved && resolved.file) {
            this._play('keystroke', resolved.file, this._state.theme, true, this._state.volume, key);
        }
    }

    // Warms up the audio host so the first keystroke isn't slower than the rest.
    public preload() {
        this.refresh(true);
    }

    /** Re-reads the settings; only does work (and notifies) when something changed, unless forced. */
    public refresh(force = false) {
        const next = this._resolve(readSettings());
        const signature = JSON.stringify(next);
        if (signature === this._signature && !force) {
            return;
        }
        const changed = signature !== this._signature;
        this._signature = signature;
        this._state = next;
        this._lastKey = this._lastReturn = -1;

        ourSound.reset()
            .then(() => ourSound.preload(
                next.devMode ? this._keyFilePaths() : [...next.keys, ...next.returns], next.volume))
            .catch(err => console.error('typewriter-sounds: failed to preload sounds', err));
        if (changed) {
            this._stateEmitter.fire(next);
        }
    }

    public playKeystroke() {
        if (this._state.enabled && !this._state.devMode) {
            this._lastKey = pickVariant(this._state.keys, this._lastKey);
            this._play('keystroke', this._state.keys[this._lastKey], this._state.theme, false);
        }
    }

    public playCarriageReturn() {
        if (this._state.enabled && !this._state.devMode) {
            this._lastReturn = pickVariant(this._state.returns, this._lastReturn);
            this._play('return', this._state.returns[this._lastReturn], this._state.theme, false);
        }
    }

    /** Plays a short demo (three keys and a carriage return) of a theme using the current volume and custom files. */
    public async preview(theme: ThemeId) {
        const id = ++this._previewId;
        const sounds = this._resolve({ ...readSettings(), theme });
        let last = -1;
        for (let i = 0; i < 3; i++) {
            last = pickVariant(sounds.keys, last);
            this._play('keystroke', sounds.keys[last], theme, true, sounds.volume);
            await delay(PREVIEW_GAP_MS);
            if (id !== this._previewId) { return; } // a newer preview took over
        }
        await delay(PREVIEW_GAP_MS);
        if (id === this._previewId) {
            this._play('return', sounds.returns[0], theme, true, sounds.volume);
        }
    }

    public cancelPreview() {
        this._previewId++;
    }

    private _resolve(settings: SoundSettings): SoundState {
        const classic = bundledSounds(this._audioRoot, 'classic');
        if (settings.theme !== 'custom') {
            return { ...settings, ...bundledSounds(this._audioRoot, settings.theme), problems: [] };
        }

        const key = resolveCustomFile(settings.customKeystrokeSound);
        const ret = resolveCustomFile(settings.customReturnSound);
        const problems = [key, ret].flatMap(f => f && 'problem' in f ? [f.problem] : []);
        if (!key && !ret) {
            problems.push('no custom sound files are set');
        }
        return {
            ...settings,
            keys: key && 'path' in key ? [key.path] : classic.keys,
            returns: ret && 'path' in ret ? [ret.path] : classic.returns,
            problems,
        };
    }

    private _applyKeyMap(keyMap: KeyMap) {
        this._keyFiles.clear();
        for (const [key, value] of Object.entries(keyMap)) {
            const resolved = this.library.resolve(value);
            this._keyFiles.set(key, 'file' in resolved ? resolved.file : this._fallbackFile(key));
        }
    }

    // A sound that can't be found falls back to the preset for that key, so the keyboard never goes quiet by accident.
    private _fallbackFile(key: KeyId): string | null {
        const resolved = this.library.resolve(DEFAULT_KEYMAP[key] ?? '');
        return 'file' in resolved ? resolved.file : null;
    }

    private _keyFilePaths(): string[] {
        return [...new Set([...this._keyFiles.values()].filter((f): f is string => !!f))];
    }

    private _preloadKeys() {
        if (this._state.devMode) {
            ourSound.preload(this._keyFilePaths(), this._state.volume)
                .catch(err => console.error('typewriter-sounds: failed to preload key sounds', err));
        }
    }

    private _play(kind: PlayEvent['kind'], file: string, theme: ThemeId, preview: boolean, volume = this._state.volume, key?: KeyId) {
        const completed: Promise<void> = ourSound.play(file, volume);
        completed.catch(err => console.error(`typewriter-sounds: failed to play ${file}`, err));
        this._emitter.fire({ kind, file, key, theme, preview, completed });
    }
}
