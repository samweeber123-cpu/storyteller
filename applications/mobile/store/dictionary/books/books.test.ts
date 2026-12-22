import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"

import { afterEach, test, vi } from "vitest"

import { type DictionaryQuery } from "@/store/dictionary/lookup"

import { getPhrasesAround, lookUpBookTerms } from "./lookup"
import { createTables } from "./schema"
import { getWikiCandidates, searchDictionaries } from "./wiki"
import { normalizeTerm, parseWordList } from "./wordList"

const commonWords = new Set(["knife", "guard", "slave", "desert"])

const parse = (markup: string, seriesSpoilers?: RegExp) =>
  new Map(
    parseWordList(markup, commonWords, seriesSpoilers).map((term) => [
      term.word,
      term,
    ]),
  )

test("reads the usual ways to write a word list", () => {
  const terms = parse(`
==A==
*'''[[Sandlamp|Sand lamp]]''' – a ''small'' lamp{{ref|1}}, see [[Desert]]. It is old.
*'''Blue Tea''' or '''Bluetea''' — a drink (often cold).
* Windcap: a hat for storms
;Dustboat
:a boat that crosses dunes
*'''Ridge, Order of (RIJ)''' – a school for guards
*'''Empty''' –
Not a term – at all
`)

  assert.deepEqual(
    [...terms.values()].map(({ term, definition }) => [term, definition]),
    [
      ["Sand lamp", "a small lamp, see Desert"],
      ["Blue Tea", "a drink"],
      ["Bluetea", "a drink"],
      ["Windcap", "a hat for storms"],
      ["Dustboat", "a boat that crosses dunes"],
      ["Order of Ridge", "a school for guards"],
    ],
  )
})

test.each([
  ["a desert knife that was used to murder the queen", "a desert knife"],
  ["a ceremonial cloak, later worn by the usurper", "a ceremonial cloak"],
  ["elite soldiers trained by Mirel Voss", "elite soldiers"],
  ["a Slave or Guard of the desert", "a Slave or Guard of the desert"],
])("cuts spoilers off %s", (definition, expected) => {
  assert.equal(
    parse(`*'''Word''' – ${definition}`).get("word")?.definition,
    expected,
  )
})

test.each([
  "the killer of the old king",
  "Mirel Voss in disguise",
  "a region destroyed in the war",
  "the title of the last heir",
])("hides %s", (definition) => {
  const term = parse(`*'''Word''' – ${definition}`).get("word")
  assert.equal(term?.definition, null)
  assert.equal(term.hiddenDefinition, definition)
})

test("hides names from later in a series, even if the list defines them", () => {
  const markup = `
*'''Voss''' – a family
*'''Red Cloak''' – a guard who serves Voss
`
  assert.equal(
    parse(markup).get("red cloak")?.definition,
    "a guard who serves Voss",
  )
  assert.equal(
    parse(markup, /\bVoss\b/).get("red cloak")?.definition,
    "a guard",
  )
})

test("hides every definition of a word that is a spoiler itself", () => {
  const term = parse("*'''Red Cloak''' – a guard", /\bRed Cloak\b/).get(
    "red cloak",
  )
  assert.equal(term?.definition, null)
  assert.equal(term.hiddenDefinition, "a guard")
})

test("doesn't stop halfway through a pair of words", () => {
  assert.equal(
    parse(
      "*'''Word''' – people trained to count, with minds of cognitive and analytical ability used by the murderer",
    ).get("word")?.definition,
    "people trained to count, with minds of cognitive and analytical ability",
  )
})

test("shortens long definitions", () => {
  const definition = parse(
    `*'''Word''' – ${"a very long and winding description ".repeat(10)}`,
  ).get("word")?.definition
  assert.ok(definition && definition.length <= 111, definition ?? "")
})

