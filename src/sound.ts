import { ChildProcessWithoutNullStreams, execFile, spawn } from 'child_process';
import { promisify } from 'util';

// execFile (no shell) so a custom sound path can never be interpreted as a command.
const execFilePromise = promisify(execFile);

/*
 * Windows: starting a PowerShell and loading WPF per keystroke costs ~1s before any sound,
 * so one long-lived PowerShell keeps pre-opened MediaPlayers and plays on request.
 * Protocol (tab separated lines): "play|load|reset <id> <volume> <path>" in, "ok <id>" / "err <id> <message>" out.
 * "reset" closes every pooled player (used when the theme or volume changes).
 */
const POOL_SIZE = 4; // lets fast typing overlap sounds instead of cutting each other off

const windowsHostScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName presentationCore
$tab = [char]9
$pools = @{}
$cursor = @{}
function Get-Player($path, $volume) {
  $key = "$path|$volume"
  if (-not $pools.ContainsKey($key)) {
    if (-not (Test-Path -LiteralPath $path)) { throw "file not found: $path" }
    $list = @()
    for ($i = 0; $i -lt ${POOL_SIZE}; $i++) {
      $p = New-Object System.Windows.Media.MediaPlayer
      $p.Open([Uri]$path)
      $p.Volume = $volume
      $list += $p
    }
    $pools[$key] = $list
    $cursor[$key] = 0
  }
  $i = $cursor[$key]
  $cursor[$key] = ($i + 1) % ${POOL_SIZE}
  return $pools[$key][$i]
}
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $f = $line.Split($tab)
  try {
    if ($f[0] -eq 'reset') {
      foreach ($list in $pools.Values) { foreach ($p in $list) { $p.Close() } }
      $pools = @{}
      $cursor = @{}
    } else {
      $player = Get-Player $f[3] ([double]$f[2])
      if ($f[0] -eq 'play') {
        $player.Position = [TimeSpan]::Zero
        $player.Play()
      }
    }
    [Console]::Out.WriteLine('ok' + $tab + $f[1])
  } catch {
    $msg = ($_.Exception.Message -replace '[\\r\\n]+', ' ')
    [Console]::Out.WriteLine('err' + $tab + $f[1] + $tab + $msg)
  }
}
`;

interface Pending {
    resolve: () => void;
    reject: (err: Error) => void;
}

class WindowsPlayer {
    private _child: ChildProcessWithoutNullStreams | undefined;
    private _pending = new Map<number, Pending>();
    private _nextId = 1;
    private _buffer = '';
    private _stderr = '';

    public send(command: 'play' | 'load' | 'reset', path: string, volume: number): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const id = this._nextId++;
            this._pending.set(id, { resolve, reject });
            this._ensureHost().stdin.write([command, id, volume, path].join('\t') + '\n');
        });
    }

    public dispose() {
        const child = this._child;
        this._child = undefined;
        this._failAll(new Error('typewriter-sounds: player disposed'));
        child?.kill();
    }

    private _ensureHost(): ChildProcessWithoutNullStreams {
        if (this._child) {
            return this._child;
        }
        const encoded = Buffer.from(windowsHostScript, 'utf16le').toString('base64');
        const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true });
        this._child = child;
        this._buffer = '';
        this._stderr = '';

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', chunk => this._onData(chunk));
        child.stderr.on('data', chunk => this._stderr += chunk);
        child.stdin.on('error', () => undefined); // surfaced through exit handling below
        child.on('error', err => this._onGone(child, err));
        child.on('exit', code => this._onGone(child, new Error(`audio host exited (${code}): ${this._stderr.trim()}`)));
        return child;
    }

    private _onData(chunk: string) {
        this._buffer += chunk;
        let newline: number;
        while ((newline = this._buffer.indexOf('\n')) >= 0) {
            const line = this._buffer.slice(0, newline).trim();
            this._buffer = this._buffer.slice(newline + 1);
            const [status, idText, message] = line.split('\t');
            const pending = this._pending.get(Number(idText));
            if (!pending) {
                continue; // the 'ready' line
            }
            this._pending.delete(Number(idText));
            status === 'ok' ? pending.resolve() : pending.reject(new Error(message));
        }
    }

    private _onGone(child: ChildProcessWithoutNullStreams, err: Error) {
        if (this._child !== child) {
            return;
        }
        this._child = undefined; // the next play starts a fresh host
        this._failAll(err);
    }

    private _failAll(err: Error) {
        const pending = [...this._pending.values()];
        this._pending.clear();
        pending.forEach(p => p.reject(err));
    }
}

let windowsPlayer: WindowsPlayer | undefined;

function windows(): WindowsPlayer {
    return windowsPlayer = windowsPlayer || new WindowsPlayer();
}

/**
 * Plays a sound file. On Windows the promise settles once playback has started;
 * elsewhere it settles when the player process exits.
 * Volume is 0 to 1 (afplay uses 0 to 2, paplay 0 to 65536, so it is scaled below).
 */
export async function play(path: string, volume = 0.5): Promise<void> {
    switch (process.platform) {
        case 'win32':
            return windows().send('play', path, volume);
        case 'darwin':
            await execFilePromise('afplay', [path, '-v', String(Math.min(2, volume * 2))], { windowsHide: true });
            return;
        case 'linux':
            await execFilePromise('paplay', ['--volume', String(Math.round(volume * 65536)), path], { windowsHide: true });
            return;
        default:
            throw new Error('Unsupported OS found: ' + process.platform);
    }
}

/** Starts the Windows audio host and decodes the sounds ahead of the first keystroke. */
export async function preload(paths: string[], volume = 0.5): Promise<void> {
    if (process.platform !== 'win32') {
        return;
    }
    await Promise.all(paths.map(p => windows().send('load', p, volume)));
}

/** Releases every pre-opened player, so switching themes doesn't keep the old sounds in memory. */
export async function reset(): Promise<void> {
    if (process.platform === 'win32' && windowsPlayer) {
        await windowsPlayer.send('reset', '', 0);
    }
}

export function dispose() {
    windowsPlayer?.dispose();
    windowsPlayer = undefined;
}
