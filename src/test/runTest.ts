import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { execFileSync } from 'child_process';

import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests } from '@vscode/test-electron';

// `npm test`                -> load the extension from source into the Extension Development Host
// `npm run test:installed`  -> package a VSIX, install it into a clean VS Code, test the installed copy
// VSCODE_EXECUTABLE_PATH    -> use an existing VS Code instead of downloading one
// VSIX_PATH                 -> (installed mode) use a prebuilt VSIX instead of running vsce
// MARKETPLACE_ID            -> (installed mode) install this extension id from the Marketplace instead, e.g. timreilly.typewriter-sounds
const installed = process.argv.includes('--installed');
const repoRoot = path.resolve(__dirname, '../../');
const extensionTestsPath = path.resolve(__dirname, './suite/index');

function run(command: string, args: string[]) {
	execFileSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
}

// Only Windows runs through a shell (for .cmd shims), so only there do arguments need quoting.
const quote = (s: string) => process.platform === 'win32' ? `"${s}"` : s;

async function main() {
	try {
		const vscodeExecutablePath = process.env.VSCODE_EXECUTABLE_PATH || await downloadAndUnzipVSCode();
		const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'typewriter-test-'));
		const isolation = [
			'--user-data-dir', path.join(sandbox, 'user-data'),
			'--extensions-dir', path.join(sandbox, 'extensions'),
		];
		const launchArgs = [...isolation, '--disable-workspace-trust'];

		let extensionDevelopmentPath = repoRoot;
		if (installed) {
			let toInstall = process.env.MARKETPLACE_ID;
			if (!toInstall) {
				toInstall = process.env.VSIX_PATH;
			}
			if (!toInstall) {
				toInstall = path.join(sandbox, 'typewriter-sounds.vsix');
				run('npx', ['--yes', '@vscode/vsce', 'package', '--no-dependencies', '--out', quote(toInstall)]);
			}

			const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutablePath);
			run(quote(cli), [...cliArgs.map(quote), ...isolation.map(quote), '--install-extension', quote(toInstall)]);

			// Host-only stub: the real extension comes from the installed VSIX, not from source.
			extensionDevelopmentPath = path.join(sandbox, 'harness');
			fs.mkdirSync(extensionDevelopmentPath);
			fs.writeFileSync(path.join(extensionDevelopmentPath, 'package.json'),
				JSON.stringify({ name: 'harness', publisher: 'test', version: '0.0.0', engines: { vscode: '*' } }));
		} else {
			launchArgs.push('--disable-extensions');
		}

		await runTests({ vscodeExecutablePath, extensionDevelopmentPath, extensionTestsPath, launchArgs });
	} catch (err) {
		console.error('Failed to run tests', err);
		process.exit(1);
	}
}

main();
