import * as vscode from 'vscode';
import {
    buildDocument, buildHeader, DEFAULT_KEYMAP, headerEnd, KeyMap, parseKeyMap, SILENT,
} from './devmode';
import { keyFromName } from './keys';
import { AudioPlay } from './player';

const DEBOUNCE_MS = 300;

/**
 * The key sounds document: a plain text file with the keyboard map at the top and one `key  sound` line per key.
 * Editing a line changes that key's sound as you type, and the map above is redrawn to match.
 */
export default class KeyMapEditor implements vscode.Disposable {
    public readonly uri: vscode.Uri;
    private readonly _diagnostics = vscode.languages.createDiagnosticCollection('typewriter-sounds');
    private readonly _disposables: vscode.Disposable[] = [];
    private _timer: NodeJS.Timeout | undefined;
    private _applying = false;
    private _lastLine = -1;

    constructor(storage: vscode.Uri, private readonly _player: AudioPlay) {
        this.uri = vscode.Uri.joinPath(storage, 'key-sounds.txt');
        this._disposables.push(
            this._diagnostics,
            vscode.workspace.onDidChangeTextDocument(e => this._onEdit(e)),
            vscode.window.onDidChangeTextEditorSelection(e => this._onSelection(e)),
            vscode.languages.registerCompletionItemProvider({ pattern: '**/key-sounds.txt' }, {
                provideCompletionItems: (document, position) => this._complete(document, position),
            }),
        );
    }

    public dispose() {
        clearTimeout(this._timer);
        this._disposables.forEach(d => d.dispose());
    }

    public isKeySoundsDocument(document: vscode.TextDocument) {
        return document.uri.toString() === this.uri.toString();
    }

    /** Loads the saved key sounds (if any) so dev mode plays them from the first keystroke. */
    public async load() {
        try {
            const text = Buffer.from(await vscode.workspace.fs.readFile(this.uri)).toString('utf8');
            this._player.setKeyMap(parseKeyMap(text, this._player.library).keyMap);
        } catch {
            this._player.setKeyMap(DEFAULT_KEYMAP);
        }
    }

    public async open() {
        const document = await this._document();
        const editor = await vscode.window.showTextDocument(document, { preview: false });
        const end = headerEnd(document.getText());
        const line = Math.min(document.lineCount - 1, end + 2);
        editor.selection = new vscode.Selection(line, 0, line, 0);
        editor.revealRange(new vscode.Range(0, 0, line, 0), vscode.TextEditorRevealType.AtTop);
        this._lastLine = line;
        this._apply(document, false);
        return editor;
    }

    /** Puts every key back to the preset sound, keeping the document open if it is. */
    public async reset() {
        const document = await this._document();
        const edit = new vscode.WorkspaceEdit();
        edit.replace(this.uri, new vscode.Range(0, 0, document.lineCount, 0), buildDocument(DEFAULT_KEYMAP, this._player.library));
        this._applying = true;
        try {
            await vscode.workspace.applyEdit(edit);
        } finally {
            this._applying = false;
        }
        await document.save();
        this._apply(document, false);
    }

    private async _document() {
        try {
            await vscode.workspace.fs.stat(this.uri);
        } catch {
            await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(this.uri, '..'));
            const text = buildDocument(this._player.keyMap, this._player.library);
            await vscode.workspace.fs.writeFile(this.uri, Buffer.from(text, 'utf8'));
        }
        return vscode.workspace.openTextDocument(this.uri);
    }

    private _onEdit(e: vscode.TextDocumentChangeEvent) {
        if (!this.isKeySoundsDocument(e.document) || this._applying || e.contentChanges.length === 0) {
            return;
        }
        clearTimeout(this._timer);
        this._timer = setTimeout(() => this._apply(e.document, true), DEBOUNCE_MS);
    }

    private _onSelection(e: vscode.TextEditorSelectionChangeEvent) {
        const editor = e.textEditor;
        if (!this.isKeySoundsDocument(editor.document)) {
            return;
        }
        const line = e.selections[0].active.line;
        if (line === this._lastLine) {
            return;
        }
        this._lastLine = line;
        this._previewLine(editor.document, line);
    }

    // Moving onto a line plays it, so arrowing down the list is a tour of the keyboard.
    private _previewLine(document: vscode.TextDocument, line: number) {
        const marker = headerEnd(document.getText());
        if (line <= marker) {
            return;
        }
        const entry = readLine(document.lineAt(line).text);
        if (entry && this._player.keyMap[entry.key] === entry.sound) {
            this._player.previewSound(entry.sound, entry.key);
        }
    }

    private _apply(document: vscode.TextDocument, preview: boolean) {
        if (document.isClosed) {
            return;
        }
        const { keyMap, problems } = parseKeyMap(document.getText(), this._player.library);
        const previous: KeyMap = this._player.keyMap;
        this._player.setKeyMap(keyMap);

        this._diagnostics.set(document.uri, problems.map(p => {
            const range = document.lineAt(Math.min(p.line, document.lineCount - 1)).range;
            return new vscode.Diagnostic(range, p.message, vscode.DiagnosticSeverity.Warning);
        }));

        if (preview) {
            const active = vscode.window.activeTextEditor;
            const line = active && this.isKeySoundsDocument(active.document) ? active.selection.active.line : -1;
            const entry = line >= 0 ? readLine(document.lineAt(line).text) : undefined;
            if (entry && keyMap[entry.key] === entry.sound && previous[entry.key] !== entry.sound) {
                this._player.previewSound(entry.sound, entry.key);
            }
        }
        void this._redrawHeader(document, keyMap, problems.length);
    }

    private async _redrawHeader(document: vscode.TextDocument, keyMap: KeyMap, problems: number) {
        const header = buildHeader(keyMap, this._player.library, problems);
        const end = headerEnd(document.getText());
        const current = end >= 0 ? document.getText(new vscode.Range(0, 0, end, document.lineAt(end).text.length)) : undefined;
        const edit = new vscode.WorkspaceEdit();
        if (current === undefined) {
            edit.insert(document.uri, new vscode.Position(0, 0), header.join('\n') + '\n');
        } else if (current !== header.join('\n')) {
            edit.replace(document.uri, new vscode.Range(0, 0, end, document.lineAt(end).text.length), header.join('\n'));
        } else if (!document.isDirty) {
            return;
        }
        this._applying = true;
        try {
            if (edit.size > 0) {
                await vscode.workspace.applyEdit(edit);
            }
        } finally {
            this._applying = false;
        }
        if (document.isDirty) {
            await document.save();
        }
    }

    private _complete(document: vscode.TextDocument, position: vscode.Position) {
        if (!this.isKeySoundsDocument(document) || position.line <= headerEnd(document.getText())) {
            return undefined;
        }
        const before = document.lineAt(position.line).text.slice(0, position.character);
        if (!/^\S+\s+\S*$/.test(before)) {
            return undefined;
        }
        const items = [...this._player.library.sounds.map(s => ({ id: s.id, detail: `${s.group} · ${s.label}` })),
            { id: SILENT, detail: 'no sound for this key' }];
        return items.map((s, i) => {
            const item = new vscode.CompletionItem(s.id, vscode.CompletionItemKind.Value);
            item.detail = s.detail;
            item.sortText = String(i).padStart(3, '0');
            return item;
        });
    }
}

function readLine(text: string): { key: string; sound: string } | undefined {
    const content = text.trim();
    const split = /^(\S+)\s+(.+)$/.exec(content);
    const key = split && !content.startsWith('#') ? keyFromName(split[1]) : undefined;
    return key && split ? { key, sound: split[2].trim() } : undefined;
}
