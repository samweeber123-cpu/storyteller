export type PartOfSpeech = "n" | "v" | "a" | "r"

export type BaseForm = { word: string; pos: PartOfSpeech }

const suffixRules: Record<
  Exclude<PartOfSpeech, "r">,
  [suffix: string, replacement: string][]
> = {
  n: [
    ["ies", "y"],
    ["ves", "f"],
    ["ves", "fe"],
    ["men", "man"],
    ["ses", "s"],
    ["xes", "x"],
    ["zes", "z"],
    ["ches", "ch"],
    ["shes", "sh"],
    ["oes", "o"],
    ["s", ""],
  ],
  v: [
    ["ies", "y"],
    ["ied", "y"],
    ["es", ""],
    ["s", ""],
    ["ed", "e"],
    ["ed", ""],
    ["ing", "e"],
    ["ing", ""],
  ],
  a: [
    ["iest", "y"],
    ["ier", "y"],
    ["est", "e"],
    ["est", ""],
    ["er", "e"],
    ["er", ""],
  ],
}

const shortVerbs = new Set(["be", "do", "go"])

/** Words that look inflected but aren't, such as "his", which isn't several "hi"s. */
const uninflected = new Set([
  "as",
  "hers",
  "his",
  "its",
  "ours",
  "theirs",
  "this",
  "thus",
  "us",
  "yours",
])

/**
 * Possible base forms of a regularly inflected English word, such as "range"
 * for "ranging". Many won't be real words, so look them up before using them.
 */
export function getBaseFormCandidates(word: string): BaseForm[] {
  if (uninflected.has(word)) return []

  const candidates = new Map<string, BaseForm>()
  const add = (candidate: string, pos: PartOfSpeech) => {
    const longEnough = candidate.length >= 3 || shortVerbs.has(candidate)
    if (!longEnough || candidate === word) return
    candidates.set(`${candidate}/${pos}`, { word: candidate, pos })
  }

  for (const pos of ["v", "n", "a"] as const) {
    for (const [suffix, replacement] of suffixRules[pos]) {
      if (!word.endsWith(suffix)) continue
      // "glass" isn't a plural
      if (suffix === "s" && word.endsWith("ss")) continue

      const stem = word.slice(0, -suffix.length)
      add(stem + replacement, pos)

      // "stopped" -> "stop", "bigger" -> "big"
      const isDoubled = /([bdfgklmnprtvz])\1$/.test(stem)
      if (pos !== "n" && replacement === "" && isDoubled) {
        add(stem.slice(0, -1), pos)
      }
    }
  }

  return [...candidates.values()]
}

const wordEnd = /[\p{L}\p{M}\p{N}'\u2019\u00ad]+$/u
const wordStart = /^[\p{L}\p{M}\p{N}'\u2019\u00ad]+/u

export type SelectedText = {
  before?: string
  highlight?: string
  after?: string
}

/**
 * Completes words that are only partly selected, such as "languid" when just
 * "anguid" is. It's easy to miss a letter when selecting with a finger.
 */
export function expandToWholeWords({
  before = "",
  highlight = "",
  after = "",
}: SelectedText): string {
  const missingStart = wordStart.test(highlight) ? wordEnd.exec(before) : null
  const missingEnd = wordEnd.test(highlight) ? wordStart.exec(after) : null

  return `${missingStart?.[0] ?? ""}${highlight}${missingEnd?.[0] ?? ""}`
}

const maxPhraseWords = 4

/**
 * Turns selected text into something to look up, or null if it's too long to be
 * a word or phrase.
 */
export function normalizeSelection(text: string): string | null {
  const term = text
    .replaceAll("\u00ad", "")
    .replaceAll(/[\u2018\u2019]/g, "'")
    .replaceAll(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/[^\p{L}\p{N}]+$/u, "")
    .replace(/'s$/i, "")

  if (!term || term.split(" ").length > maxPhraseWords) return null
  return term
}
