/** Series whose wiki is known to have a good word list. */
type Series = {
  title: string
  wiki: string
  /** People, groups and events that only matter later on */
  spoilers?: RegExp
}

export const knownSeries: Series[] = [
  {
    title: "Dune",
    wiki: "dune",
    spoilers:
      /\b(Leto\w*|God[- ]Emperor|Fish ?Speakers?|Scattering|Honou?red Matres?|Golden Path|Tyrant|Siona|Teg|Odrade|Sheeana|Taraza|Lucilla|Waff|Scytale|no-(ship|room|globe|chamber)s?|Chapterhouse|Gammu|Rakis|Famine Times|Futars?|Alia\w*|Paul|Atreides|Muad.?dib|Mahdi|Preacher|Ghanima|Duncan|Idaho|Hayt|Chani|Jessica|Irulan|Stilgar|Harq al-Ada|Farad.?n|Baron|Vladimir|Feyd|Rabban|Yueh|Hawat|Halleck|Shaddam|Fenring|(?<!Butlerian )Jihad|regency|Onn|Sareer|Quizarate?|sandtrout|Old Empire|blind\w*|stone burners?|artificial melange|cultist?s?|offshoot|gholas?|prescien\w*|production of melange|melange-mutated|memories of all|personas|Church|little makers?|sand plankton|premature form|drown\w*|Stolen Journals|Ixian navigators?|Water of Life|Dune Tarot|Kynes Sea|Museum Fremen|spice agony)\b/i,
  },
  { title: "Red Rising", wiki: "redrising" },
  { title: "The Wheel of Time", wiki: "wot" },
  { title: "Star Wars", wiki: "starwars" },
]
