import { type DB, open } from "@op-engineering/op-sqlite"
import { Asset } from "expo-asset"

import {
  type DictionaryEntry,
  type DictionaryQuery,
  findCommonWords,
  lookUp,
} from "./lookup"

let database: Promise<DB> | null = null

async function openDictionary() {
  const asset = Asset.fromModule(
    // Metro only bundles assets that are required
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("../../assets/dictionary/dictionary.db"),
  )
  await asset.downloadAsync()
  if (!asset.localUri) throw new Error("The dictionary file is missing")

  const path = decodeURIComponent(asset.localUri.replace(/^file:\/\//, ""))
  const separator = path.lastIndexOf("/")

  return open({
    name: path.slice(separator + 1),
    location: path.slice(0, separator),
    readOnly: true,
  })
}

async function withDictionary<Result>(
  callback: (query: DictionaryQuery) => Promise<Result>,
): Promise<Result> {
  database ??= openDictionary()

  try {
    const db = await database
    return await callback(
      async <Row>(sql: string, parameters: (string | number)[]) => {
        const { rows } = await db.execute(sql, parameters)
        return rows as Row[]
      },
    )
  } catch (error) {
    // Let the next lookup try opening it again
    database = null
    throw error
  }
}

/** Looks a word or phrase up in the dictionary that ships with the app. */
export function lookUpOffline(term: string): Promise<DictionaryEntry[]> {
  return withDictionary((query) => lookUp(term, query))
}

/** Picks out the lowercase words that are ordinary words, not only names. */
export function findCommonWordsOffline(words: string[]): Promise<Set<string>> {
  return withDictionary((query) => findCommonWords(words, query))
}
