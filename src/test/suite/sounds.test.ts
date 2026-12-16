import * as assert from 'assert';
import * as vscode from 'vscode';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PlayEvent, SoundState, TypewriterSoundsApi } from '../../extension';

const EXTENSION_ID = 'timreilly.typewriter-sounds';
const PEAK_THRESHOLD = 0.005;
const SETTING_KEYS = ['enabled', 'theme', 'volume', 'customKeystrokeSound', 'customReturnSound'];
const BUNDLED_THEMES = ['classic', 'portable', 'future'] as const;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// VS Code can report a Windows drive letter in either case, so compare paths the way the file system does.
const samePath = (a: string, b: string) =>
	process.platform === 'win32' ? path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase() : path.normalize(a) === path.normalize(b);

// Settings are changed globally (the extension ignores workspace settings), so every test starts from and returns to defaults.
async function configure(api: TypewriterSoundsApi, values: Record<string, unknown>, until: (state: SoundState) => boolean = () => true) {
	const config = vscode.workspace.getConfiguration('typewriterSounds');
	for (const [key, value] of Object.entries(values)) {
		await config.update(key, value, vscode.ConfigurationTarget.Global);
	}
	const expected = values as Partial<SoundState>;
	await waitFor(() => {
		const state = api.getState();
		return (['theme', 'enabled'] as const).every(k => expected[k] === undefined || state[k] === expected[k])
			&& (expected.volume === undefined || state.volume === Math.min(1, Math.max(0, expected.volume)))
			&& until(state);
	}, 5000, 'settings to take effect');
}

async function resetSettings(api: TypewriterSoundsApi) {
	const config = vscode.workspace.getConfiguration('typewriterSounds');
	for (const key of SETTING_KEYS) {
		await config.update(key, undefined, vscode.ConfigurationTarget.Global);
	}
	await waitFor(() => {
		const state = api.getState();
		return state.theme === 'classic' && state.enabled && state.volume === 0.5 && state.problems.length === 0;
	}, 5000, 'default settings');
}

// CI runners (notably Linux and macOS) have no audio device, so a failed player process isn't a test failure there.
async function played(events: PlayEvent[]) {
	const results = await Promise.allSettled(events.map(e => e.completed));
	if (process.platform !== 'win32' && process.env.CI) { return; }
	for (const r of results) {
		if (r.status === 'rejected') { throw r.reason; }
	}
}

async function waitFor(predicate: () => boolean, timeoutMs = 5000, what = 'condition') {
	const start = Date.now();
	while (!predicate()) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(`Timed out waiting for ${what}`);
		}
		await delay(20);
	}
}

async function typeText(text: string) {
	for (const ch of text) {
		await vscode.commands.executeCommand('type', { text: ch });
		await delay(30);
	}
}

// Measures the default playback device's peak level, so sound from any process counts.
function startPeakMeter(seconds: number, stopAt = 2) {
	const script = path.resolve(__dirname, '../../../src/test/helpers/peak-meter.ps1');
	const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Seconds', String(seconds), '-StopAt', String(stopAt)], { windowsHide: true });
	let stdout = '';
	let stderr = '';
	child.stdout.on('data', d => stdout += d);
	child.stderr.on('data', d => stderr += d);
	const ready = new Promise<void>((resolve, reject) => {
		const timer = setInterval(() => {
			if (stdout.includes('READY')) { clearInterval(timer); resolve(); }
		}, 20);
		child.on('exit', () => { clearInterval(timer); reject(new Error(`peak meter exited early: ${stderr || stdout}`)); });
	});
	const peak = new Promise<number>((resolve, reject) => {
		child.on('exit', () => {
			const m = /PEAK ([0-9.]+)/.exec(stdout);
			m ? resolve(parseFloat(m[1])) : reject(new Error(`no peak reported: ${stderr || stdout}`));
		});
	});
	peak.catch(() => undefined);
	return { ready, peak };
}

