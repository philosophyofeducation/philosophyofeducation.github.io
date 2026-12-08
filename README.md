# philosophyofeducation.github.io

현진's personal site: library, words, habits and study time, goals, bucket list.

## How it works
- `data/study.json` holds study minutes per subject per day, synced from the YPT (열품타) timer.
- `logs/YYYY-MM-DD.md` is one daily log. `posts/*.md` are blog posts.
- A GitHub Action rebuilds `logs/index.json` and `posts/index.json` whenever a log or post changes.

## Writing a daily log
Open the site with `#owner` at the end of the address once, and "Write today's log" buttons appear.

```
---
date: 2026-11-14
---

## Psychoanalysis
- What I covered (one line each)
> My own thought (shows up in mustard and is collected under Subjects)
```

Use the subject names from `data/study.json` as headings so time and notes line up.

## Writing a post
```
---
title: My title
date: 2026-11-14
category: essay        # essay, reading, notes
subjects: [psychoanalysis]
summary: One line shown in the list
---

Write in Markdown here.
```

## Library
The Library page reads `data/zotero.json`, built from the **Library** tab of the "Research Brain – Zotero Highlights" sheet (the Apps Script `syncLibrary` fills it from Zotero every night). Each item has title, authors, year, collections (shown as fields), tags, and the first and last day I highlighted it ("Last read"). Status: Zotero tag `done` or `to-read`; otherwise an item with highlights counts as reading.

`data/library.json` keeps the longer reading notes (reading maps, quotes) for some books and papers; they open from the Library's "Reading notes" tab and from a matching row.

## Syncing study time
`python3 scripts/ypt_to_study.py <timelines.json>` turns a YPT timeline export into `data/study.json`, mapping old YPT subject names onto the current ones.

## Habits

`data/habits.json` holds one entry per day, for example:

```json
"2026-11-15": { "wake": "07:10", "bed": "23:40", "exercise": ["swim"], "processed": false, "fastHours": 13 }
```

`bed` is the time I fell asleep the night before. `exercise` is `[]` on a rest day. Study start time comes from YPT (`starts` in `data/study.json`). Goals live under `goals` at the top of the file.

## Words

The Words page reads `data/words.json`, built from the Vocabulary Bank sheet with `scripts/sheet_to_words.py`. To read the sheet live instead, publish the Words tab to the web as CSV and paste that link into `WORDS_CSV` at the top of the words section in `assets/app.js`. Flashcard and quiz marks ("I knew it", "Not yet", missed words) are kept in the browser, not in the sheet.

The Words page opens on **Word list**: every word grouped by category and subcategory, with toggle buttons (Korean, English, usage, examples, memory tip, roots, where I met it) to choose what shows. Tapping a word shows everything for that word. A word becomes "got it" after 2 quiz answers right in a row (`MASTERY` in `assets/app.js` and in the Apps Script web app).

## Home: goals and bucket list
Clicking 현진 opens the home page, built from `data/goals.json`: a vision line, life areas (the map), goals with steps (grouped into this year and during the PhD), and a bucket list. Items with `ex: true` are examples. Ticks made on the site are kept in the browser (`goalchecks`); to make one permanent, add `done: "YYYY-MM-DD"` to the item here.
