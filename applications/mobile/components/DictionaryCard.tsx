import { useEffect, useState } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { useColorTheme } from "@/hooks/useColorTheme"
import { logger } from "@/logger"
import { Storyteller } from "@/modules/readium"
import { lookUpOffline } from "@/store/dictionary/database"
import { type PartOfSpeech } from "@/store/dictionary/inflections"
import { type DictionaryEntry } from "@/store/dictionary/lookup"

import { getDictionaryCardLayout } from "./dictionaryCardLayout"
import { Text } from "./ui/text"

type Props = {
  term: string
  /** Horizontal center of the selected text */
  x: number
  /** Top of the selection menu, which sits above the selected text */
  menuTop: number
  /** Bottom of the selected text */
  selectionBottom: number
}

/** Long enough for a selection to stop changing while it's being adjusted */
const settleDelay = 150

type Result = {
  term: string
  entries: DictionaryEntry[]
  /** Why the lookup failed, if it did */
  failure: string | null
}

const partOfSpeechNames: Record<PartOfSpeech, string> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  r: "adverb",
}

export function DictionaryCard({ term, x, menuTop, selectionBottom }: Props) {
  const dimensions = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { foreground, background } = useColorTheme()
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    let isCurrent = true

    const timeout = setTimeout(() => {
      lookUpOffline(term)
        .then((entries) => {
          if (isCurrent) setResult({ term, entries, failure: null })
        })
        .catch((error: unknown) => {
          logger.error(error)
          const failure = error instanceof Error ? error.message : String(error)
          if (isCurrent) setResult({ term, entries: [], failure })
        })
    }, settleDelay)

    return () => {
      isCurrent = false
      clearTimeout(timeout)
    }
  }, [term])

  // Keep showing the previous word until the next one is ready, so the card
  // doesn't flash while a selection is being adjusted
  if (!result) return null

  const { entries, failure } = result

  // Most multi-word selections are for highlighting, not looking up
  if (!entries.length && !failure && result.term.includes(" ")) return null

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: background, borderColor: `${foreground}33` },
        getDictionaryCardLayout({
          x,
          menuTop,
          selectionBottom,
          window: dimensions,
          insets,
        }),
      ]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {entries.length === 0 && (
          <>
            <Text className="text-lg font-semibold">{result.term}</Text>
            <Text className="text-sm">
              {failure
                ? `The dictionary couldn’t be opened: ${failure}`
                : "No definition found."}
            </Text>
          </>
        )}
        {entries.map((entry, index) => {
          const isNewLemma = entries[index - 1]?.lemma !== entry.lemma

          return (
            <View key={`${entry.lemma}/${entry.pos}/${index}`}>
              {isNewLemma && (
                <Text className="text-lg font-semibold">
                  {entry.lemma}
                  {entry.pronunciation && (
                    <Text className="text-sm font-normal opacity-70">
                      {`  /${entry.pronunciation}/`}
                    </Text>
                  )}
                </Text>
              )}
              <Text className="text-sm italic opacity-70">
                {partOfSpeechNames[entry.pos]}
              </Text>
              {entry.senses.map((sense, senseIndex) => (
                <Text key={senseIndex} className="mt-1 text-sm">
                  {entry.senses.length > 1 && `${senseIndex + 1}. `}
                  {sense.definition}
                  {sense.example && (
                    <Text className="text-sm italic opacity-70">
                      {`  “${sense.example}”`}
                    </Text>
                  )}
                </Text>
              ))}
            </View>
          )
        })}
        {entries.length > 0 && (
          <Text className="text-xs opacity-50">
            Open English Wordnet, based on Princeton WordNet (CC BY 4.0)
          </Text>
        )}
      </ScrollView>
      {Platform.OS === "ios" && (
        <Pressable
          accessibilityLabel={`Look up ${result.term} in Apple’s dictionaries`}
          accessibilityRole="button"
          style={[styles.lookUpButton, { borderColor: `${foreground}33` }]}
          onPress={() => {
            Storyteller.showLookUp(result.term).catch((error: unknown) => {
              logger.error(error)
            })
          }}
        >
          <Text className="text-sm font-semibold">Look Up</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    zIndex: 1000,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 8,
    shadowOpacity: 0.3,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowColor: "black",
  },
  content: {
    padding: 14,
    gap: 8,
  },
  lookUpButton: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
})
