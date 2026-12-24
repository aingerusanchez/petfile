import { useNavigation, useRouter } from "expo-router";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import type { ParamListBase } from "expo-router/react-navigation";
import { Search as SearchIcon, ShieldPlus, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
  TextInput,
  View,
} from "react-native";
import {
  Button,
  Chip,
  colors,
  ErrorNote,
  EVENT_ICONS,
  ILLNESS_ICON,
  PLACEHOLDER_COLOR,
  Screen,
  ScreenHeader,
  SearchRow,
  Text,
  TOUCH_TARGET,
  TreatmentSkeleton,
} from "../components/ui";
import { readDiary } from "../lib/diaryRead";
import { EVENT_KIND_LABELS, type EventKind } from "../lib/events";
import { useFrequentSearches } from "../lib/frequentSearches";
import { ILLNESS_LABEL } from "../lib/illnesses";
import { useActivePet } from "../lib/pet";
import { getMyPet } from "../lib/pets";
import {
  groupByYear,
  searchDiary,
  type SearchHit,
  type SearchKind,
} from "../lib/search";
import {
  cachedRead,
  lastSearch,
  rememberSearch,
  type DiaryRead,
} from "../lib/searchCache";

const EVENT_KINDS: EventKind[] = ["walk", "meal", "medication", "incident"];

/** «No hay resultados para «x» en …» and «Todavía no hay …», per chip. */
const KIND_WORDS: Record<SearchKind, { within: string; none: string }> = {
  walk: { within: "los paseos", none: "ningún paseo" },
  meal: { within: "las comidas", none: "ninguna comida" },
  medication: { within: "la medicación", none: "ninguna medicación" },
  incident: { within: "las incidencias", none: "ninguna incidencia" },
  treatment: { within: "los tratamientos", none: "ningún tratamiento" },
  illness: { within: "las enfermedades", none: "ninguna enfermedad" },
};

/**
 * The diary searched by what was written in it, to find a day.
 *
 * **The list answers «how many times» and «when was the last» on its own**,
 * and each row is a door to its day: tapping one pops this screen and hands
 * the diary tab `?day=` (`router.dismissTo`, so the tab is the same instance
 * and not a second one pushed on top; `router.navigate` would push one).
 *
 * **The search is local, over a read held for the session** (`readDiary`):
 * reopening shows the search where it was left without reading again, and a
 * pull to refresh is what brings in what another phone wrote.
 */
