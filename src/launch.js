'use strict';
// The program that Claude and Codex start to reach the notes.
// Usually the app's own binary, run as Node. A Linux AppImage is mounted at a new
// temporary path on every run, so there we point at the AppImage file itself.
module.exports = { exe: () => process.env.APPIMAGE || process.execPath };
