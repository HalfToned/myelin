# Getting started with Myelin

## 1. Install it

**Mac (recommended).** Open the downloaded `.dmg` and drag Myelin into Applications. Open it from
Applications, not from the disk image: Claude and Codex connect to Myelin where it is installed.

The first time you open it, macOS says it can't check Myelin, because Myelin isn't signed by Apple
yet. Click *Done*, then open *System Settings* → *Privacy & Security*, scroll down and click
*Open Anyway* next to Myelin, then *Open*. You only need to do this once; updates open normally.

Myelin needs macOS 12 or later and runs natively on Apple silicon and Intel Macs.

**Windows.** Run `Myelin-Setup.exe`. It installs for you alone and needs no administrator password.
If Windows says it protected your PC, choose *More info* → *Run anyway*.

**Linux.** Make the AppImage executable and run it:

```
chmod +x Myelin-*.AppImage
./Myelin-*.AppImage
```

## 2. Choose your notes folder

The first time Myelin opens, it asks for a notes folder. Any folder of Markdown files works, including
an Obsidian vault. Myelin reads your notes and draws them as a brain; it never deletes or rewrites them.

A folder with only a few notes shows a faint brain that fills out as you add more.

## 3. Connect Claude and Codex

Open **Your AI** (the plug icon at the top right) and choose **Connect** next to Claude, Codex or both.
Then restart Claude or Codex once. From then on, when they need something from your notes, they ask
Myelin and get only the sections that matter, and you see the request light up in the brain.

To check it works, ask Claude something your notes answer, for example *"What did I decide about the
launch? Check my notes."*

**Claude on the web and phone.** Chats on claude.ai, in the Claude phone app, and Claude chats that run
in the cloud can't reach your computer by themselves. To let them use your notes, open **Your AI**, find
**Claude on the web and phone** and choose **Turn on**. Then add it to Claude once: in Claude, open
**Customize → Connectors → Add custom connector**, name it Myelin, paste the address from **Copy address**,
choose **API key**, send it as **Authorization: Bearer**, and paste the key from **Copy key**. Myelin has
to be open, and your computer awake, for Claude in the cloud to reach your notes. **New key** stops the old
key at once; **Turn off** removes the connector's address entirely.

**Notes as memory.** Once Claude or Codex is connected, **Your AI** shows a short prompt with a **Copy
prompt** button. Give it to Claude once: paste it into Claude Desktop's personal preferences in
Settings (or a project's instructions), into `CLAUDE.md` for Claude Code, or `AGENTS.md` for Codex. From
then on it checks your notes before it answers and saves what you tell it, so you never explain the
same thing twice. Saving only ever adds: a new note, or more text at the end of one. Nothing is deleted or
rewritten.

## 4. Make it yours

Open **Customize** (⌘, on Mac, Ctrl+, on Windows and Linux) to change the greeting and your name,
colours (including Silver & gold and Black & white, or your own colour for any folder), brightness,
the brain's shape and motion. Every section has its own Reset, and double-clicking a slider puts it back.

Press **1**, **2** and **3** to switch between the brain, the spinal cord and clusters. Press **4**, **5** and **6** to turn the same points into charts: a **timeline** (one lane per folder, each note on the day it was written), **bars** (one bar per folder, as tall as the folder is big) and a **wheel** (one arc per folder, with the links drawn across it).

## 5. Your licence

Myelin is free for 7 days. After that the brain keeps working, but Claude and Codex can't read notes
through it until you enter a licence key. Buy one for $29.99. Your key appears on the page right after you pay: paste it into
**Your AI** → **Licence**. Checkout and your bank statement show **Finched**, the business that takes
payments for Myelin.

## Removing Myelin

First open **Your AI** and choose **Disconnect** for Claude and Codex, so they stop looking for it.
Then delete the app. Your notes are untouched. To remove Myelin's settings too, delete its folder:
`~/Library/Application Support/Myelin` on Mac, `%APPDATA%\Myelin` on Windows, `~/.config/Myelin` on Linux.

## Help

Ask on our Discord, https://discord.gg/P98KwKESqU, and say which version you have (Myelin → About Myelin).
