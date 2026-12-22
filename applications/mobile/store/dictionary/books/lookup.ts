import {
  type SelectedText,
  expandToWholeWords,
  getBaseFormCandidates,
} from "@/store/dictionary/inflections"
import { type DictionaryQuery } from "@/store/dictionary/lookup"

import { normalizeTerm } from "./wordList"

export type BookEntry = {
  id: string
  term: string
  /** Null if it's hidden because it might be a spoiler */
  definition: string | null
  hiddenDefinition: string | null
  credit: string
}

const maxPhraseWords = 5
const maxExtraWords = 3
const phraseBreak = /[.!?,;:()[\]“”"\n—–…]/

/**
 * The phrases a selection could be part of, longest first, so that holding
 * "Haderach" finds "Kwisatz Haderach".
 */
export function getPhrasesAround(text: SelectedText): string[] {
  const selection = expandToWholeWords(text)
  const selected = normalizeTerm(selection).split(" ").filter(Boolean)
  if (!selected.length || selected.length > maxPhraseWords) return []

  // Leave out the rest of any word that the selection cut off
  const isWord = (character: string | undefined) =>
    /[\p{L}\p{M}\p{N}'’\u00ad]/u.test(character ?? "")
  const { before = "", highlight = "", after = "" } = text
  const remainingBefore = isWord(highlight[0])
    ? before.replace(/[\p{L}\p{M}\p{N}'’\u00ad]+$/u, "")
    : before
  const remainingAfter = isWord(highlight.at(-1))
    ? after.replace(/^[\p{L}\p{M}\p{N}'’\u00ad]+/u, "")
    : after

  const wordsBefore = normalizeTerm(
    // A placeholder keeps a leading "the" from being dropped here
    `_ ${remainingBefore.split(phraseBreak).at(-1) ?? ""}`,
  )
    .split(" ")
    .filter(Boolean)
    .slice(-maxExtraWords)
  const wordsAfter = normalizeTerm(remainingAfter.split(phraseBreak)[0] ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, maxExtraWords)

  const phrases = []
  for (let left = 0; left <= wordsBefore.length; left++) {
    for (let right = 0; right <= wordsAfter.length; right++) {
      const words = [
        ...wordsBefore.slice(wordsBefore.length - left),
        ...selected,
        ...wordsAfter.slice(0, right),
      ]
      if (words.length <= maxPhraseWords) phrases.push(words)
    }
  }

  return [
    ...new Set(
      phrases
        .sort((a, b) => b.length - a.length)
        .map((words) => normalizeTerm(words.join(" "))),
    ),
  ]
}

/** The same phrase in the singular and the plural. */
function getVariants(phrase: string): string[] {
  const words = phrase.split(" ")
  const last = words.pop() ?? ""
  const nouns = getBaseFormCandidates(last)
    .filter(({ pos }) => pos === "n")
    .map(({ word }) => word)
  return [last, ...nouns, `${last}s`].map((word) => [...words, word].join(" "))
}

type Row = {
  id: string
  word: string
  term: string
  definition: string | null
  hiddenDefinition: string | null
  wikiName: string
  license: string
}

/** Finds the longest term around a selection in each enabled dictionary. */
export async function lookUpBookTerms(
  text: SelectedText,
  query: DictionaryQuery,
): Promise<BookEntry[]> {
  const candidates = [
    ...new Set(getPhrasesAround(text).flatMap((phrase) => getVariants(phrase))),
  ]
  if (!candidates.length) return []

  const rows = await query<Row>(
    `SELECT dictionary.id, term.word, term.term, term.definition,
      term.hidden_definition AS hiddenDefinition,
      dictionary.wiki_name AS wikiName, dictionary.license
    FROM term JOIN dictionary ON dictionary.id = term.dictionary_id
    WHERE dictionary.enabled = 1
      AND term.word IN (${candidates.map(() => "?").join(", ")})`,
    candidates,
  )

  const best = new Map<string, Row>()
  for (const row of rows) {
    const current = best.get(row.id)
    const isBetter =
      !current ||
      candidates.indexOf(row.word) < candidates.indexOf(current.word)
    if (isBetter) best.set(row.id, row)
  }

  return [...best.values()].map(({ wikiName, license, ...row }) => ({
    id: row.id,
    term: row.term,
    definition: row.definition,
    hiddenDefinition: row.hiddenDefinition,
    credit: `${wikiName}, shortened (${license})`,
  }))
}
