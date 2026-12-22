import { mightSpoil } from "./spoilers"

export type BookTerm = {
  /** Normalized form, for finding the term */
  word: string
  /** The term as the list writes it */
  term: string
  /** Null if every version of the definition might be a spoiler */
  definition: string | null
  /** The shortened original, for readers who choose to see a hidden one */
  hiddenDefinition: string | null
}

const maxLength = 110

/** Makes "The Kwisatz-Haderach" and "kwisatz haderach" the same. */
export function normalizeTerm(term: string): string {
  return term
    .normalize("NFD")
    .replaceAll(/[\p{M}'’‘`\u00ad]/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase()
    .replace(/^the (?=.)/, "")
}

const entities: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  ndash: "–",
  mdash: "—",
}

/** Turns a line of wiki markup into plain text. */
export function stripMarkup(markup: string): string {
  let text = markup
    .replaceAll(/<!--.*?-->/gs, "")
    .replaceAll(/<ref[^>]*\/>/gi, "")
    .replaceAll(/<ref[^>]*>.*?<\/ref>/gis, "")

  // Templates and files can be nested, so remove them from the inside out
  let previous
  do {
    previous = text
    text = text
      .replaceAll(/\{\{[^{}]*\}\}/g, "")
      .replaceAll(/\[\[(?:file|image):[^[\]]*\]\]/gi, "")
  } while (text !== previous)

  return text
    .replaceAll(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, "$1")
    .replaceAll(/\[https?:\/\/\S+\s*([^\]]*)\]/g, "$1")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll(/&(\w+);/g, (match, name: string) => entities[name] ?? match)
    .replaceAll(/'{2,}/g, "")
    .replaceAll(/\s+/g, " ")
    .trim()
}

const bold = /'''(.+?)'''/g
const boldEntry =
  /^((?:'''.+?'''(?:\s*(?:or|and|,|\/)\s*)?)+)\s*(?:\([^)]*\)\s*)?[–—:=-]*\s*(.*)$/
const plainEntry = /^(.{2,60}?)\s*(?:\s[–—=-]+\s|:\s)\s*(.+)$/

function parseLine(line: string, next: string | undefined) {
  const marker = /^[*;:]+/.exec(line)?.[0]
  if (!marker || marker === ":") return null
  const content = line.slice(marker.length).trim()

  // ;Term
  // :Definition
  if (marker === ";" && next?.startsWith(":") && !content.includes(" : ")) {
    return { terms: [content], definition: next.replace(/^:+/, "") }
  }

  const match = boldEntry.exec(content)
  if (match) {
    const terms = [...match[1]!.matchAll(bold)].map(([, term]) => term!)
    return { terms, definition: match[2]! }
  }

  const plain = plainEntry.exec(stripMarkup(content))
  return plain && { terms: [plain[1]!], definition: plain[2]! }
}

