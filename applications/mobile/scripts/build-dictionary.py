#!/usr/bin/env python3
"""
Builds assets/dictionary/dictionary.db, the offline dictionary for the reader.

Usage: build-dictionary.py <directory with the extracted WordNet JSON files>

The source is the "english-wordnet-<year>-json.zip" release asset from
https://github.com/globalwordnet/english-wordnet/releases. See
assets/dictionary/LICENSE.txt for the attribution this data requires.
"""

import json
import re
import sqlite3
import sys
from pathlib import Path

source = Path(sys.argv[1])
target = Path(__file__).parent.parent / "assets" / "dictionary" / "dictionary.db"
target.parent.mkdir(parents=True, exist_ok=True)
target.unlink(missing_ok=True)


def load(pattern):
    merged = {}
    for path in sorted(source.rglob(pattern)):
        for key, value in json.loads(path.read_text(encoding="utf-8")).items():
            merged.setdefault(key, {}).update(value)
    return merged


entries = load("entries-*.json")
synsets = {}
for part in ("noun", "verb", "adj", "adv"):
    synsets.update(load(f"{part}.*.json"))

db = sqlite3.connect(target)
db.executescript(
    """
    PRAGMA page_size = 4096;
    PRAGMA journal_mode = DELETE;
    CREATE TABLE sense (
      id INTEGER PRIMARY KEY,
      definition TEXT NOT NULL,
      example TEXT
    ) STRICT;
    -- "word" is lowercase for lookups, "lemma" is how the word is written.
    -- "senses" holds comma-separated sense ids, most common meaning first.
    CREATE TABLE entry (
      word TEXT NOT NULL,
      lemma TEXT NOT NULL,
      pos TEXT NOT NULL,
      position INTEGER NOT NULL,
      pronunciation TEXT,
      senses TEXT NOT NULL,
      PRIMARY KEY (word, position)
    ) STRICT, WITHOUT ROWID;
    -- Irregular forms, such as "ran" for "run"
    CREATE TABLE form (
      form TEXT NOT NULL,
      word TEXT NOT NULL,
      pos TEXT NOT NULL,
      PRIMARY KEY (form, word, pos)
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE license (notice TEXT NOT NULL) STRICT;
    """
)
# The notice has to accompany every copy of the data
db.execute(
    "INSERT INTO license VALUES (?)",
    ((target.parent / "LICENSE.txt").read_text(encoding="utf-8"),),
)


def example_text(synset):
    for example in synset.get("example", []):
        text = example.get("text") if isinstance(example, dict) else example
        if text:
            return text
    return None


sense_ids = {}
for number, (key, synset) in enumerate(sorted(synsets.items()), start=1):
    sense_ids[key] = number
    db.execute(
        "INSERT INTO sense VALUES (?, ?, ?)",
        (number, "; ".join(synset["definition"]), example_text(synset)),
    )

positions = {}
for lemma, by_pos in sorted(entries.items()):
    word = lemma.lower()
    for pos_key, entry in by_pos.items():
        # Homographs are keyed "n-1", "n-2"; satellite adjectives are adjectives
        pos = re.sub(r"-\d+$", "", pos_key).replace("s", "a")
        senses = [str(sense_ids[s["synset"]]) for s in entry.get("sense", [])]
        for form in entry.get("form", []):
            db.execute(
                "INSERT OR IGNORE INTO form VALUES (?, ?, ?)",
                (form.lower(), word, pos),
            )
        if not senses:
            continue
        positions[word] = positions.get(word, 0) + 1
        pronunciations = entry.get("pronunciation", [])
        db.execute(
            "INSERT INTO entry VALUES (?, ?, ?, ?, ?, ?)",
            (
                word,
                lemma,
                pos,
                positions[word],
                pronunciations[0]["value"] if pronunciations else None,
                ",".join(senses),
            ),
        )

db.commit()
db.execute("VACUUM")
for table in ("entry", "sense", "form"):
    print(table, db.execute(f"SELECT count(*) FROM {table}").fetchone()[0])
db.close()
print(f"{target.stat().st_size / 1e6:.1f} MB")