suite('Typewriter sounds', function () {
	this.timeout(30000);

	let api: TypewriterSoundsApi;
	let extensionPath: string;
	let events: PlayEvent[];
	let previews: PlayEvent[];
	let listener: vscode.Disposable;

	suiteSetup(async () => {
		const extension = vscode.extensions.getExtension(EXTENSION_ID);
		assert.ok(extension, `${EXTENSION_ID} is not installed`);
		api = await extension.activate();
		extensionPath = extension.extensionPath;
		assert.ok(api && api.onDidPlay, 'extension did not return its API from activate()');
	});

	setup(async () => {
		events = [];
		previews = [];
		listener = api.onDidPlay(e => (e.preview ? previews : events).push(e));
		await resetSettings(api);
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		const doc = await vscode.workspace.openTextDocument({ content: '', language: 'plaintext' });
		await vscode.window.showTextDocument(doc);
		// Opening an editor can itself trigger sounds; let them finish so tests start from silence.
		await delay(300);
		await Promise.allSettled(events.map(e => e.completed));
		events.length = 0;
	});

	teardown(async () => {
		await delay(300); // late selection events can still queue sounds
		await Promise.allSettled([...events, ...previews].map(e => e.completed));
		listener.dispose();
		await resetSettings(api);
	});

	test('activates', () => {
		assert.strictEqual(vscode.extensions.getExtension(EXTENSION_ID)?.isActive, true);
	});

	test('typing plays a keystroke sound per key that really plays', async () => {
		await typeText('abc');
		await waitFor(() => events.length >= 3, 5000, '3 keystroke sounds');

		assert.deepStrictEqual(events.map(e => e.kind), ['keystroke', 'keystroke', 'keystroke']);
		await played(events);
	});

	test('pressing enter plays the carriage return sound', async () => {
		await typeText('a');
		await waitFor(() => events.length >= 1, 5000, 'keystroke sound');
		events.length = 0;

		await vscode.commands.executeCommand('type', { text: '\n' });
		await waitFor(() => events.length >= 1, 5000, 'carriage return sound');

		assert.strictEqual(events[0].kind, 'return');
		await played([events[0]]);
	});

	test('sound files shipped with the extension exist', async () => {
		const fs = await import('fs');
		await typeText('a');
		await waitFor(() => events.length >= 1, 5000, 'a sound');
		await played([events[0]]);
		assert.ok(fs.existsSync(events[0].file), `missing audio file: ${events[0].file}`);
	});

	test('switching editors and moving the cursor are silent', async () => {
		await typeText('abc');
		await waitFor(() => events.length >= 3, 5000, 'keystroke sounds');
		await Promise.allSettled(events.map(e => e.completed));
		events.length = 0;

		const other = await vscode.workspace.openTextDocument({ content: 'other file\nwith lines', language: 'plaintext' });
		await vscode.window.showTextDocument(other);
		await vscode.commands.executeCommand('cursorDown');
		await vscode.commands.executeCommand('cursorEnd');
		await delay(500);
		assert.strictEqual(events.length, 0, `expected silence but got ${events.map(e => e.kind)}`);

		await typeText('x');
		await waitFor(() => events.length >= 1, 5000, 'keystroke sound after switching');
		assert.strictEqual(events[0].kind, 'keystroke');
	});

	test('sounds start promptly while typing quickly (Windows)', async function () {
		if (process.platform !== 'win32') {
			return this.skip();
		}
		// Spawning a player per key took over a second to start; a warm player takes milliseconds.
		for (let i = 0; i < 10; i++) {
			const before = events.length;
			const started = Date.now();
			await vscode.commands.executeCommand('type', { text: 'k' });
			await waitFor(() => events.length > before, 2000, 'keystroke sound');
			await events[before].completed;
			assert.ok(Date.now() - started < 500, `key ${i} took ${Date.now() - started}ms to start its sound`);
			await delay(30);
		}
	});

	test('typing is audible on the default playback device (Windows)', async function () {
		await assertAudible.call(this, 'classic');
	});

	for (const theme of ['portable', 'future']) {
		test(`the ${theme} theme is audible on the default playback device (Windows)`, async function () {
			await assertAudible.call(this, theme);
		});
	}

	async function assertAudible(this: Mocha.Context, theme: string) {
		if (process.platform !== 'win32') {
			return this.skip();
		}
		await configure(api, { theme });
		await delay(2000); // let the previous test's sound tail (up to ~1.6s) die out before measuring silence

		const baseline = startPeakMeter(1);
		let quiet: number;
		try {
			await baseline.ready;
			quiet = await baseline.peak;
		} catch (err) {
			console.log(`Skipping audible check: no usable playback device (${err})`);
			return this.skip();
		}
		if (quiet > PEAK_THRESHOLD) {
			console.log(`Skipping audible check: output device was not quiet (peak ${quiet})`);
			return this.skip();
		}

		const meter = startPeakMeter(15, PEAK_THRESHOLD);
		await meter.ready;
		await typeText('hello world\nsecond line');
		await waitFor(() => events.length >= 20, 5000, 'sounds');
		await Promise.all(events.map(e => e.completed));

		const peak = await meter.peak;
		assert.ok(peak > PEAK_THRESHOLD, `expected audio on the output device but peak was ${peak}`);
	}

	suite('themes and settings', () => {
		const soundDir = (theme: string) => path.join(extensionPath, 'src', 'audio', theme);

		for (const theme of BUNDLED_THEMES) {
			test(`the ${theme} theme plays its own files`, async () => {
				await configure(api, { theme });
				await typeText('ab\n');
				await waitFor(() => events.length >= 3, 5000, 'sounds');
				await played(events);

				assert.deepStrictEqual(events.map(e => e.kind), ['keystroke', 'keystroke', 'return']);
				for (const e of events) {
					assert.strictEqual(e.theme, theme);
					assert.ok(samePath(path.dirname(e.file), soundDir(theme)), `${e.file} is not in the ${theme} folder`);
					assert.ok(fs.existsSync(e.file), `missing audio file: ${e.file}`);
				}
			});
		}

		test('themes with several key sounds vary them and never repeat one twice in a row', async () => {
			await configure(api, { theme: 'future' });
			await typeText('abcdefghijklmnopqrst');
			await waitFor(() => events.length >= 20, 5000, 'sounds');

			const files = events.map(e => e.file);
			assert.ok(new Set(files).size > 1, 'expected more than one key sound');
			files.slice(1).forEach((file, i) => assert.notStrictEqual(file, files[i], `key ${i + 1} repeated the previous sound`));
		});

		test('every bundled sound file ships with the extension', () => {
			for (const theme of BUNDLED_THEMES) {
				const wavs = fs.readdirSync(soundDir(theme)).filter(f => f.endsWith('.wav'));
				assert.ok(wavs.some(f => f.startsWith('key-')), `${theme} has no key sound`);
				assert.ok(wavs.some(f => f.startsWith('return-')), `${theme} has no return sound`);
			}
		});

		test('disabling the extension silences it, and the toggle command turns it back on', async () => {
			await configure(api, { enabled: false });
			await typeText('abc');
			await delay(300);
			assert.strictEqual(events.length, 0, 'expected silence while disabled');

			await vscode.commands.executeCommand('typewriter-sounds.toggle');
			await waitFor(() => api.getState().enabled, 5000, 'sounds to be enabled');
			await typeText('d');
			await waitFor(() => events.length >= 1, 5000, 'a sound after enabling');
		});

		test('the volume setting is applied and kept within 0 to 1', async () => {
			await configure(api, { volume: 0.2 });
			assert.strictEqual(api.getState().volume, 0.2);
			await configure(api, { volume: 7 });
			assert.strictEqual(api.getState().volume, 1);
			await configure(api, { volume: -1 });
			assert.strictEqual(api.getState().volume, 0);
		});

		test('a custom sound file plays, and the classic return covers for a missing one', async () => {
			const custom = path.join(os.tmpdir(), `typewriter-custom-${process.pid}.wav`);
			fs.copyFileSync(path.join(soundDir('future'), 'key-3.wav'), custom);
			try {
				await configure(api, { customKeystrokeSound: custom, theme: 'custom' }, s => s.keys[0] === custom);
				assert.deepStrictEqual(api.getState().problems, []);

				await typeText('a\n');
				await waitFor(() => events.length >= 2, 5000, 'sounds');
				await played(events);
				assert.deepStrictEqual(events.map(e => [e.kind, e.theme]), [['keystroke', 'custom'], ['return', 'custom']]);
				assert.strictEqual(events[0].file, custom);
				assert.ok(samePath(events[1].file, path.join(soundDir('classic'), 'return-1.wav')), events[1].file);
			} finally {
				fs.rmSync(custom, { force: true });
			}
		});

		test('an unusable custom file falls back to the classic sound and reports why', async () => {
			const missing = path.join(os.tmpdir(), 'typewriter-does-not-exist.wav');
			await configure(api, { customKeystrokeSound: missing, theme: 'custom' }, s => s.problems.length > 0);
			assert.ok(api.getState().problems[0].includes('not found'), api.getState().problems.join());

			await typeText('a');
			await waitFor(() => events.length >= 1, 5000, 'a sound');
			assert.ok(samePath(events[0].file, path.join(soundDir('classic'), 'key-1.wav')), events[0].file);

			await configure(api, { customKeystrokeSound: 'relative/sound.wav' }, s => s.problems.some(p => p.includes('absolute')));
		});

		test('choosing a sound previews it without counting as typing', async () => {
			await configure(api, { theme: 'portable' });
			vscode.commands.executeCommand('typewriter-sounds.selectSound');
			try {
				await waitFor(() => previews.length >= 4, 5000, 'the preview');
				assert.deepStrictEqual(previews.map(e => e.kind), ['keystroke', 'keystroke', 'keystroke', 'return']);
				assert.ok(previews.every(e => e.theme === 'portable' && samePath(path.dirname(e.file), soundDir('portable'))));
				assert.strictEqual(events.length, 0, 'a preview must not be reported as typing');
			} finally {
				await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
			}
		});
	});
});
