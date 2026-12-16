import * as assert from 'assert';
import { spawn } from 'child_process';
import * as path from 'path';
import * as vscode from 'vscode';
import { PlayEvent, TypewriterSoundsApi } from '../../extension';

// Playtest: run with PLAYTEST=1 (npm run playtest). Plays through the speakers and prints what it measured.
const EXTENSION_ID = 'timreilly.typewriter-sounds';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const enabled = process.env.PLAYTEST === '1' && process.platform === 'win32';

const type = async (text: string, gap: number) => {
	for (const ch of text) {
		await vscode.commands.executeCommand('type', { text: ch });
		await delay(gap);
	}
};

const stats = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
	return `n=${values.length} median=${at(0.5)}ms p90=${at(0.9)}ms max=${sorted[sorted.length - 1]}ms`;
};

(enabled ? suite : suite.skip)('Dev mode playtest', function () {
	this.timeout(120000);
	let api: TypewriterSoundsApi;

	suiteSetup(async () => {
		api = await vscode.extensions.getExtension(EXTENSION_ID)!.activate();
		await vscode.workspace.getConfiguration('typewriterSounds').update('devMode', true, vscode.ConfigurationTarget.Global);
		await vscode.workspace.getConfiguration('typewriterSounds').update('volume', 0.6, vscode.ConfigurationTarget.Global);
	});

	suiteTeardown(async () => {
		const config = vscode.workspace.getConfiguration('typewriterSounds');
		await config.update('devMode', undefined, vscode.ConfigurationTarget.Global);
		await config.update('volume', undefined, vscode.ConfigurationTarget.Global);
	});

	async function run(text: string, gap: number) {
		const doc = await vscode.workspace.openTextDocument({ content: '', language: 'plaintext' });
		await vscode.window.showTextDocument(doc);
		await delay(500);
		const starts: { key?: string; created: number; started: Promise<number> }[] = [];
		const listener = api.onDidPlay(e => {
			const created = Date.now();
			starts.push({ key: e.key, created, started: e.completed.then(() => Date.now() - created, () => -1) });
		});
		const began = Date.now();
		await type(text, gap);
		const latencies = await Promise.all(starts.map(s => s.started));
		listener.dispose();
		return { latencies, keys: starts.map(s => s.key), seconds: (Date.now() - began) / 1000 };
	}

	test('first press of every key (cold) versus the second press (warm)', async () => {
		await delay(3000); // let the preload settle
		const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789,.;/[]\'-=\\`';
		const cold = await run(alphabet, 220);
		const warm = await run(alphabet, 220);
		console.log(`\n  PLAYTEST cold:  ${stats(cold.latencies)}`);
		console.log(`  PLAYTEST warm:  ${stats(warm.latencies)}`);
		const worst = cold.latencies.map((ms, i) => ({ ms, key: cold.keys[i] })).sort((a, b) => b.ms - a.ms).slice(0, 5);
		console.log(`  PLAYTEST slowest cold keys: ${worst.map(w => `${w.key}=${w.ms}ms`).join(' ')}`);
		assert.ok(cold.latencies.every(ms => ms >= 0), 'every key played');
	});

	test('fast typing: 12 keys per second for a sentence', async () => {
		const fast = await run('the quick brown fox jumps over the lazy dog 1234567890', 80);
		console.log(`\n  PLAYTEST fast typing: ${stats(fast.latencies)} over ${fast.seconds.toFixed(1)}s`);
		assert.ok(fast.latencies.every(ms => ms >= 0), 'every key played');
	});

	test('memory held by the audio host after preloading the kit', async () => {
		await delay(3000);
		const { execSync } = await import('child_process');
		const out = execSync('powershell -NoProfile -Command "Get-Process powershell | Sort-Object WS -Descending | Select-Object -First 3 | ForEach-Object { [math]::Round($_.WS/1MB) }"').toString().trim().split(/\s+/);
		console.log(`\n  PLAYTEST powershell working sets (MB), largest first: ${out.join(', ')}`);
	});

	test('a melody across the keyboard (listen)', async () => {
		const meter = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
			path.resolve(__dirname, '../../../src/test/helpers/peak-meter.ps1'), '-Seconds', '20', '-StopAt', '0.05'], { windowsHide: true });
		let output = '';
		meter.stdout.on('data', d => output += d);
		const exited = new Promise<void>(resolve => meter.on('exit', () => resolve()));
		for (let i = 0; i < 100 && !output.includes('READY'); i++) { await delay(50); }
		const melody = 'asdfghjkl;  asdfghjkl;  qwertyuiop  zxcvbnm,./  1234567890 ';
		const result = await run(melody, 140);
		console.log(`\n  PLAYTEST melody: ${stats(result.latencies)}`);
		await exited;
		console.log(`  PLAYTEST ${/PEAK [0-9.]+/.exec(output)?.[0] ?? 'no peak reported'} (speaker output peak, 0 to 1)`);
		await delay(500);
	});
});
