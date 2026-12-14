# Developing Myelin

How the app is built, run and released. For what Myelin is, see the [README](README.md).

Myelin cuts the tokens Claude and Codex spend on your notes. Connect it to Claude (Desktop or Code) and to Codex (the app or the `codex` command), and when they need something from your notes they get only the sections that matter, not whole files. On 300 random questions over a real 839-note folder, it used 85% fewer tokens than searching the folder and opening the files, and found the right note as often (see [BENCHMARK.md](BENCHMARK.md); rerun it with `npm run benchmark`). The main view stays minimal; what it has saved, for Claude and Codex separately, is in the **Your AI** panel.

You also see it happen. Every note is a point of light in a brain, a brain on its spinal cord (the cord's natural curve, nerve roots at every vertebra, no limbs or bones) or clusters by folder. Links curve toward the body, and impulses run along them like signals in a nerve; what Claude reads lights up orange and what Codex reads lights up blue. The brain also fills out as the folder grows: a folder with only a few notes is a faint outline of the brain, and as you add notes, each one grows in where it lands and the rest of the brain fills in, until about 1,200 notes' worth (long notes count for more) shows it whole. (Customize → Brain → Fill out as notes are added turns this off.)

**Customize** (the sliders icon, or ⌘,) has a greeting on the left with your name and a short recap (new and changed notes, what Claude and Codex did, the busiest folder, a note to revisit), colour themes including Silver & gold and Black & white, your own colour for any folder or assistant (with a colour wheel), the background, brightness sliders that stop every 5, and the brain's shape and motion. Every section has its own Reset, each reset can be undone for a few seconds, and double-clicking a slider puts it back.

The name comes from myelin, the sheath around nerve fibres that lets signals travel fast.

Before a folder is chosen, the mind is blank and white. When you open one, the app shows its progress as it reads the notes and connects the links. Then colour comes in and the first impulses fire.

Connect it to Claude, and Claude can search and read your notes while you watch what it reads light up.

## Run it

```bash
npm install
npm start
```

## Using it

| | |
|---|---|
| Drag | Turn the view |
| Scroll | Zoom toward the cursor |
| Click a note | Open it in the reader |
| Double-click a note | Fly to it |
| 1 · 2 · 3 | Brain · Spinal cord · Clusters |
| ⌘K or / | Search notes |
| ⌘, | View settings |
| \\ | Show or hide the full interface |
| T | Open or close the table |
| Space | Turn on or off |
| R | Reset the view |
| Esc | Close whatever is open |

- **Colour:** by folder (the default) or by date, in View settings (⌘,). By folder, each top-level folder inside the one you opened gets its own colour and its own part of the brain (an Obsidian vault's Graph colour groups win if it has any; at most 24 groups, the smallest merged into a grey Other); the Spectrum palette is vivid, the others quieter. By date, notes are split oldest to newest into slices of about the same size, coloured red (newest) through to violet (oldest), and the legend shows each slice's dates.
- **Spread and Scaffold:** in View settings. Spread is a haze round the spinal cord, widening as it goes down. Scaffold is how bright the points that fill out the shape are; your notes are always the brighter, bigger points.
- **Legend:** hover over a period or folder to highlight it; click to keep it isolated.
- **Full interface:** off by default, so the mind stands alone. Press \\ or click the panel icon (top right) to bring in a sidebar (Shape, Today, Timeline, Files, Numbers, Review, Your AI, Walkthrough), a search bar, a timeline, a chart of notes over time, a minimap and progress rings (Linked, Reviewed). Each can be switched off on its own in View settings → Interface.
- **Timeline:** group dates evenly, by month (years open to months) or by year, newest or oldest first. Order also sets which notes sit where in the form.
- **Review:** opens the note you have gone longest without touching and have not yet read here. The Reviewed ring counts notes you have opened in Myelin.
- **Table (T):** your notes as rows. Pick the columns (folder, period, created, modified, links, size, reviewed), filter by name or folder, sort by any column, and copy the lot as CSV. Hovering over a row lights its note in the cloud; clicking opens it. If a period or folder is lit in the legend, the table shows only that one.
- **Split:** in View settings → Form, slides the two halves of the brain apart.
- **Demo brain:** on the welcome screen and in View settings, 1,200 made-up notes to try it with.
- **Live updates:** when you open a note in Obsidian, impulses fire out to its neighbours. When you save a note, it pulses.

## Connecting Claude and Codex

Open the plug icon in the app (the **Your AI** panel).

- **Claude Desktop:** click **Connect to Claude Desktop**, then restart Claude Desktop. The app asks before it changes Claude's config and keeps a backup next to it (`claude_desktop_config.json.myelin-backup`).
- **Claude Code:** connecting Claude Desktop adds Myelin to Claude Code too (the Code tab and the `claude`
  command), if Claude Code is installed. Otherwise, copy the command under it and run it once.
- **Codex:** click **Connect to Codex**. It adds a `[mcp_servers.myelin]` entry to `~/.codex/config.toml`, which the Codex app and the `codex` command share, after asking and backing the file up (`config.toml.myelin-backup`). Start a new Codex session afterwards. There is a `codex mcp add` command too, behind the terminal link.

If the app is moved after connecting, it updates both entries on its next launch.

## How it saves tokens

Seven tools. Six only read; `save_note` only adds (a new note, or text on the end of one) and can never delete or rewrite:

| Tool | What it does |
|---|---|
| `find_context` | The main one. Takes a question and returns only the best-matching sections from across the notes, within a token budget (2,000 by default), plus a list of other matching sections it can fetch. One call usually replaces a search and several whole-note reads. |
| `read_note` | Short notes come back whole. Long ones come back as an outline of numbered sections with their sizes; the assistant then asks for just the sections it needs (`section: "3-5"`), or `full: true`. |
| `search_notes` | Notes that mention some words, with a snippet and each note's size in tokens |
| `note_links` | A note's links and backlinks |
| `recent_notes` | Recently changed notes |
| `notes_overview` | Folders, counts and the most-linked notes |
| `save_note` | Adds to the notes: a new note (opened with the `wx` flag, so it can't overwrite), or text appended to an existing one. Paths stay inside the folder and out of excluded folders |

- **Sections:** notes are split at their headings; long stretches with no headings are cut into parts of about 1,500 tokens.
- **Nothing sent twice:** every piece of text carries a version tag (`v:3f2a9c1`). When the assistant passes the tags it already has in `have`, unchanged text is not sent again; only a one-line note says so. Changed text gets a new tag, so it is always sent.
- **Steering:** the server tells the assistant, when it connects, to start with `find_context` and to read outlines before whole notes.
- **The meter:** each call is logged to `usage.jsonl` in the app's data folder with the tokens sent and what reading the same notes whole would have cost. Calls that don't send note text (search, links, recent, overview) count as no saving. Tokens are estimated at four characters each, which is close for both Claude's and Codex's tokenizers on English text. The dollar figure uses the price per million input tokens set in the panel ($3 by default).

**How the connection works:**

- The connector is `mcp/server.js`, with the token logic in `src/context.js`.
- It runs on the app's own Electron binary (`ELECTRON_RUN_AS_NODE=1`), so users don't need Node.
- It reads whichever folder is chosen in the app, and tells it which assistant connected (from the MCP handshake).
- It tells the open app what was read, over a local socket on 127.0.0.1 protected by a token.

Nothing leaves the computer except what Claude or Codex reads when you ask.

## Files

| Path | What it is |
|---|---|
| `main.js` | Window, folder watching, settings, Claude setup |
| `preload.js` | The small API the page can use |
| `src/vault.js` | Reads notes, resolves `[[links]]` like Obsidian, search |
| `src/claude.js` | Claude Desktop config, Claude Code command, activity bridge |
| `src/codex.js` | Codex config (`~/.codex/config.toml`) and the `codex mcp add` command |
| `src/license.js` | Licence keys and the free trial, checked offline |
| `src/launch.js` | Which program Claude and Codex start (the app itself, or the AppImage on Linux) |
| `src/context.js` | Sections, outlines, version tags and the token-budgeted `find_context` |
| `mcp/server.js` | The MCP server Claude runs (stdio) |
| `mcp/core.js` | The tools and JSON-RPC handler, shared by `server.js` and `src/relay.js` |
| `src/relay.js` | Claude in the cloud: keeps the link to the relay open and answers through `mcp/core.js` |
| `relay/` | The Cloudflare Worker relay at `mcp.myelincontext.com` (`npx wrangler dev` / `deploy` from that folder) |
| `renderer/shapes.js` | Brain, spinal cord and cluster point layouts |
| `renderer/anatomy.js` | Points sampled from a real anatomical model (CC BY-SA 4.0, see `renderer/anatomy-LICENSE.txt`) |
| `tools/benchmark.js` | Measures the token savings on any notes folder (`npm run benchmark -- <folder>`); writes BENCHMARK.md |
| `tools/license.js` | Makes the signing key pair and issues licence keys (`npm run license`) |
| `tools/rename.js` | Renames the app everywhere (`npm run rename -- "New Name"`) |
| `tools/anatomy/` | Scripts that rebuild `anatomy.js` from the Z-Anatomy Blender file |
| `renderer/gl.js` | WebGL 2 renderer (points morph on the GPU; links are curves drawn on the GPU) |
| `renderer/controls.js` | The settings controls: notched sliders, switches, segmented choices, colour wheel |
| `renderer/app.js` | Camera, build-up sequence, signals, labels, drawers, reader, search |
| `renderer/demo.js` | The demo brain, and sample data when the page is opened in a browser |
| `brand.json`, `src/brand.js` | The app's name and id, in one place (`npm run rename -- "New Name"`) |
| `build/` | App icons (Mac `.icns`, Windows `.ico`, Linux `.png`) and the Mac signing entitlements |
| `brand/` | The Myelin logo (white and black, transparent), the 1024 px app icon and the Stripe product image. All made by `npm run icons` from the anatomy brain |

**Test hooks** (environment variables; the prefix follows the app's id in `brand.json`):

- `MYELIN_DATA`: use a different settings folder.
- `MYELIN_ROOT`: open this notes folder.
- `MYELIN_CLAUDE_CONFIG` and `MYELIN_CODEX_CONFIG`: use different Claude and Codex config files, so testing never touches the real ones.
- `MYELIN_UPDATE_URL`: check this address for updates right away, even in development.
- `MYELIN_RELAY_URL`: use this relay for Claude in the cloud, e.g. a local `wrangler dev` at `http://127.0.0.1:8799`.
- `MYELIN_SNAPSHOT=out.png`: save a screenshot and quit. Combine with `MYELIN_WAIT` and `MYELIN_EVAL`.

## Anatomy data

The brain and spinal cord are points sampled from [Z-Anatomy](https://github.com/Z-Anatomy/The-blend), a free 3D atlas derived from BodyParts3D. To rebuild them:

1. Download `Z-Anatomy.zip` from that repository and unzip `Startup.blend` from it.
2. `blender -b --factory-startup --disable-autoexec Startup.blend --python tools/anatomy/export_blend.py -- anat.json`
3. `python3 tools/anatomy/pack.py anat.json renderer/anatomy.js`

The data is CC BY-SA 4.0: keep the credit in the View panel and ship `renderer/anatomy-LICENSE.txt` with the app. It covers the anatomy data only, not the app's code.

## Building and selling it

Builds for Mac (`npm run dist`), Windows (`npm run dist:win`) and Linux (`npm run dist:linux`), all made
on a Mac, for direct download (no app stores). Licence keys with a free trial (`npm run license`) and
one-click updates are built in and switched off until you set them up in `brand.json`. Everything you
need to do once, and for each release, is in [RELEASING.md](RELEASING.md).

## Documents

| File | What it is |
| --- | --- |
| `RELEASING.md` | How to build, sign and publish, with the launch checklist |
| `RELEASE_NOTES.md` | What's in this version |
| `GUIDE.md`, `PRIVACY.md`, `EULA.md`, `THIRD_PARTY_NOTICES.md` | The guide, privacy policy, licence agreement and credits. The website is built from them |
| `BENCHMARK.md` | How the token savings were measured |
| `website/` | The website, built by `npm run site` from `tools/site.js` and `site-src/` |

## Licence

The code is here so you can read it and check what Myelin does with your notes. It is not open
source: see [LICENSE](LICENSE). Using the app is covered by [EULA.md](EULA.md). Download it from
[myelincontext.com](https://myelincontext.com); it's free for 7 days, then $29.99 once.

Myelin is made by Halftone.
