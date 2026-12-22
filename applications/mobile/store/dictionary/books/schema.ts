export const createTables = [
  `CREATE TABLE IF NOT EXISTS dictionary (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    wiki_name TEXT NOT NULL,
    url TEXT NOT NULL,
    license TEXT NOT NULL,
    term_count INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS term (
    dictionary_id TEXT NOT NULL,
    word TEXT NOT NULL,
    term TEXT NOT NULL,
    definition TEXT,
    hidden_definition TEXT,
    PRIMARY KEY (dictionary_id, word)
  ) WITHOUT ROWID`,
]
