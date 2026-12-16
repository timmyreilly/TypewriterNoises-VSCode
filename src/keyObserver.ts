import {
    Disposable, TextDocument, TextDocumentChangeEvent, TextEditor, TextEditorSelectionChangeEvent,
    TextEditorSelectionChangeKind, window, workspace,
} from 'vscode';
import { classifyChange, KeyId, PreviousSelection } from './keys';
import { AudioPlay } from './player';

const EDIT_WINDOW_MS = 50;
const SILENT_SCHEMES = new Set(['output', 'debug', 'vscode-terminal', 'comment']);

/**
 * Dev mode's ears. VS Code never tells extensions which key was pressed, so this works it out
 * from what changed: the text that was inserted or deleted, or (for arrow keys) the cursor moving
 * with the keyboard and nothing typed. Modifier keys and Escape are invisible to extensions.
 */
export default class KeyObserver implements Disposable {
    private _disposable: Disposable;
    private _selection = new Map<string, PreviousSelection>(); // the selection before the latest edit, by document
    private _caret = new Map<string, { line: number; character: number }>();
    private _lastEdit = new Map<string, number>(); // when each document last changed, to tell an edit's own cursor move from an arrow key

    constructor(
        private readonly _player: AudioPlay,
        // Documents where typing should stay quiet, such as the key sounds document itself.
        private readonly _isQuiet: (document: TextDocument) => boolean = () => false,
    ) {
        this._remember(window.activeTextEditor);
        this._disposable = Disposable.from(
            workspace.onDidChangeTextDocument(this._onEdit, this),
            window.onDidChangeTextEditorSelection(this._onSelection, this),
            window.onDidChangeActiveTextEditor(this._remember, this),
        );
    }

    public dispose() {
        this._disposable.dispose();
    }

    private _remember(editor: TextEditor | undefined) {
        if (editor) {
            this._record(editor);
        }
    }

    private _record(editor: TextEditor) {
        const key = editor.document.uri.toString();
        const selection = editor.selection;
        this._selection.set(key, { start: editor.document.offsetAt(selection.start), end: editor.document.offsetAt(selection.end) });
        this._caret.set(key, { line: selection.active.line, character: selection.active.character });
    }

    private _isTypingTarget(document: TextDocument) {
        return document === window.activeTextEditor?.document
            && !SILENT_SCHEMES.has(document.uri.scheme)
            && !this._isQuiet(document);
    }

    private _onEdit(e: TextDocumentChangeEvent) {
        if (e.contentChanges.length > 0) {
            this._lastEdit.set(e.document.uri.toString(), Date.now());
        }
        // Undo, redo and edits made by other extensions or commands aren't keys being pressed.
        if (e.contentChanges.length === 0 || e.reason !== undefined || !this._isTypingTarget(e.document)) {
            return;
        }
        const key = classifyChange(e.contentChanges, this._selection.get(e.document.uri.toString()));
        if (key) {
            this._player.playKey(key);
        }
    }

    private _onSelection(e: TextEditorSelectionChangeEvent) {
        const editor = e.textEditor;
        const id = editor.document.uri.toString();
        const textChanged = Date.now() - (this._lastEdit.get(id) ?? 0) < EDIT_WINDOW_MS;
        const before = this._caret.get(id);
        this._record(editor);

        if (textChanged || e.kind !== TextEditorSelectionChangeKind.Keyboard || !before
            || editor !== window.activeTextEditor || !this._isTypingTarget(editor.document)) {
            return;
        }
        const now = e.selections[0].active;
        const key = arrowFor(before, now);
        if (key) {
            this._player.playKey(key);
        }
    }
}

function arrowFor(before: { line: number; character: number }, now: { line: number; character: number }): KeyId | undefined {
    if (now.line !== before.line) {
        return now.line < before.line ? 'up' : 'down';
    }
    if (now.character !== before.character) {
        return now.character < before.character ? 'left' : 'right';
    }
    return undefined;
}
