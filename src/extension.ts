import * as path from 'path';
import * as vscode from 'vscode';
import EditorObserver from './editor';
import KeyMapEditor from './keymapEditor';
import KeyObserver from './keyObserver';
import { AudioPlay, PlayEvent, SoundState } from './player';
import * as ourSound from './sound';
import { THEMES, ThemeId, themeLabel } from './themes';

export type { PlayEvent, SoundState } from './player';

const SECTION = 'typewriterSounds';
const AUDIO_EXTENSIONS = ['wav', 'mp3', 'm4a', 'ogg', 'flac', 'aiff', 'wma'];

export interface TypewriterSoundsApi {
    onDidPlay: vscode.Event<PlayEvent>;
    // The sounds currently in effect, after settings and fallbacks are applied.
    getState(): SoundState;
}

const settings = () => vscode.workspace.getConfiguration(SECTION);
const update = (key: string, value: unknown) => settings().update(key, value, vscode.ConfigurationTarget.Global);

export function activate(context: vscode.ExtensionContext) {
    const audioPlayer = new AudioPlay(path.join(context.extensionPath, 'src', 'audio'));
    const controller = new EditorObserver(audioPlayer);
    const keyMapEditor = new KeyMapEditor(context.globalStorageUri, audioPlayer);
    const keyObserver = new KeyObserver(audioPlayer, document => keyMapEditor.isKeySoundsDocument(document));

    const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.command = 'typewriter-sounds.selectSound';
    const renderStatusBar = (state: SoundState) => {
        const label = state.devMode ? 'Dev mode' : themeLabel(state.theme);
        statusBar.text = state.enabled ? `$(unmute) ${label}` : '$(mute) Typewriter off';
        statusBar.tooltip = state.enabled
            ? `Typewriter Sounds: ${label} (click to change)`
            : 'Typewriter Sounds is off (click to choose a sound)';
        if (settings().get('showStatusBarItem', true)) {
            statusBar.show();
        } else {
            statusBar.hide();
        }
    };

    let warnedAbout = '';
    const warnAboutCustomSounds = (state: SoundState) => {
        const message = state.problems.join('; ');
        const isNew = message !== '' && message !== warnedAbout;
        warnedAbout = message;
        if (isNew) {
            vscode.window
                .showWarningMessage(`Typewriter Sounds: ${message}. Playing the classic sound instead.`, 'Choose files')
                .then(choice => choice && vscode.commands.executeCommand('typewriter-sounds.chooseCustomSounds'));
        }
    };

    const chooseCustomSounds = async () => {
        const keystroke = await pickAudioFile('Choose the keystroke sound');
        if (!keystroke) {
            return false;
        }
        const wantsReturn = await vscode.window.showInformationMessage(
            'Choose a carriage return sound as well? (Optional: the classic one plays otherwise.)', 'Choose', 'Skip');
        const ret = wantsReturn === 'Choose' ? await pickAudioFile('Choose the carriage return sound') : undefined;
        await update('customKeystrokeSound', keystroke);
        if (ret) {
            await update('customReturnSound', ret);
        }
        await update('theme', 'custom');
        await update('enabled', true);
        audioPlayer.refresh();
        return true;
    };

    const selectSound = async () => {
        const current = audioPlayer.state;
        const picker = vscode.window.createQuickPick<vscode.QuickPickItem & { id: ThemeId }>();
        picker.title = 'Typewriter Sounds: choose a sound';
        picker.placeholder = 'Move through the list to hear each sound';
        picker.items = THEMES.map(t => ({
            id: t.id,
            label: t.label,
            description: t.id === current.theme && current.enabled ? 'current' : undefined,
            detail: t.description,
        }));
        picker.activeItems = picker.items.filter(i => i.id === current.theme);

        picker.onDidChangeActive(items => items[0] && void audioPlayer.preview(items[0].id));
        picker.onDidAccept(async () => {
            const chosen = picker.selectedItems[0]?.id;
            picker.hide();
            if (!chosen) {
                return;
            }
            if (chosen === 'custom' && !hasCustomSounds()) {
                await chooseCustomSounds();
                return;
            }
            await update('theme', chosen);
            await update('enabled', true);
            audioPlayer.refresh();
        });
        picker.onDidHide(() => {
            audioPlayer.cancelPreview();
            picker.dispose();
            audioPlayer.refresh(true); // drops the players opened for previews
        });
        picker.show();
    };

    context.subscriptions.push(
        controller,
        keyObserver,
        keyMapEditor,
        statusBar,
        vscode.commands.registerCommand('typewriter-sounds.toggleDevMode', async () => {
            await update('devMode', !audioPlayer.state.devMode);
            await update('enabled', true);
            audioPlayer.refresh();
        }),
        vscode.commands.registerCommand('typewriter-sounds.editKeySounds', async () => {
            if (!audioPlayer.state.devMode) {
                await update('devMode', true);
                await update('enabled', true);
                audioPlayer.refresh();
            }
            await keyMapEditor.open();
        }),
        vscode.commands.registerCommand('typewriter-sounds.resetKeySounds', () => keyMapEditor.reset()),
        vscode.commands.registerCommand('typewriter-sounds.selectSound', selectSound),
        vscode.commands.registerCommand('typewriter-sounds.chooseCustomSounds', chooseCustomSounds),
        vscode.commands.registerCommand('typewriter-sounds.toggle', async () => {
            await update('enabled', !audioPlayer.state.enabled);
            audioPlayer.refresh();
        }),
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration(SECTION)) {
                audioPlayer.refresh();
                renderStatusBar(audioPlayer.state);
            }
        }),
        audioPlayer.onDidChangeState(state => {
            renderStatusBar(state);
            warnAboutCustomSounds(state);
        }),
        { dispose: () => ourSound.dispose() },
    );

    renderStatusBar(audioPlayer.state);
    warnAboutCustomSounds(audioPlayer.state);
    void keyMapEditor.load().then(() => audioPlayer.preload());

    const api: TypewriterSoundsApi = { onDidPlay: audioPlayer.onDidPlay, getState: () => audioPlayer.state };
    return api;
}

function hasCustomSounds() {
    return ['customKeystrokeSound', 'customReturnSound'].some(key => settings().get<string>(key, '').trim() !== '');
}

async function pickAudioFile(title: string): Promise<string | undefined> {
    const picked = await vscode.window.showOpenDialog({
        title,
        canSelectMany: false,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        filters: { 'Audio files': AUDIO_EXTENSIONS },
    });
    return picked?.[0]?.fsPath;
}

// This method is called when your extension is deactivated
export function deactivate() { }
