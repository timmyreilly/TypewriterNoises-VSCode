import { Disposable, TextEditor, TextEditorSelectionChangeEvent, window } from "vscode";
import { AudioPlay } from './extension';

export default class EditorObserver implements Disposable {
    private _disposable: Disposable;
    private _audioPlayer: AudioPlay;
    private _lastDocumentKey: string | undefined;
    private _lastLine = 0;

    constructor(audioplayer: AudioPlay) {
        this._audioPlayer = audioplayer;
        this._resetBaseline(window.activeTextEditor);

        this._disposable = Disposable.from(
            window.onDidChangeTextEditorSelection(this._onSelectionChange, this),
            window.onDidChangeActiveTextEditor(this._resetBaseline, this),
        );
    }

    public dispose() {
        this._disposable.dispose();
    }

    // Switching editors changes what's on screen but isn't typing, so make no noise.
    private _resetBaseline(editor: TextEditor | undefined) {
        this._lastDocumentKey = editor && this._documentKey(editor);
        this._lastLine = editor ? editor.selection.end.line : 0;
    }

    private _onSelectionChange(e: TextEditorSelectionChangeEvent) {
        if (e.textEditor !== window.activeTextEditor) {
            return;
        }

        // The document version only changes on edits, so cursor movement stays silent.
        const key = this._documentKey(e.textEditor);
        const hasTextChanged = key !== this._lastDocumentKey;
        this._lastDocumentKey = key;

        const line = e.selections[0].end.line;
        const lineChanged = line !== this._lastLine;
        this._lastLine = line;

        if (!hasTextChanged) {
            return;
        }
        if (lineChanged) {
            this._audioPlayer.playCarriageReturn();
        } else {
            this._audioPlayer.playKeystroke();
        }
    }

    private _documentKey(editor: TextEditor) {
        return `${editor.document.uri.toString()}@${editor.document.version}`;
    }
}
