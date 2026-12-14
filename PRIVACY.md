# Myelin Privacy Policy

Myelin is made by Halftone ("we", "us").

Last updated: 14 December 2026

**Short version:** Myelin runs on your computer. It has no account, no analytics and no tracking, and it
never uploads your notes to be stored anywhere. Unless you turn on Claude in the cloud, the only thing it
sends over the internet is a daily check for a new version.

## What stays on your computer

Myelin keeps everything in its own folder on your computer:

| What | Why |
| --- | --- |
| Which notes folder you chose, and your Customize settings | So the app opens the way you left it |
| A log of what Claude and Codex asked for (time, which tool, how much text was sent) | For the recap and the token figures in the Your AI panel |
| Your licence key and the date your trial started | To check the licence, with no server |

None of it is sent to us or anyone else. Deleting the app's folder removes it:

- Mac: `~/Library/Application Support/Myelin`
- Windows: `%APPDATA%\Myelin`
- Linux: `~/.config/Myelin`

Myelin reads your notes. It never deletes or rewrites them. The one change it can make is adding: when
Claude or Codex saves something for you, it goes into a new note or onto the end of an existing one.

## Claude and Codex

If you connect Claude or Codex, Myelin adds itself to their settings so they can ask it for notes. When
they do, Myelin hands them the relevant parts of your notes, on your computer. Claude and Codex then send
what they received to Anthropic or OpenAI as part of your conversation, under those companies' own
privacy policies. Myelin sends them less of your notes than they would read without it, but it can't
control what they do with it.

You can disconnect either one at any time in the Your AI panel, which removes Myelin from their settings.

**Claude in the cloud** (claude.ai, the Claude phone app, and Claude chats that run in the cloud) is off
unless you turn it on in the Your AI panel. Cloud chats can't reach your computer directly, so while it's on,
Myelin keeps a connection open to our relay at mcp.myelincontext.com, which runs on Cloudflare. When Claude
asks for something, the request and the parts of your notes Myelin answers with pass through the relay on
their way to Claude. The relay doesn't store or log them. It keeps only what it needs to work: a random id
for your computer, a scrambled copy (a hash) of your connector key, when you first turned it on, and whether
your licence key is valid. Turning it off in the Your AI panel deletes all of that from the relay.

## What goes over the internet

**Update check.** Once a day, and when you choose Check for Updates, Myelin downloads a small file from
myelincontext.com saying what the latest version is. Like any web request, this shows our server your IP
address and the app's version. We use server logs only to keep the site running and delete them within
30 days. The request contains nothing about you or your notes. If you choose to install an update, Myelin
downloads it from downloads.myelincontext.com in the same way.

**Claude in the cloud**, if you turn it on: the connection to our relay described above.

**Licence keys** are checked on your computer. If you turn on Claude in the cloud, the relay checks your
key's signature too and keeps only whether it's valid.

**Links** you click (Buy, Help, this policy) open in your browser.

## Buying Myelin

Payment is handled by Stripe, through Finched, the business that takes payments for Myelin. Stripe
receives your name, email, billing address and payment details under
[its own privacy policy](https://stripe.com/privacy). We see your name, email and billing address in
Stripe so we can make your licence key, work out sales tax and answer support questions, and we use
them only for that. We never see your card details.

## Children

Myelin is not directed at children under 13, and we don't knowingly collect anything from them.

## Changes

If this policy changes, we'll update the date above and say so in the release notes.

## Contact

Questions or requests about your data: ask on our Discord, https://discord.gg/P98KwKESqU, and we'll take it to a private message.