export default function SearchScreen() {
  const router = useRouter();
  const { activePetId, loading: activePetLoading } = useActivePet();
  const { suggestions, record } = useFrequentSearches();

  const [restored] = useState(lastSearch);
  const [text, setText] = useState(restored.text);
  const [chosenKind, setChosenKind] = useState(restored.kind);
  // **A reopened search paints at once** from the session's read when the
  // pet is already known; the effect below still resolves the pet and
  // replaces it with the same read, or with the right one.
  const [read, setRead] = useState<DiaryRead | null>(() =>
    activePetId ? cachedRead(activePetId) : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // **Remembered as it changes, not on the way out.** Every exit then leaves
  // the search where it was — the arrow, a result, and Android's own back
  // gesture, which no handler here sees. It is a module variable, so this is
  // an assignment and not a write anywhere.
  const changeText = (next: string) => {
    setText(next);
    rememberSearch({ text: next, kind: chosenKind });
  };
  const changeKind = (next: SearchKind | null) => {
    setChosenKind(next);
    rememberSearch({ text, kind: next });
  };

  // **On a phone the field is focused once the screen has arrived**, not as it
  // mounts. `autoFocus` asked Android for the keyboard while the calendar's
  // sheet — a `Modal`, a window of its own — was still closing, and the system
  // ignored it: a cursor and no keyboard (`mInputShown=false`), until a tap.
  // `focus()` on a field already focused asks for nothing, so the two cannot
  // both be on. A restored search keeps the keyboard down either way: it would
  // cover the results the tutor came back to.
  const field = useRef<TextInput>(null);
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const startsEmpty = restored.text === "";
  useEffect(() => {
    if (Platform.OS === "web" || !startsEmpty) return;
    return navigation.addListener("transitionEnd", ({ data }) => {
      if (!data.closing) field.current?.focus();
    });
  }, [navigation, startsEmpty]);

  // **The keyboard stays with the field.** Android closes it with Back and
  // leaves the field focused, and `focus()` on a focused field is a no-op
  // (`TextInputState.focusTextInput`), so it is blurred first. Only with the
  // keyboard down: with it up there is nothing to reopen.
  const clear = () => {
    changeText("");
    if (!Keyboard.isVisible()) field.current?.blur();
    field.current?.focus();
  };

  // Waits for the stored choice like `app/treatments.tsx`, and resolves the
  // pet with `getMyPet` so a failure there still says «leer la ficha». **A
  // retry asks the server**: the press follows a failure, and after a failed
  // pull to refresh the cache would hand back the very read it was asked to
  // replace.
  useEffect(() => {
    if (activePetLoading && activePetId === null) return;

    let cancelled = false;

    getMyPet(activePetId).then(async ({ pet, error: petError }) => {
      if (cancelled) return;
      if (petError) return setError(petError);
      if (!pet) return setError("Todavía no hay ninguna mascota");

      const result = await readDiary(pet.id, { fresh: attempt > 0 });
      if (cancelled) return;
      setRead(result.read);
      setError(result.error);
    });

    return () => {
      cancelled = true;
    };
  }, [attempt, activePetId, activePetLoading]);

  const refresh = async () => {
    if (!read) return;
    setRefreshing(true);
    const result = await readDiary(read.petId, { fresh: true });
    setRefreshing(false);
    if (result.read) setRead(result.read);
    setError(result.error);
  };

  // A relative is offered neither «Tratamiento» nor «Enfermedad» (the database
  // shows them none), so a chip remembered from another account's session reads
  // as «Todos».
  const healthShown = read?.role !== "relative";
  const healthChosen = chosenKind === "treatment" || chosenKind === "illness";
  const kind = healthChosen && !healthShown ? null : chosenKind;
  const typed = text.trim();
  const idle = typed === "" && kind === null;

  const hits = read ? searchDiary(read, { text, kind }) : [];
  const offered = idle ? suggestions("") : typed ? suggestions(text) : [];

  const open = (hit: SearchHit) => {
    if (typed) record(text);
    rememberSearch({ text, kind });
    // **`/(tabs)`, not `/`.** Two files answer `/`: the gate (`app/index.tsx`)
    // and the diary. From inside the tabs expo-router prefers the diary — why
    // Salud's `/?day=` works — but from here, outside any group, `/` resolves
    // to the gate (read off `getStateFromPath` with this app's route tree),
    // which is not in the stack and redirects without the day.
    router.dismissTo(`/(tabs)?day=${hit.day}`);
  };

  const emptyLine = typed
    ? kind
      ? `No hay resultados para «${typed}» en ${KIND_WORDS[kind].within}.`
      : `No hay resultados para «${typed}».`
    : kind
      ? `Todavía no hay ${KIND_WORDS[kind].none}.`
      : "";

  return (
    <Screen scroll={false}>
      <ScreenHeader
        testID="search-title"
        backTestID="search-back"
        title="Buscar"
        backTo="Diario"
        onBack={() => router.back()}
      />

      <View className="mb-4 flex-row items-center gap-3 rounded-xl border border-border-default bg-surface pr-4 pl-4">
        <SearchIcon size={18} color={colors.textTertiary} />
        <TextInput
          ref={field}
          testID="search-field"
          value={text}
          onChangeText={changeText}
          placeholder="Busca por persona, perro o lugar…"
          placeholderTextColor={PLACEHOLDER_COLOR}
          accessibilityLabel="Buscar en el diario"
          autoCapitalize="none"
          autoCorrect={false}
          // The browser only; a phone focuses in the effect above.
          autoFocus={Platform.OS === "web" && startsEmpty}
          returnKeyType="search"
          style={{
            minHeight: TOUCH_TARGET,
            minWidth: 0,
            textAlignVertical: "center",
          }}
          className="flex-1 font-sans text-text-primary"
        />
        {text ? (
          // As tall as the field's floor, so the row does not move when it
          // appears; the negative margin leaves the glyph where the
          // magnifier's is, at the other end.
          <Pressable
            testID="search-clear"
            onPress={clear}
            accessibilityRole="button"
            accessibilityLabel="Borrar la búsqueda"
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
            className="-mr-4 items-center justify-center active:opacity-70"
          >
            <X size={18} color={colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>

      <View className="mb-4 flex-row flex-wrap gap-3">
        <Chip
          testID="search-kind-all"
          label="Todos"
          selected={kind === null}
          onPress={() => changeKind(null)}
        />
        {EVENT_KINDS.map((option) => (
          <Chip
            key={option}
            testID={`search-kind-${option}`}
            label={EVENT_KIND_LABELS[option]}
            icon={EVENT_ICONS[option].icon}
            selected={kind === option}
            onPress={() => changeKind(option)}
          />
        ))}
        {healthShown ? (
          <>
            <Chip
              testID="search-kind-treatment"
              label="Tratamiento"
              icon={ShieldPlus}
              selected={kind === "treatment"}
              onPress={() => changeKind("treatment")}
            />
            <Chip
              testID="search-kind-illness"
              label={ILLNESS_LABEL}
              icon={ILLNESS_ICON.icon}
              selected={kind === "illness"}
              onPress={() => changeKind("illness")}
            />
          </>
        ) : null}
      </View>

      {offered.length > 0 && !error ? (
        // **Rows and not boxes.** In boxes under the chips they read as more
        // filters. The glyph is a magnifier and not a clock because these are
        // the searches used most, not the last ones.
        <View className="mb-4">
          {idle ? (
            <Text
              testID="search-suggestions-title"
              className="text-sm text-text-tertiary"
            >
              Lo que más buscas
            </Text>
          ) : null}
          {offered.map((suggestion, i) => (
            <Pressable
              key={suggestion}
              testID={`search-suggestion-${i}`}
              onPress={() => changeText(suggestion)}
              accessibilityRole="button"
              accessibilityLabel={`Buscar ${suggestion}`}
              style={{ minHeight: TOUCH_TARGET }}
              className="flex-row items-center gap-3 active:opacity-70"
            >
              <SearchIcon size={16} color={colors.textTertiary} />
              <Text numberOfLines={1} className="flex-1 text-text-secondary">
                {suggestion}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {error ? (
        <View testID="search-error" className="items-center">
          <ErrorNote testID="search-error-note" message={error} />
          <Button
            testID="search-retry"
            label="Reintentar"
            loadingLabel="Reconectando…"
            onPress={() => setAttempt((count) => count + 1)}
          />
        </View>
      ) : idle ? (
        <Text testID="search-hint" className="text-balance text-text-tertiary">
          Busca entre las notas de paseos, comidas o medicaciones que se hayan
          apuntado.
        </Text>
      ) : read === null ? (
        <TreatmentSkeleton testID="search-loading" />
      ) : (
        // **Mounted with no hits too**, the empty line as its empty component:
        // «No hay resultados…» is exactly when the tutor pulls, to bring in what
        // another phone just wrote, and the gesture belongs to the list.
        // **Keyed by the search, so that another search is another list.** A
        // sticky header keeps, in its own `nextHeaderLayoutY` state
        // (`ScrollViewStickyHeader.js`), where the header after it laid out,
        // and nothing clears it when that header goes away: from «Medicación»,
        // with 2026 and 2025, to «Paseo», all 2026, the 2026 header was still
        // pushed off where 2025 had been. A new list also starts at the top.
        <SectionList
          key={`${kind ?? "all"}:${typed}`}
          testID="search-list"
          style={{ flex: 1 }}
          sections={groupByYear(hits)}
          keyExtractor={(hit) => hit.key}
          stickySectionHeadersEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              testID="search-refresh"
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              colors={[colors.accent]}
              tintColor={colors.accent}
              progressBackgroundColor={colors.surface}
            />
          }
          ListEmptyComponent={
            <Text
              testID="search-empty"
              className="text-balance text-text-tertiary"
            >
              {emptyLine}
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text
              testID={`search-year-${section.year}`}
              className="bg-base pt-4 pb-1 text-xs tracking-widest text-text-muted"
            >
              {section.year} · {section.count}
            </Text>
          )}
          renderItem={({ item, index, section }) => (
            <SearchRow
              hit={item}
              firstOfDay={
                index === 0 || section.data[index - 1].day !== item.day
              }
              onPress={() => open(item)}
            />
          )}
        />
      )}
    </Screen>
  );
}
