import * as assert from 'assert';
import * as vscode from 'vscode';
import { spawn } from 'child_process';
import * as path from 'path';
import { PlayEvent, TypewriterSoundsApi } from '../../extension';

const EXTENSION_ID = 'timreilly.typewriter-sounds';
const PEAK_THRESHOLD = 0.005;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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
	let events: PlayEvent[];
	let listener: vscode.Disposable;

	suiteSetup(async () => {
		const extension = vscode.extensions.getExtension(EXTENSION_ID);
		assert.ok(extension, `${EXTENSION_ID} is not installed`);
		api = await extension.activate();
		assert.ok(api && api.onDidPlay, 'extension did not return its API from activate()');
	});

	setup(async () => {
		events = [];
		listener = api.onDidPlay(e => events.push(e));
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
		await Promise.allSettled(events.map(e => e.completed));
		listener.dispose();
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
		if (process.platform !== 'win32') {
			return this.skip();
		}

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
	});
});
