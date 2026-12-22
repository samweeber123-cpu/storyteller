/**
 * Words that tend to give away what happens in a story, as opposed to what a
 * word means.
 */
const plotWords =
  /\b(after|afterwards?|allied|allies|ambush(ed)?|assassin(s|ated?|ation)?|avenge[ds]?|became|becomes?|betray(s|ed|al)?|born|captured?|conquer(s|ed)?|conspir\w+|coronation|corpse|crowned|daughters?|dead|deaths?|defeat(s|ed)?|descend\w+|destroy(s|ed)?|destruction|die[ds]?|disguised?|downfall|during|dying|eventual(ly)?|execut(ed|ion)|exiled?|fate|fathers?|final(ly)?|founded|founder|former(ly)?|grandsons?|granddaughters?|heirs?|husbands?|inherit(s|ed)?|invade[ds]?|kill(s|ed|ing|er)?|last|later|led|lovers?|marri(ed|age|es)|mothers?|murder(s|ed|er)?|once|oppressed|originally|outlawed|overthr[eo]wn?|plot(s|ted)?|pregnant|rebel(s|led|lion)?|reborn|reign(s|ed)?|remnants?|resurrect\w*|reveal(s|ed)?|reviv(al|ed?)|ruled?|secret(ly)?|siblings?|sisters?|sons?|successors?|surviv\w+|survivors?|throne|traitors?|treason|true identity|turns out|twins?|uncles?|until|usurp\w*|victory|war|was|were|widow|wife|wives|would)\b/i

const getSingulars = (word: string) => [
  word,
  word.replace(/['’]s$|s$/, ""),
  word.replace(/['’]s$|s['’]$/, ""),
]

/** Names such as "Reverend Mother" or "War of Assassins" aren't events. */
function removeKnownPhrases(
  text: string,
  knownWords: ReadonlySet<string>,
  normalize: (word: string) => string,
): string {
  const words = text.split(/\s+/)
  for (let length = 4; length >= 2; length--) {
    for (let start = 0; start + length <= words.length; start++) {
      const phrase = words.slice(start, start + length).join(" ")
      const isKnown = getSingulars(phrase.replace(/[.,;:]$/, "")).some((form) =>
        knownWords.has(normalize(form)),
      )
      if (isKnown) words.splice(start, length, "…")
    }
  }
  return words.join(" ")
}

type Options = {
  /** Normalized words that the list itself defines */
  knownWords: ReadonlySet<string>
  /** Lowercase words that aren't names, even if the list capitalizes them */
  commonWords: ReadonlySet<string>
  normalize: (word: string) => string
  /** Names and terms from later in this particular series */
  seriesSpoilers?: RegExp | undefined
}

/**
 * Whether a definition might give away part of the story. This would rather
 * hide too much than too little.
 */
export function mightSpoil(
  text: string,
  { knownWords, commonWords, normalize, seriesSpoilers }: Options,
): boolean {
  if (seriesSpoilers?.test(text)) return true
  if (plotWords.test(removeKnownPhrases(text, knownWords, normalize))) {
    return true
  }

  // Any other name could be a character, and what they do could be a spoiler
  const names = text.matchAll(
    /(?<=[\p{L}\p{N},;:)"'’]\s+)\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)*/gu,
  )
  for (const [name] of names) {
    const isKnown = getSingulars(name).some((word) =>
      knownWords.has(normalize(word)),
    )
    if (isKnown) continue

    const isCommon = name.split(/\s+/).every((word) => {
      const known = getSingulars(word).some((form) =>
        knownWords.has(normalize(form)),
      )
      return known || commonWords.has(word.toLowerCase())
    })
    if (!isCommon) return true
  }

  return false
}
