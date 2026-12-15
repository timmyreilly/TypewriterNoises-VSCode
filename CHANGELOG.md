# Change Log

All notable changes to the "typewriter-sounds" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.2.0]

- Windows: keystroke sounds now start in under 100 ms (previously about 1 second) by keeping a preloaded audio player running.
- Fixed the sound files being left out of the packaged extension.
- Fixed an error and stray sound when switching between editors.
- Removed unused dependencies and added an automated test suite and CI for Windows, macOS and Linux.

## [0.1.0]

- Initial release