/** Cuts a definition down to the first thing it says. */
function getFirstSentence(definition: string): string {
  return (
    definition
      // Only the first of several numbered meanings
      .replace(/^\s*\(?1[.)]\s*/, "")
      .replace(/\s\(?2[.)]\s.*$/, "")
      .replaceAll(/\s*\([^)]*\)/g, "")
      .replaceAll(/\s*\[[^\]]*\]/g, "")
      .replace(/^[\s–—:=-]+/, "")
      .split(/(?<=[\p{L}\p{N}"'’)]{2}[.!?]["'’]?)\s*(?=\p{Lu})|;\s|:\s/u)[0]!
      .replace(/[\s.,;:–—-]+$/, "")
      .trim()
  )
}

/** Every way to end a sentence early, longest first. */
function getClauses(sentence: string): string[] {
  const ends = [
    ...sentence.matchAll(
      /,\s|\s[–—-]\s|\s(?=(?:who|whom|whose|which|that|where|while|because|although|but|as|by|for|from|in|on|with|used|created|made|grown)\s|\w+ed\s(?:at|by|for|from|in|of|on|to|with)\s)/g,
    ),
  ].map((match) => match.index)

  return [sentence, ...ends.reverse().map((end) => sentence.slice(0, end))]
}

const danglingWord =
  /\s(?:a|an|the|and|or|of|in|on|by|for|from|with|to|as|at|its?|his|her|their|is|are|very|most|used|also|such|which|that)$/i

/** Endings that only mean something with the words that followed them. */
const vagueEnding =
  /(?:^|\s)(?:arm|class|collection|device|drug|end|event|form|group|home|kind|members?|name|number|one|part|people|person|place|principles|region|result|rise|section|stage|state|system|term|thing|times?|title|transformation|type|use|version|way|word|\w+ed|\w+ly|depending|made|worn|known|given|taken|grown|built|capable|their minds|in which (?:the )?[\w ]{1,30})$/i

function isMeaningful(text: string, sentence: string): boolean {
  if (text === sentence) return true
  const hasOpenQuote = (text.match(/["“”]/g)?.length ?? 0) % 2 === 1
  return (
    text.includes(" ") &&
    !hasOpenQuote &&
    !danglingWord.test(` ${text}`) &&
    !vagueEnding.test(text)
  )
}

function shorten(text: string): string {
  if (text.length <= maxLength) return text
  const clause = getClauses(text).find(
    (part) =>
      part.length <= maxLength && part.length >= 25 && isMeaningful(part, text),
  )
  return clause ?? `${text.slice(0, maxLength).replace(/\s\S*$/, "")}…`
}

/**
 * The capitalized words in a list, in lowercase. Look them up in a dictionary
 * to find out which are ordinary words and which are names.
 */
export function getCapitalizedWords(markup: string): string[] {
  const words = stripMarkup(markup).match(/\p{Lu}[\p{L}'’-]+/gu) ?? []
  return [...new Set(words.map((word) => word.toLowerCase()))]
}

/**
 * Reads the terms from a wiki's word list, keeping each definition short and
 * as free of spoilers as possible.
 */
export function parseWordList(
  markup: string,
  commonWords: ReadonlySet<string>,
  seriesSpoilers?: RegExp,
): BookTerm[] {
  const lines = markup.split("\n").map((line) => line.trim())
  const entries = lines.flatMap((line, index) => {
    const entry = parseLine(line, lines[index + 1])
    const sentence = entry && getFirstSentence(stripMarkup(entry.definition))
    if (!sentence || sentence.length < 3 || /^see\b/i.test(sentence)) return []

    return entry.terms.flatMap((markedTerm) => {
      const term = stripMarkup(markedTerm)
        // Pronunciations and notes
        .replaceAll(/\s*\([^)]*\)/g, "")
        .replace(/[\s:–—-]+$/, "")
        // "Corrin, Battle of" -> "Battle of Corrin"
        .replace(/^([^,]+), ([^,]+)$/, "$2 $1")
      const word = normalizeTerm(term)
      return word && word.split(" ").length <= 5
        ? [{ term, word, sentence }]
        : []
    })
  })

  const knownWords = new Set(entries.map(({ word }) => word))
  const options = {
    knownWords,
    commonWords,
    normalize: normalizeTerm,
    seriesSpoilers,
  }

  const terms = new Map<string, BookTerm>()
  for (const { term, word, sentence } of entries) {
    if (terms.has(word)) continue
    // Some words are spoilers themselves, whatever their definition says
    const clauses = seriesSpoilers?.test(term) ? [] : getClauses(sentence)
    const safe = clauses.find(
      (clause) =>
        isMeaningful(clause, sentence) && !mightSpoil(clause, options),
    )
    terms.set(word, {
      word,
      term,
      definition: safe ? shorten(safe) : null,
      hiddenDefinition: safe ? null : shorten(sentence),
    })
  }

  return [...terms.values()]
}
