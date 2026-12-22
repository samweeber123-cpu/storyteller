import { knownSeries } from "./series"
import { type BookTerm, getCapitalizedWords, parseWordList } from "./wordList"

export type WikiDictionary = {
  id: string
  title: string
  wikiName: string
  url: string
  license: string
  terms: BookTerm[]
}

type FindCommonWords = (words: string[]) => Promise<Set<string>>

type SiteResponse = {
  query?: {
    general?: { sitename?: string }
    rightsinfo?: { text?: string }
  }
}
type SearchResponse = {
  query?: { search?: { title: string }[]; allpages?: { title: string }[] }
}
type PageResponse = {
  parse?: { title: string; pageid: number; wikitext: { "*": string } }
}

const minTerms = 20
const maxPages = 20

const searches = ["glossary", "terminology", "slang", "list of terms"]
const prefixes = ["Glossary", "Terminology", "List of terms", "Slang"]

const wordListTitle =
  /\b(glossary|terminology|terms|lexicon|slang|vocabulary|dictionary)\b/i
/** Lists about adaptations or translations rather than the books */
const unrelatedTitle =
  /translation|movie|film|miniseries|tv series|game|cards|soundtrack|encyclopedia/i

/** Guesses which wikis a series name or a pasted address could mean. */
export function getWikiCandidates(input: string): string[] {
  const text = input.trim().toLowerCase()
  const address = /([a-z0-9-]+)\.(?:fandom|wikia)\.com/.exec(text)
  if (address) return [address[1]!]

  const words = text.match(/[a-z0-9]+/g) ?? []
  if (!words.length) return []

  const name = words.join(" ")
  const known = knownSeries.filter(({ title, wiki }) => {
    const knownTitle = title.toLowerCase()
    return (
      wiki === words.join("") ||
      knownTitle === name ||
      knownTitle === `the ${name}` ||
      (name.length >= 4 && name.startsWith(`${knownTitle} `))
    )
  })
  if (known.length) return known.map(({ wiki }) => wiki)

  const withoutArticle = words[0] === "the" ? words.slice(1) : words
  return [
    ...new Set([
      withoutArticle.join(""),
      withoutArticle.join("-"),
      words.join(""),
    ]),
  ].filter(Boolean)
}

async function callApi<Response>(
  wiki: string,
  parameters: Record<string, string>,
): Promise<Response | null> {
  const query = Object.entries({ ...parameters, format: "json" })
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&")
  const response = await fetch(`https://${wiki}.fandom.com/api.php?${query}`, {
    headers: { Accept: "application/json" },
  })
  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`The wiki answered with an error (${response.status})`)
  }

  // Addresses without a wiki lead to an ordinary web page instead
  const text = await response.text()
  try {
    return JSON.parse(text) as Response
  } catch {
    return null
  }
}

async function findInWiki(
  wiki: string,
  findCommonWords: FindCommonWords,
): Promise<WikiDictionary[]> {
  const site = await callApi<SiteResponse>(wiki, {
    action: "query",
    meta: "siteinfo",
    siprop: "general|rightsinfo",
  })
  if (!site?.query?.general) return []

  const found = await Promise.all([
    ...searches.map((srsearch) =>
      callApi<SearchResponse>(wiki, {
        action: "query",
        list: "search",
        srsearch,
        srlimit: "30",
      }),
    ),
    ...prefixes.map((apprefix) =>
      callApi<SearchResponse>(wiki, {
        action: "query",
        list: "allpages",
        apprefix,
        aplimit: "10",
      }),
    ),
  ])
  const titles = new Set(
    found
      .flatMap((response) => [
        ...(response?.query?.search ?? []),
        ...(response?.query?.allpages ?? []),
      ])
      .map(({ title }) => title)
      .filter(
        (title) => wordListTitle.test(title) && !unrelatedTitle.test(title),
      ),
  )

  const pages = await Promise.all(
    [...titles].slice(0, maxPages).map((page) =>
      callApi<PageResponse>(wiki, {
        action: "parse",
        page,
        prop: "wikitext",
        redirects: "1",
      }),
    ),
  )
  // Several titles can lead to the same page
  const uniquePages = new Map(
    pages.flatMap((page) =>
      page?.parse ? [[page.parse.pageid, page.parse] as const] : [],
    ),
  )

  const seriesSpoilers = knownSeries.find(
    (series) => series.wiki === wiki,
  )?.spoilers
  const dictionaries: WikiDictionary[] = []
  for (const { title, pageid, wikitext } of uniquePages.values()) {
    const markup = wikitext["*"]
    const commonWords = await findCommonWords(getCapitalizedWords(markup))
    const terms = parseWordList(markup, commonWords, seriesSpoilers)
    if (terms.length < minTerms) continue

    dictionaries.push({
      id: `${wiki}/${pageid}`,
      title,
      wikiName: site.query.general.sitename ?? wiki,
      url: `https://${wiki}.fandom.com/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
      license: site.query.rightsinfo?.text ?? "CC BY-SA",
      terms,
    })
  }

  return dictionaries.sort((a, b) => b.terms.length - a.terms.length)
}

/**
 * Searches the web for word lists about a series. This only uses pages that
 * are lists of words, since articles are full of spoilers.
 */
export async function searchDictionaries(
  input: string,
  findCommonWords: FindCommonWords,
): Promise<WikiDictionary[]> {
  for (const wiki of getWikiCandidates(input)) {
    const dictionaries = await findInWiki(wiki, findCommonWords)
    if (dictionaries.length) return dictionaries
  }
  return []
}
