# Change Log

All notable changes to the "typewriter-sounds" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.4.0]

- New **dev mode**: every key plays its own sound from a bundled kit of 76 sounds, preconfigured for the whole keyboard (letters are notes, numbers are a marimba, punctuation is drum-like, and space, Enter, Tab, Backspace, Delete and the arrow keys have their own sounds). Turn it on with **Typewriter Sounds: Turn Dev Mode (a Sound for Every Key) On or Off** or the `typewriterSounds.devMode` setting.
- New **Edit Key Sounds** document: a keyboard map at the top redraws as you change the `key  sound` lines below it. Put the cursor on a line to hear it, press Ctrl+Space for the list of sounds, or use `silent` or your own file. **Reset Key Sounds to the Preset** restores the defaults.
- Dev mode infers keys from editor activity, so modifier keys, Esc, non-US characters, pastes, and undo/redo are silent.
- Dev mode shows in the status bar while it's on.

## [0.3.1]

- Documentation: corrected how to turn sounds off quickly. Run **Typewriter Sounds: Turn Sounds On or Off** or set `typewriterSounds.enabled` to `false`; the status bar item opens the sound chooser.
- No code changes.

## [0.3.0]

- Choose your sound: Classic, the new lighter Portable typewriter, or the new Typewriter from the Future. Pick from the status bar or **Typewriter Sounds: Choose Sound**; each sound plays as you browse the list.
- Use your own sound files for keystrokes and the carriage return.
- New settings for turning sounds on or off, volume, and the status bar item, plus a toggle command.
- Themes with several key sounds alternate between them, never repeating the same one twice in a row.
- macOS and Linux: sound files are passed to the player without a shell, so unusual file names are safe.
- Removed the leftover "Hello World" command.

## [0.2.0]

- Windows: keystroke sounds now start in under 100 ms (previously about 1 second) by keeping a preloaded audio player running.
- Fixed the sound files being left out of the packaged extension.
- Fixed an error and stray sound when switching between editors.
- Removed unused dependencies and added an automated test suite and CI for Windows, macOS and Linux.

## [0.1.0]

- Initial release