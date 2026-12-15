# Typewriter Noises for Visual Studio Code 

Start typing your readme for awesome typewriter sounds. 

Support for Windows and Mac. 

### here's the repo: https://github.com/timmyreilly/TypewriterNoises-VSCode


To install and use...

* ctrl+shift+p in Visual Studio Code
* 'Extensions: Install Extension'
* 'Typewriter Sounds'
* Restart VS Code
* Begin Editing a markdown file!
* Bask 

Before I integrate a toggle command the best way to make it stop is...

* ctrl+shift+p
* 'Extensions: Show Installed Extensions'
* Select the remove box 

[Link to Marketplace](https://marketplace.visualstudio.com/items/timreilly.typewriter-sounds)

### Testing

* `npm test` launches VS Code, loads the extension from source, types into an editor and asserts the keystroke / carriage-return sounds fire and play. On Windows it also listens to the default playback device's peak meter to confirm sound is actually audible (skipped if something else is already playing).
* `npm run test:installed` packages a VSIX (`npx @vscode/vsce`), installs it into a clean VS Code and runs the same suite against the installed copy. Set `VSIX_PATH` to use a prebuilt VSIX.
* Set `VSCODE_EXECUTABLE_PATH` to use an existing VS Code instead of downloading one.

### Wooo!
[Icon Credit](http://www.fancyicons.com/free-icon/101/cms-mini-icon-set/free-publish-icon-png/)

Thanks for all the help [Felix Rieseberg](https://github.com/felixrieseberg) & [Jason Poon](https://github.com/jpoon).

Thank you [Skwire](http://skwire.dcmembers.com/wb/pages/software/swavplayer.php) for the no GUI wav player.  

[@timmyreilly](http://twitter.com/timmyreilly)