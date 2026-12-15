// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import path = require('path');
import * as vscode from 'vscode';
import EditorObserver from './editor';
import * as ourSound from './sound';

let audioPlayer: AudioPlay, controller: EditorObserver;
// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

    // Use the console to output diagnostic information (console.log) and errors (console.error)
    // This line of code will only be executed once when your extension is activated
    console.log('Congratulations, your extension "typewriter-sounds" is now active!');

    audioPlayer = audioPlayer || new AudioPlay();
    controller = controller || new EditorObserver(audioPlayer);
    // The command has been defined in the package.json file
    // Now provide the implementation of the command with registerCommand
    // The commandId parameter must match the command field in package.json
    let disposable = vscode.commands.registerCommand('typewriter-sounds.helloWorld', () => {
        // The code you place here will be executed every time your command is executed
        // Display a message box to the user
        vscode.window.showInformationMessage('Hello World from typewriter-sounds!');
    });

    context.subscriptions.push(controller);
    context.subscriptions.push(disposable);
    context.subscriptions.push({ dispose: () => ourSound.dispose() });
    audioPlayer.preload();

    const api: TypewriterSoundsApi = { onDidPlay: audioPlayer.onDidPlay };
    return api;
}

export interface PlayEvent {
    kind: 'keystroke' | 'return';
    file: string;
    // Settles when the OS audio player has played the sound (on Windows: started it); rejects if it fails.
    completed: Promise<void>;
}

export class AudioPlay {
    private _keypressPath: string = path.join(__dirname, '..', 'src', 'audio', 'typewriter-key-1.wav');
    private _carriageReturnPath: string = path.join(__dirname, '..', 'src', 'audio', 'typewriter-return-1.wav');
    private _emitter = new vscode.EventEmitter<PlayEvent>();

    public readonly onDidPlay = this._emitter.event;

    // Warms up the audio host so the first keystroke isn't slower than the rest.
    public preload() {
        ourSound.preload([this._keypressPath, this._carriageReturnPath])
            .catch(err => console.error('typewriter-sounds: failed to preload sounds', err));
    }

    public playKeystroke() {
        this._play('keystroke', this._keypressPath);
    }

    public playCarriageReturn() {
        this._play('return', this._carriageReturnPath);
    }

    private _play(kind: PlayEvent['kind'], file: string) {
        const completed: Promise<void> = ourSound.play(file);
        completed.catch(err => console.error(`typewriter-sounds: failed to play ${file}`, err));
        this._emitter.fire({ kind, file, completed });
    }
}

export interface TypewriterSoundsApi {
    onDidPlay: vscode.Event<PlayEvent>;
}

// This method is called when your extension is deactivated
export function deactivate() { }
