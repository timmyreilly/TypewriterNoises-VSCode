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

## Settings

| Setting | Default | |
| --- | --- | --- |
| `typewriterSounds.enabled` | `true` | Turn all sounds on or off. |
| `typewriterSounds.theme` | `classic` | `classic`, `portable`, `future` or `custom`. |
| `typewriterSounds.volume` | `0.5` | 0 (silent) to 1 (full). |
| `typewriterSounds.customKeystrokeSound` | | Path to your keystroke sound. |
| `typewriterSounds.customReturnSound` | | Path to your carriage return sound. |
| `typewriterSounds.showStatusBarItem` | `true` | Show the current sound in the status bar. |

Commands: **Choose Sound**, **Use My Own Sound Files** and **Turn Sounds On or Off**, all under *Typewriter Sounds* in the Command Palette.

To silence the sound quickly, run **Typewriter Sounds: Turn Sounds On or Off** from the Command Palette (the status bar shows "Typewriter off" while muted), or set `typewriterSounds.enabled` to `false`. The status bar item opens the sound chooser; it doesn't turn sounds off.

[Link to Marketplace](https://marketplace.visualstudio.com/items/timreilly.typewriter-sounds)

### Development

* The bundled sounds are in `src/audio/<theme>/` (`key-N.wav`, `return-N.wav`). `classic` is a recording; `portable` and `future` are synthesized by `python tools/generate_sounds.py` (needs `numpy`), so you can tweak and regenerate them. Register new variants in `src/themes.ts`.

### Testing

* `npm test` launches VS Code, loads the extension from source, types into an editor and asserts the keystroke / carriage-return sounds fire and play, for every theme and setting. On Windows it also listens to the default playback device's peak meter to confirm sound is actually audible (skipped if something else is already playing).
* `npm run test:installed` packages a VSIX (`npx @vscode/vsce`), installs it into a clean VS Code and runs the same suite against the installed copy. Set `VSIX_PATH` to use a prebuilt VSIX.
* Set `VSCODE_EXECUTABLE_PATH` to use an existing VS Code instead of downloading one, and `TEST_GREP` to run only matching tests.

### Wooo!
[Icon Credit](http://www.fancyicons.com/free-icon/101/cms-mini-icon-set/free-publish-icon-png/)

Thanks for all the help [Felix Rieseberg](https://github.com/felixrieseberg) & [Jason Poon](https://github.com/jpoon).

Thank you [Skwire](http://skwire.dcmembers.com/wb/pages/software/swavplayer.php) for the no GUI wav player.  

[@timmyreilly](http://twitter.com/timmyreilly)