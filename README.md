# Typewriter Noises for Visual Studio Code 

Start typing for awesome typewriter sounds: a keystroke clack for every key and a bell-and-slide carriage return for every new line.

Works on Windows, macOS and Linux.

### here's the repo: https://github.com/timmyreilly/TypewriterNoises-VSCode

## Sounds

Pick a sound from the **Typewriter Sounds** item in the status bar (bottom right), or run **Typewriter Sounds: Choose Sound** from the Command Palette. The list plays each sound as you move through it.

| Sound | What it is |
| --- | --- |
| Classic | A recorded vintage typewriter. |
| Portable | A lighter, snappier portable, with three key sounds that alternate. |
| Typewriter from the Future | Glassy, musical keys (five notes of a pentatonic scale, so fast typing sounds like a tune) and a chiming carriage return. |
| Custom | Your own sound files. |

### Use your own sound

Run **Typewriter Sounds: Use My Own Sound Files** and pick a keystroke sound and, optionally, a carriage return sound. Or set them yourself:

```json
"typewriterSounds.theme": "custom",
"typewriterSounds.customKeystrokeSound": "~/sounds/clack.wav",
"typewriterSounds.customReturnSound": "~/sounds/ding.wav"
```

* Use absolute paths; a leading `~` means your home folder.
* **WAV works everywhere.** MP3 works on Windows and macOS but not on Linux (which plays WAV, OGG and FLAC).
* Keep sounds short: a keystroke starts on every key press.
* If a file is missing, or only one of the two is set, the classic sound plays in its place.

## Dev mode: a sound for every key

Run **Typewriter Sounds: Turn Dev Mode (a Sound for Every Key) On or Off**, or set `typewriterSounds.devMode` to `true`. Instead of the theme's keystroke, every key plays its own sound from a bundled kit of 76 sounds, so you can play the keyboard like an instrument. The preset covers the whole keyboard:

* Letters are notes: the home row is the middle octave, the top row is higher and glassy, the bottom row is low. Numbers are a marimba.
* Punctuation is drum-like sounds.
* Space, Enter, Tab, Backspace, Delete and the arrow keys each have a sound of their own.

Run **Typewriter Sounds: Edit Key Sounds** to open the key sounds document. A small map of the keyboard sits at the top and redraws as you change values. Below it, each line is `key  sound`:

```
a         keys-c4
space     bell
backspace silent
```

* Put the cursor on a line to hear that sound.
* Press `Ctrl+Space` on the sound to see the list of sounds.
* A sound can be a kit name, one of the theme recordings (`classic-key-1`, `future-key-3` ...), `silent`, or the full path of your own file.
* Lines that can't be understood are underlined; the preset sound plays for those keys until you fix them.
* Changes apply a moment after you stop typing. **Typewriter Sounds: Reset Key Sounds to the Preset** puts everything back.

The document is stored with the extension, so your key sounds are the same in every window. Turning dev mode off returns to the selected theme.

### What dev mode can hear

VS Code doesn't tell extensions which key was pressed, so dev mode works out the key from what happens in the editor: the character typed, a deletion, or the cursor moving.

* Modifier keys (Shift, Ctrl, Alt), Esc, and characters outside a US keyboard are silent.
* Pasting more than a couple of characters is silent, and so are undo and redo.
* Only the active editor is heard; typing in the key sounds document itself is silent.
* On Windows, dev mode preloads the kit, which uses about 200 MB of memory while it's on.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `typewriterSounds.enabled` | `true` | Turn all sounds on or off. |
| `typewriterSounds.devMode` | `false` | Play a different sound for every key. |
| `typewriterSounds.theme` | `classic` | `classic`, `portable`, `future` or `custom`. |
| `typewriterSounds.volume` | `0.5` | 0 (silent) to 1 (full). |
| `typewriterSounds.customKeystrokeSound` | | Path to your keystroke sound. |
| `typewriterSounds.customReturnSound` | | Path to your carriage return sound. |
| `typewriterSounds.showStatusBarItem` | `true` | Show the current sound in the status bar. |

Commands: **Choose Sound**, **Use My Own Sound Files**, **Turn Sounds On or Off**, **Turn Dev Mode On or Off**, **Edit Key Sounds** and **Reset Key Sounds to the Preset**, all under *Typewriter Sounds* in the Command Palette.

To silence the sound quickly, run **Typewriter Sounds: Turn Sounds On or Off** from the Command Palette (the status bar shows "Typewriter off" while muted), or set `typewriterSounds.enabled` to `false`. The status bar item opens the sound chooser; it doesn't turn sounds off.

[Link to Marketplace](https://marketplace.visualstudio.com/items/timreilly.typewriter-sounds)

### Development

* The bundled sounds are in `src/audio/<theme>/` (`key-N.wav`, `return-N.wav`). `classic` is a recording; `portable` and `future` are synthesized by `python tools/generate_sounds.py` (needs `numpy`), so you can tweak and regenerate them. Register new variants in `src/themes.ts`.
* The dev mode kit (`src/audio/kit/`) is synthesized by `node scripts/make-kit.js`; the preset key assignments are in `src/devmode.ts`.
* `.\scripts\playtest.ps1` (Windows) opens a separate VS Code window with the extension and dev mode on, plus a few files in `playtest/` to try it with.

### Testing

* `npm test` launches VS Code, loads the extension from source, types into an editor and asserts the keystroke / carriage-return sounds fire and play, for every theme and setting. On Windows it also listens to the default playback device's peak meter to confirm sound is actually audible (skipped if something else is already playing).
* `npm run test:installed` packages a VSIX (`npx @vscode/vsce`), installs it into a clean VS Code and runs the same suite against the installed copy. Set `VSIX_PATH` to use a prebuilt VSIX.
* Set `VSCODE_EXECUTABLE_PATH` to use an existing VS Code instead of downloading one, and `TEST_GREP` to run only matching tests.

### Wooo!
[Icon Credit](http://www.fancyicons.com/free-icon/101/cms-mini-icon-set/free-publish-icon-png/)

Thanks for all the help [Felix Rieseberg](https://github.com/felixrieseberg) & [Jason Poon](https://github.com/jpoon).

Thank you [Skwire](http://skwire.dcmembers.com/wb/pages/software/swavplayer.php) for the no GUI wav player.  

[@timmyreilly](http://twitter.com/timmyreilly)