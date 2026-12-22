import { type PartOfSpeech, getBaseFormCandidates } from "./inflections"

export type DictionaryEntry = {
  lemma: string
  pos: PartOfSpeech
  pronunciation: string | null
  senses: { definition: string; example: string | null }[]
}

/** Runs a query against the dictionary database. */
export type DictionaryQuery = <Row>(
  sql: string,
  parameters: (string | number)[],
) => Promise<Row[]>

type EntryRow = {
  lemma: string
  pos: PartOfSpeech
  pronunciation: string | null
  senses: string
}

type SenseRow = { id: number; definition: string; example: string | null }

const maxSensesPerEntry = 5

/**
 * Finds a word or phrase as it appears in a book, including inflected forms.
 * Entries for the word as written come first.
 */
export async function lookUp(
  term: string,
  query: DictionaryQuery,
): Promise<DictionaryEntry[]> {
  const word = term.toLowerCase()

  const findEntries = (lookupWord: string) =>
    query<EntryRow>(
      "SELECT lemma, pos, pronunciation, senses FROM entry WHERE word = ? ORDER BY position",
      [lookupWord],
    )

  const asWritten = await findEntries(word)

  const irregular = await query<{ word: string; pos: PartOfSpeech }>(
    "SELECT word, pos FROM form WHERE form = ?",
    [word],
  )
  const baseForms = new Map(
    [...irregular, ...getBaseFormCandidates(word)].map((baseForm) => [
      `${baseForm.word}/${baseForm.pos}`,
      baseForm,
    ]),
  )

  const inflected: EntryRow[] = []
  for (const baseForm of baseForms.values()) {
    if (baseForm.word === word) continue
    const rows = await findEntries(baseForm.word)
    inflected.push(...rows.filter((row) => row.pos === baseForm.pos))
  }

  // Someone selecting "am" is unlikely to want "Am", for americium
  const hasSameCase = (row: EntryRow) =>
    row.lemma === term || row.lemma === word
  const rows = [
    ...asWritten.filter(hasSameCase),
    ...inflected,
    ...asWritten.filter((row) => !hasSameCase(row)),
  ]

  const senseIds = rows.map((row) =>
    row.senses.split(",").slice(0, maxSensesPerEntry).map(Number),
  )
  const allIds = [...new Set(senseIds.flat())]
  if (!allIds.length) return []

  const senseRows = await query<SenseRow>(
    `SELECT id, definition, example FROM sense WHERE id IN (${allIds.map(() => "?").join(", ")})`,
    allIds,
  )
  const sensesById = new Map(senseRows.map((sense) => [sense.id, sense]))

  return rows.map(({ lemma, pos, pronunciation }, index) => ({
    lemma,
    pos,
    pronunciation,
    senses: (senseIds[index] ?? []).flatMap((id) => {
      const sense = sensesById.get(id)
      return sense
        ? [{ definition: sense.definition, example: sense.example }]
        : []
    }),
  }))
}

const maxParameters = 500

/** Picks out the lowercase words that are ordinary words, not only names. */
export async function findCommonWords(
  words: string[],
  query: DictionaryQuery,
): Promise<Set<string>> {
  const found = new Set<string>()
  const candidates = [
    ...new Set(words.flatMap((word) => [word, word.replace(/s$/, "")])),
  ]

  for (let start = 0; start < candidates.length; start += maxParameters) {
    const chunk = candidates.slice(start, start + maxParameters)
    const rows = await query<{ word: string }>(
      `SELECT DISTINCT word FROM entry WHERE lemma = word AND word IN (${chunk.map(() => "?").join(", ")})`,
      chunk,
    )
    for (const { word } of rows) found.add(word)
  }

  return new Set(
    words.filter(
      (word) => found.has(word) || found.has(word.replace(/s$/, "")),
    ),
  )
}
