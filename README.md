# Folio: a book of ideas

A minimalist, installable journal for brainstorming and daily notes, built for one person on one Android phone.

Open it, tap the mic, think out loud. Folio tidies what you said, titles it, suggests tags, spots plans ("call Sam on Friday at 3"), offers a hand-drawn sketch of the idea, and binds it into a book you page through with real page turns.

## Features
- **The book**: every entry is a dated page. Drag a page edge to turn it (3D flip with cast shadows and haptics), or tap the page edges. Opens with the cover lifting off onto your latest page.
- **Capture**: a one-tap voice recorder (live transcript, restarts through pauses) or a writing sheet with inline dictation. Spoken commands: "new paragraph", "full stop", "comma", "question mark".
- **Finishing touches**: an editable title and body, tag chips (with your past tags), detected plans with due dates, and sketch choices.
- **Sketches** (rough.js, hand-drawn): idea map, steps/flow, timeline of plans, weighting of the numbers you mention, mood arc, keywords.
- **Ledger**: full-text and #tag search, a month calendar with entry density, word and streak stats, and Tasks grouped by Overdue, Today, This week and Later.
- **Reminders**: notifications for due plans (while open or on resume), plus a one-tap "Add to Google Calendar" for alarm-grade reminders.
- **Settings**: 7 typefaces (Caveat, Kalam, EB Garamond, Cormorant, Inter, Special Elite, Fira Code), 3 rooms (Old Library, Reading Room, Daylight), dotted, lined or plain paper, cover name and volume, export and import.
- **Optional Claude polish**: paste an Anthropic API key in Settings and Claude rewrites rambles into clean prose, titles them, tags them, extracts plans and designs the page sketch. Everything works offline without it.
- **PWA**: installs to the home screen, works offline, has long-press shortcuts (Speak, Write, Tasks), and asks for persistent storage so Android keeps your pages.

All data lives on the device in IndexedDB.

## Run locally
```bash
python3 -m http.server 8765
```
Then open http://localhost:8765.

## Structure
- `index.html`, `css/app.css`: the shell and design system
- `js/book.js`: page rendering and the flip engine
- `js/voice.js`: Web Speech dictation tuned for Android Chrome
- `js/nlp.js`: offline cleanup, titles, tags, plans and date parsing
- `js/visuals.js`: rough.js sketches
- `js/ai.js`: optional Claude polish (Anthropic SDK, structured JSON output)
- `js/tasks.js`: reminders and the calendar hand-off
- `sw.js`, `manifest.webmanifest`: offline support and install
