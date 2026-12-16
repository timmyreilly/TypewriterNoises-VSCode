import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { PlayEvent, TypewriterSoundsApi } from '../../extension';
import { buildDocument, DEFAULT_KEYMAP, EDIT_MARKER, headerEnd, parseKeyMap, SoundLibrary } from '../../devmode';
import { ALL_KEYS, classifyChange, keyForChar, keyFromName } from '../../keys';

const EXTENSION_ID = 'timreilly.typewriter-sounds';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate: () => boolean, timeoutMs = 5000, what = 'condition') {
	const start = Date.now();
	while (!predicate()) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(`Timed out waiting for ${what}`);
		}
		await delay(20);
	}
}

const type = async (text: string) => {
	for (const ch of text) {
		await vscode.commands.executeCommand('type', { text: ch });
		await delay(40);
	}
};

suite('Dev mode', function () {
	this.timeout(30000);

	let api: TypewriterSoundsApi;
	let library: SoundLibrary;
	let events: PlayEvent[];
	let previews: PlayEvent[];
	let listener: vscode.Disposable;
	const config = () => vscode.workspace.getConfiguration('typewriterSounds');

	suiteSetup(async () => {
		const extension = vscode.extensions.getExtension(EXTENSION_ID);
		assert.ok(extension);
		api = await extension.activate();
		library = new SoundLibrary(path.join(extension.extensionPath, 'src', 'audio'));
	});

	setup(async () => {
		events = [];
		previews = [];
		listener = api.onDidPlay(e => (e.preview ? previews : events).push(e));
		await config().update('devMode', undefined, vscode.ConfigurationTarget.Global);
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	teardown(async () => {
		await delay(300);
		await Promise.allSettled([...events, ...previews].map(e => e.completed));
		listener.dispose();
		await vscode.commands.executeCommand('typewriter-sounds.resetKeySounds');
		await config().update('devMode', undefined, vscode.ConfigurationTarget.Global);
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	async function turnOn() {
		await config().update('devMode', true, vscode.ConfigurationTarget.Global);
		await waitFor(() => api.getState().devMode, 5000, 'dev mode');
		const doc = await vscode.workspace.openTextDocument({ content: '', language: 'plaintext' });
		await vscode.window.showTextDocument(doc);
		await delay(300);
		events.length = 0;
		return doc;
	}

	suite('keys', () => {
		test('typed text maps to the key that made it, shifted or not', () => {
			assert.strictEqual(keyForChar('a'), 'a');
			assert.strictEqual(keyForChar('A'), 'a');
			assert.strictEqual(keyForChar('!'), '1');
			assert.strictEqual(keyForChar('?'), '/');
			assert.strictEqual(keyForChar('é'), undefined);
			assert.strictEqual(keyFromName('Return'), 'enter');
			assert.strictEqual(keyFromName('bksp'), 'backspace');
		});

		test('edits are classified as the key that probably caused them', () => {
			const at = (text: string, rangeOffset = 0, rangeLength = 0) => ({ text, rangeOffset, rangeLength });
			assert.strictEqual(classifyChange([at('q')]), 'q');
			assert.strictEqual(classifyChange([at(' ')]), 'space');
			assert.strictEqual(classifyChange([at('\n    ')]), 'enter');
			assert.strictEqual(classifyChange([at('\r\n')]), 'enter');
			assert.strictEqual(classifyChange([at('\t')]), 'tab');
			assert.strictEqual(classifyChange([at('()')]), '9'); // an auto-closed pair is one key press
			assert.strictEqual(classifyChange([at('', 4, 1)], { start: 5, end: 5 }), 'backspace');
			assert.strictEqual(classifyChange([at('', 4, 1)], { start: 4, end: 4 }), 'delete');
			assert.strictEqual(classifyChange([at('', 0, 10)], { start: 0, end: 10 }), 'backspace');
			assert.strictEqual(classifyChange([at('pasted text from the clipboard')]), undefined);
			assert.strictEqual(classifyChange([]), undefined);
		});
	});

	suite('the preset keyboard', () => {
		test('gives every key its own working sound file, and plays every sound on only a few keys', () => {
			for (const key of ALL_KEYS) {
				const resolved = library.resolve(DEFAULT_KEYMAP[key]);
				assert.ok('file' in resolved && resolved.file, `${key}: ${JSON.stringify(resolved)}`);
				assert.ok(fs.existsSync(resolved.file as string), `${key}: missing ${resolved.file}`);
			}
			const letters = 'abcdefghijklmnopqrstuvwxyz'.split('').map(k => DEFAULT_KEYMAP[k]);
			assert.strictEqual(new Set(letters).size, 26, 'every letter has a different sound');
			const counts = new Map<string, number>();
			Object.values(DEFAULT_KEYMAP).forEach(s => counts.set(s, (counts.get(s) ?? 0) + 1));
			assert.ok([...counts.values()].every(n => n <= 2), 'no sound is shared by more than two keys');
		});

		test('every kit sound in the manifest ships as a wav file', () => {
			assert.ok(library.sounds.filter(s => s.group === 'kit').length >= 60);
			for (const sound of library.sounds) {
				assert.ok(fs.existsSync(sound.file), `${sound.id}: ${sound.file}`);
			}
		});
	});

	suite('the key sounds document', () => {
		test('round-trips, reports bad lines, and falls back to the preset for them', () => {
			const text = buildDocument(DEFAULT_KEYMAP, library);
			const parsed = parseKeyMap(text, library);
			assert.deepStrictEqual(parsed.problems, []);
			assert.deepStrictEqual(parsed.keyMap, DEFAULT_KEYMAP);

			const edited = text.replace(/^a\s+\S+$/m, 'a         nonsense').replace(/^b\s+\S+$/m, 'b         silent');
			const result = parseKeyMap(edited, library);
			assert.strictEqual(result.problems.length, 1);
			assert.ok(result.problems[0].message.includes('nonsense'));
			assert.strictEqual(result.keyMap.a, DEFAULT_KEYMAP.a);
			assert.strictEqual(result.keyMap.b, 'silent');
		});
	});

	suite('playing', () => {
		test('normal mode is unchanged: no key is reported', async () => {
			const doc = await vscode.workspace.openTextDocument({ content: '', language: 'plaintext' });
			await vscode.window.showTextDocument(doc);
			await delay(300);
			events.length = 0;
			await type('ab');
			await waitFor(() => events.length >= 2, 5000, 'keystrokes');
			assert.ok(events.every(e => e.key === undefined));
		});

		test('each key plays its own sound', async () => {
			await turnOn();
			await type('hey, you');
			await waitFor(() => events.length >= 8, 5000, 'eight sounds');
			assert.deepStrictEqual(events.map(e => e.key), ['h', 'e', 'y', ',', 'space', 'y', 'o', 'u']);
			assert.strictEqual(path.basename(events[0].file), path.basename((library.resolve(DEFAULT_KEYMAP.h) as { file: string }).file));
			assert.strictEqual(events[2].file, events[5].file, 'the same key plays the same sound');
			assert.notStrictEqual(events[0].file, events[1].file);
			await Promise.all(events.map(e => e.completed.catch(() => undefined)));
		});

		test('enter, backspace, delete, tab and the arrow keys are keys too', async () => {
			await turnOn();
			await type('ab');
			await vscode.commands.executeCommand('type', { text: '\n' });
			await delay(100);
			for (const command of ['cursorUp', 'cursorDown', 'deleteLeft', 'cursorLeft', 'deleteRight', 'cursorLeft', 'cursorRight', 'tab']) {
				await vscode.commands.executeCommand(command);
				await delay(100);
			}
			await delay(300);
			assert.deepStrictEqual(events.map(e => e.key),
				['a', 'b', 'enter', 'up', 'down', 'backspace', 'left', 'delete', 'left', 'right', 'tab']);
			assert.strictEqual(events[2].kind, 'return');
			await Promise.all(events.map(e => e.completed.catch(() => undefined)));
		});

		test('the key sounds document lists the sounds on request and plays a line when the cursor lands on it', async () => {
			await turnOn();
			await vscode.commands.executeCommand('typewriter-sounds.editKeySounds');
			const editor = vscode.window.activeTextEditor!;
			const doc = editor.document;
			const marker = headerEnd(doc.getText());
			const lines = doc.getText().split('\n');
			const line = lines.findIndex((l, i) => i > marker && /^w\s/.test(l));

			for (const character of [lines[line].length, lines[line].indexOf('glass'), 10]) {
				const list = await vscode.commands.executeCommand<vscode.CompletionList>(
					'vscode.executeCompletionItemProvider', doc.uri, new vscode.Position(line, character));
				const labels = list.items.map(i => typeof i.label === 'string' ? i.label : i.label.label);
				const ours = list.items.filter(i => (i.detail ?? '').includes('·') || i.detail === 'no sound for this key').map(i => typeof i.label === 'string' ? i.label : i.label.label);
				assert.ok(labels.includes('bell') && labels.includes('silent'), `completions at column ${character} (${doc.uri.scheme}, ${doc.languageId}, line ${line}, marker ${marker}): ${labels.length}, ours ${ours.length}: ${ours.slice(-6)} bell=${labels.includes('bell')} silent=${labels.includes('silent')}`);
			}

			previews.length = 0;
			editor.selection = new vscode.Selection(line - 1, 0, line - 1, 0);
			await delay(200);
			previews.length = 0;
			await vscode.commands.executeCommand('cursorDown');
			await waitFor(() => previews.length > 0, 3000, 'the line to play');
			assert.strictEqual(previews[0].key, 'w');
		});

		test('editing the key sounds document changes the sound, redraws the map, and stays quiet itself', async () => {
			await turnOn();
			await vscode.commands.executeCommand('typewriter-sounds.editKeySounds');
			const editor = vscode.window.activeTextEditor!;
			const doc = editor.document;
			assert.ok(doc.uri.path.endsWith('key-sounds.txt'));
			assert.ok(doc.getText().split('\n')[0].startsWith('#'));
			const marker = headerEnd(doc.getText());
			assert.ok(marker > 8, 'the keyboard map is at the top');
			assert.strictEqual(doc.lineAt(marker).text, EDIT_MARKER);

			const line = doc.getText().split('\n').findIndex((l, i) => i > marker && /^q\s/.test(l));
			assert.ok(line > marker);
			previews.length = 0;
			events.length = 0;
			const range = new vscode.Range(line, 10, line, doc.lineAt(line).text.length);
			editor.selection = new vscode.Selection(line, 10, line, 10);
			await editor.edit(b => b.replace(range, 'bell'));
			await waitFor(() => previews.some(p => p.file.endsWith('bell.wav')), 5000, 'the new sound to preview');
			assert.strictEqual(events.length, 0, 'typing in this document is silent');
			await waitFor(() => /\bq:bel\b/.test(doc.getText()), 5000, 'the map to redraw');

			// the new sound is what the Q key plays from now on
			const other = await vscode.workspace.openTextDocument({ content: '', language: 'plaintext' });
			await vscode.window.showTextDocument(other);
			await delay(300);
			events.length = 0;
			await type('q');
			await waitFor(() => events.length >= 1, 5000, 'q');
			assert.ok(events[0].file.endsWith('bell.wav'));
			await Promise.all([...events, ...previews].map(e => e.completed.catch(() => undefined)));
		});
	});
});
