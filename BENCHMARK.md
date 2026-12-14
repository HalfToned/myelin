# Myelin token savings

Measured 2026-12-13 on a real notes folder: 839 notes, about 1,225,606 tokens of text. 300 questions drawn at random (seed 1), half by topic and half asking for a detail inside a note. Myelin budget: 2,000 tokens per call.

| | Questions | Tokens without Myelin | Tokens with Myelin | Fewer tokens (total) | Fewer tokens (median question) | Range | Found the right note without / with Myelin |
|---|---|---|---|---|---|---|---|
| All questions | 300 | 3,844,956 | 571,982 | **85%** | 85% | -4% to 98% | 73% / 74% |
| Topic questions | 150 | 2,032,533 | 329,681 | **84%** | 85% | 7% to 96% | 52% / 55% |
| Detail questions | 150 | 1,812,423 | 242,301 | **87%** | 85% | -4% to 98% | 95% / 93% |

Follow-up section reads were needed for 10 of 300 questions (counted in the Myelin totals).

**Without Myelin** means: search the folder for the words, get the list of matching files, then open the three best files whole (each capped at 25,000 tokens), which is how Claude Code and Codex work through a folder on their own. **With Myelin** means one `find_context` call, plus one section read when the needed note was listed but not sent. Tokens are estimated at four characters each, the same way for both. A question counts as found when the note it was drawn from (for detail questions, the exact paragraph) reached the assistant.

## Other folders

The same test (300 questions, seed 1) on three public note collections:

| Folder | Notes | Fewer tokens (total) | Median question | Found the right note without / with Myelin |
|---|---|---|---|---|
| Your work folder (above) | 839 | **85%** | 85% | 73% / 74% |
| Obsidian's own help vault (English) | 181 | **78%** | 76% | 96% / 98% |
| A developer's "today I learned" notes (jbranchaud/til) | 1,938 | **94%** | 94% | 100% / 93% |
| Steph Ango's starter vault (kepano/kepano-obsidian) | 103 | not measured | | |

- The starter vault's notes are almost all under 150 tokens, too short to test. Myelin sends notes that short whole, so it saves nothing on them and costs nothing extra.
- The more notes a folder has, the more Myelin saves: without it, the assistant's search alone returns a long list of file names.

## What you can say in advertising

Each claim below is backed by the table above. Rerun the test before you publish (see the end of this page).

- **"Cuts the tokens Claude and Codex spend on your notes by 80–94%."** Across three real folders of 181 to 1,938 notes. For a single number, use **"about 85%"**, the result on a typical personal notes folder.
- **"Nearly 7× fewer tokens per question."** 3.84 million tokens without Myelin against 0.57 million with it.
- **"Same answers, a fraction of the tokens."** Myelin reached the note the question was about as often as searching the folder without it (74% against 73%).

Avoid these, because the test doesn't support them:

- "90%" or higher as a general figure without "up to". **"Up to 94% fewer tokens"** is fine: it is the measured result on the 1,938-note folder, and the website names that folder in its fine print.
- "Never costs more." For a few questions on very short notes, Myelin used slightly more tokens (at worst 4% more).
- A fixed dollar amount. Savings depend on the model's price. As an example, at $3 per million input tokens, the average question here cost about $0.038 of context without Myelin and $0.006 with it.

Fine print to keep:

- The test ran on three real folders of Markdown notes (181 to 1,938 notes).
- It simulates how an assistant searches and reads a folder; it isn't a recording of live Claude or Codex sessions.
- Tokens are estimated at four characters each.
- Savings grow with longer notes and shrink with very short ones.

## Running it again

```bash
npm run benchmark -- "/path/to/notes folder" --questions 300 --seed 1 --out BENCHMARK.md
```

It prints only totals, never the notes' contents, so the report is safe to share. Rerun it on your own folders before you publish a number.
