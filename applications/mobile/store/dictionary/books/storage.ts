import {
  ANDROID_DATABASE_PATH,
  type DB,
  IOS_DOCUMENT_PATH,
  open,
} from "@op-engineering/op-sqlite"
import { Platform } from "react-native"

import { type SelectedText } from "@/store/dictionary/inflections"

import { type BookEntry, lookUpBookTerms } from "./lookup"
import { createTables } from "./schema"
import { type WikiDictionary } from "./wiki"

export type SavedDictionary = {
  id: string
  title: string
  wikiName: string
  url: string
  license: string
  termCount: number
  enabled: boolean
}

let database: Promise<DB> | null = null

async function openDatabase() {
  const db = open({
    name: "book-dictionaries.db",
    location:
      Platform.OS === "android"
        ? ANDROID_DATABASE_PATH
        : `${IOS_DOCUMENT_PATH}/SQLite`,
  })
  for (const statement of createTables) await db.execute(statement)
  return db
}

async function getDatabase() {
  database ??= openDatabase()
  try {
    return await database
  } catch (error) {
    // Let the next call try opening it again
    database = null
    throw error
  }
}

export async function listDictionaries(): Promise<SavedDictionary[]> {
  const db = await getDatabase()
  const { rows } = await db.execute(
    `SELECT id, title, wiki_name AS wikiName, url, license,
      term_count AS termCount, enabled
    FROM dictionary ORDER BY wiki_name, title`,
  )
  return (
    rows as (Omit<SavedDictionary, "enabled"> & { enabled: number })[]
  ).map((row) => ({ ...row, enabled: row.enabled === 1 }))
}

/** Saves a dictionary for offline use, replacing any older copy of it. */
export async function saveDictionary(dictionary: WikiDictionary) {
  const db = await getDatabase()
  const { id, title, wikiName, url, license, terms } = dictionary
  await db.executeBatch([
    ["DELETE FROM term WHERE dictionary_id = ?", [id]],
    [
      `INSERT INTO dictionary
        (id, title, wiki_name, url, license, term_count) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET title = excluded.title,
        wiki_name = excluded.wiki_name, url = excluded.url,
        license = excluded.license, term_count = excluded.term_count`,
      [id, title, wikiName, url, license, terms.length],
    ],
    [
      `INSERT INTO term
        (dictionary_id, word, term, definition, hidden_definition) VALUES (?, ?, ?, ?, ?)`,
      terms.map((term) => [
        id,
        term.word,
        term.term,
        term.definition,
        term.hiddenDefinition,
      ]),
    ],
  ])
}

export async function setDictionaryEnabled(id: string, enabled: boolean) {
  const db = await getDatabase()
  await db.execute("UPDATE dictionary SET enabled = ? WHERE id = ?", [
    enabled ? 1 : 0,
    id,
  ])
}

export async function removeDictionary(id: string) {
  const db = await getDatabase()
  await db.executeBatch([
    ["DELETE FROM term WHERE dictionary_id = ?", [id]],
    ["DELETE FROM dictionary WHERE id = ?", [id]],
  ])
}

export async function lookUpBookTermsOffline(
  text: SelectedText,
): Promise<BookEntry[]> {
  const db = await getDatabase()
  return lookUpBookTerms(
    text,
    async <Row>(sql: string, parameters: (string | number)[]) => {
      const { rows } = await db.execute(sql, parameters)
      return rows as Row[]
    },
  )
}
