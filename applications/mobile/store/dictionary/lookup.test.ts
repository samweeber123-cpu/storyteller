import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { fileURLToPath } from "node:url"

import { test } from "vitest"

import { expandToWholeWords, normalizeSelection } from "./inflections"
import { type DictionaryQuery, lookUp } from "./lookup"

const database = new DatabaseSync(
  fileURLToPath(
    new URL("../../assets/dictionary/dictionary.db", import.meta.url),
  ),
  { readOnly: true },
)

const query: DictionaryQuery = async <Row>(
  sql: string,
  parameters: (string | number)[],
) => database.prepare(sql).all(...parameters) as Row[]

const lemmas = async (term: string) =>
  (await lookUp(term, query)).map(({ lemma, pos }) => `${lemma}/${pos}`)

test("finds a word with its definition", async () => {
  const [entry] = await lookUp("languid", query)

  assert.equal(entry?.lemma, "languid")
  assert.equal(entry.pos, "a")
  assert.equal(entry.senses[0]?.definition, "lacking spirit or liveliness")
})

test.each([
  ["ranging", "range/v"],
  ["energies", "energy/n"],
  ["stopped", "stop/v"],
  ["carried", "carry/v"],
  ["bigger", "big/a"],
  ["enclosures", "enclosure/n"],
  ["wolves", "wolf/n"],
  ["boxes", "box/n"],
  ["goes", "go/v"],
  ["does", "do/v"],
  ["ran", "run/v"],
  ["went", "go/v"],
  ["children", "child/n"],
  ["was", "be/v"],
])("finds the base form of %s", async (inflected, expected) => {
  const found = await lemmas(inflected)
  assert.ok(found.includes(expected), `${inflected} found ${found.join(", ")}`)
})

test("prefers the word as written over other capitalizations", async () => {
  const am = await lemmas("am")
  assert.ok(am.indexOf("be/v") < am.indexOf("Am/n"))
  assert.equal((await lemmas("Turkey"))[0]?.toLowerCase(), "turkey/n")
  assert.equal((await lemmas("Languid"))[0], "languid/a")
})

test.each(["his", "this", "us", "its", "Harkonnen", "x'; DROP TABLE entry"])(
  "finds nothing misleading for %s",
  async (term) => {
    assert.deepEqual(await lemmas(term), [])
  },
)

test("finds phrases", async () => {
  assert.deepEqual(await lemmas("drop back"), ["drop back/v"])
})

test("lists the most common meanings only", async () => {
  for (const entry of await lookUp("run", query)) {
    assert.ok(entry.senses.length >= 1 && entry.senses.length <= 5)
  }
})

test("cleans up selected text", () => {
  assert.equal(normalizeSelection("“died?”"), "died")
  assert.equal(normalizeSelection("Paul’s"), "Paul")
  assert.equal(normalizeSelection("didn’t"), "didn't")
  assert.equal(
    normalizeSelection(" nerv\u00adous\n energies. "),
    "nervous energies",
  )
  assert.equal(normalizeSelection("—"), null)
  assert.equal(normalizeSelection("a sentence that is too long"), null)
})

test.each([
  [{ before: "a l", highlight: "anguid", after: " pool" }, "languid"],
  [{ before: "a ", highlight: "langui", after: "d pool" }, "languid"],
  [{ before: "a l", highlight: "angui", after: "d, pool" }, "languid"],
  [{ before: "a ", highlight: "languid", after: " pool" }, "languid"],
  [{ before: "a", highlight: " languid ", after: "pool" }, "languid"],
  [{ before: "“", highlight: "languid", after: "”" }, "languid"],
  [{ before: "the ", highlight: "Duke", after: "’s men" }, "Duke"],
  [{ before: "I do", highlight: "n", after: "’t know" }, "don't"],
  [{ highlight: "languid" }, "languid"],
  [{ before: "a l", highlight: "anguid po", after: "ol" }, "languid pool"],
])("completes the partly selected words in %o", (text, expected) => {
  assert.equal(normalizeSelection(expandToWholeWords(text)), expected)
})