test("finds phrases around a held word", () => {
  const phrases = getPhrasesAround({
    before: "He was no Kwisatz ",
    highlight: "Haderac",
    after: "h, she said",
  })
  assert.ok(phrases.includes("kwisatz haderach"))
  assert.equal(phrases.at(-1), "haderach")
  assert.ok(!phrases.some((phrase) => phrase.includes("she")))
})

test("looks up the longest term in enabled dictionaries", async () => {
  const database = new DatabaseSync(":memory:")
  for (const statement of createTables) database.exec(statement)
  const addDictionary = database.prepare(
    "INSERT INTO dictionary VALUES (?, 'List', 'Wiki', '', 'CC', 1, ?)",
  )
  addDictionary.run("on", 1)
  addDictionary.run("off", 0)
  const addTerm = database.prepare("INSERT INTO term VALUES (?, ?, ?, ?, ?)")
  addTerm.run("on", "spice", "Spice", "a drug", null)
  addTerm.run("on", "spice mass", "Spice mass", null, "a secret")
  addTerm.run("on", "face dancers", "Face Dancers", "mimics", null)
  addTerm.run("off", "spice", "Spice", "wrong", null)

  const query: DictionaryQuery = async <Row>(
    sql: string,
    parameters: (string | number)[],
  ) => database.prepare(sql).all(...parameters) as Row[]
  const find = (before: string, highlight: string, after: string) =>
    lookUpBookTerms({ before, highlight, after }, query)

  const [spice] = await find("the ", "spice", " was gone")
  assert.equal(spice?.definition, "a drug")
  assert.equal(spice.credit, "Wiki, shortened (CC)")

  const mass = await find("the ", "spice", "-mass below")
  assert.deepEqual(
    mass.map(({ term, definition }) => [term, definition]),
    [["Spice mass", null]],
  )

  assert.equal(
    (await find("a Face ", "Dancer", "’s eyes"))[0]?.term,
    "Face Dancers",
  )
  assert.deepEqual(await find("some ", "water", " here"), [])
})

test("guesses wiki addresses", () => {
  assert.deepEqual(getWikiCandidates("Dune"), ["dune"])
  assert.deepEqual(getWikiCandidates("Dune Messiah"), ["dune"])
  assert.deepEqual(getWikiCandidates("wheel of time"), ["wot"])
  assert.deepEqual(getWikiCandidates("https://malazan.fandom.com/wiki/X"), [
    "malazan",
  ])
  assert.deepEqual(getWikiCandidates("The Black Company"), [
    "blackcompany",
    "black-company",
    "theblackcompany",
  ])
  assert.deepEqual(getWikiCandidates("  "), [])
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test("only uses word lists, and copes with missing wikis", async () => {
  const list = Array.from(
    { length: 25 },
    (_, index) => `*'''Word ${index}''' – a thing with ${index} legs`,
  ).join("\n")
  const requestedPages: string[] = []

  vi.stubGlobal("fetch", async (address: string) => {
    const url = new URL(address)
    if (url.hostname !== "black-company.fandom.com") {
      return new Response("<html>Not a wiki</html>")
    }
    const get = (name: string) => url.searchParams.get(name)
    if (get("meta")) {
      return Response.json({ query: { general: { sitename: "Test Wiki" } } })
    }
    if (get("action") === "parse") {
      requestedPages.push(get("page")!)
      return Response.json({
        parse: { title: "Glossary", pageid: 7, wikitext: { "*": list } },
      })
    }
    return Response.json({
      query: {
        search: ["Glossary", "The Hero", "Movie glossary", "Slang"].map(
          (title) => ({ title }),
        ),
      },
    })
  })

  const found = await searchDictionaries("Black Company", async () => new Set())
  assert.deepEqual(requestedPages.sort(), ["Glossary", "Slang"])
  assert.equal(found.length, 1)
  assert.equal(found[0]?.id, "black-company/7")
  assert.equal(found[0].terms.length, 25)
  assert.equal(normalizeTerm("The Kwisatz-Haderach"), "kwisatz haderach")
})
