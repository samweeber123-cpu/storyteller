import { Link } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, View } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { ScreenBackButton } from "@/components/ScreenBackButton"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Text } from "@/components/ui/text"
import { usesSystemHeader } from "@/lib/nativeChrome"
import { cn } from "@/lib/utils"
import { logger } from "@/logger"
import { knownSeries } from "@/store/dictionary/books/series"
import {
  type SavedDictionary,
  listDictionaries,
  removeDictionary,
  saveDictionary,
  setDictionaryEnabled,
} from "@/store/dictionary/books/storage"
import {
  type WikiDictionary,
  searchDictionaries,
} from "@/store/dictionary/books/wiki"
import { findCommonWordsOffline } from "@/store/dictionary/database"

export default function BookDictionariesScreen() {
  const [saved, setSaved] = useState<SavedDictionary[]>([])
  const [search, setSearch] = useState("")
  const [isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState<WikiDictionary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (action: () => Promise<void>) => {
    try {
      setError(null)
      await action()
      setSaved(await listDictionaries())
    } catch (caught) {
      logger.error(caught)
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }, [])

  useEffect(() => {
    void run(async () => {})
  }, [run])

  async function find(series: string) {
    if (!series.trim() || isSearching) return
    setSearch(series)
    setResults(null)
    setIsSearching(true)
    await run(async () => {
      setResults(await searchDictionaries(series, findCommonWordsOffline))
    })
    setIsSearching(false)
  }

  return (
    <KeyboardAwareScrollView
      contentContainerClassName={cn(
        "items-stretch gap-8 px-safe-or-6 pb-safe-or-8",
        !usesSystemHeader && "pt-safe",
      )}
      contentInsetAdjustmentBehavior={usesSystemHeader ? "automatic" : "never"}
      keyboardShouldPersistTaps="handled"
    >
      {/* Contributes header options, it does not render a view. */}
      <ScreenBackButton fallback="/settings" />
      <Text className="text-sm">
        Definitions are kept short, and any that might be a spoiler are hidden
        until you tap them. The filter is automatic, so it can miss one.
      </Text>

      {saved.length > 0 && (
        <View className="gap-4">
          <Text variant="h2">Downloaded</Text>
          {saved.map((dictionary) => (
            <View key={dictionary.id} className="flex-row items-center gap-4">
              <View className="flex-1">
                <Text className="text-lg">{dictionary.title}</Text>
                <Link href={dictionary.url as `https://${string}`}>
                  <Text className="text-link text-sm">
                    {dictionary.wikiName}
                  </Text>
                </Link>
                <Text className="text-muted-foreground text-sm">
                  {dictionary.termCount} words, {dictionary.license}
                </Text>
              </View>
              <Switch
                accessibilityLabel={`Use ${dictionary.title}`}
                checked={dictionary.enabled}
                onCheckedChange={(enabled) => {
                  void run(() => setDictionaryEnabled(dictionary.id, enabled))
                }}
              />
              <Button
                accessibilityLabel={`Remove ${dictionary.title}`}
                variant="ghost"
                onPress={() => {
                  void run(() => removeDictionary(dictionary.id))
                }}
              >
                <Text>Remove</Text>
              </Button>
            </View>
          ))}
        </View>
      )}

      <View className="gap-4">
        <Text variant="h2">Find a dictionary</Text>
        <Input
          accessibilityLabel="Book series or wiki address"
          autoCorrect={false}
          placeholder="Book series or fandom.com address"
          returnKeyType="search"
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => {
            void find(search)
          }}
        />
        <Button
          accessibilityLabel="Search for dictionaries"
          disabled={isSearching || !search.trim()}
          size="flex"
          onPress={() => {
            void find(search)
          }}
        >
          <Text>Search</Text>
        </Button>
        <View className="flex-row flex-wrap gap-2">
          {knownSeries.map(({ title }) => (
            <Button
              key={title}
              accessibilityLabel={`Search for ${title}`}
              disabled={isSearching}
              size="sm"
              variant="secondary"
              onPress={() => {
                void find(title)
              }}
            >
              <Text>{title}</Text>
            </Button>
          ))}
        </View>

        {isSearching && <ActivityIndicator accessibilityLabel="Searching" />}
        {error && <Text className="text-destructive text-sm">{error}</Text>}
        {results?.length === 0 && (
          <Text className="text-sm">
            No word list found. Many wikis don’t have one. If you know the
            series has a wiki on fandom.com, try pasting its address.
          </Text>
        )}
        {results?.map((dictionary) => {
          const isSaved = saved.some(({ id }) => id === dictionary.id)

          return (
            <View key={dictionary.id} className="flex-row items-center gap-4">
              <View className="flex-1">
                <Text className="text-lg">{dictionary.title}</Text>
                <Text className="text-muted-foreground text-sm">
                  {dictionary.wikiName}, {dictionary.terms.length} words
                </Text>
              </View>
              <Button
                accessibilityLabel={`${isSaved ? "Update" : "Download"} ${dictionary.title}`}
                variant={isSaved ? "ghost" : "secondary"}
                onPress={() => {
                  void run(() => saveDictionary(dictionary))
                }}
              >
                <Text>{isSaved ? "Update" : "Download"}</Text>
              </Button>
            </View>
          )
        })}
      </View>
    </KeyboardAwareScrollView>
  )
}
