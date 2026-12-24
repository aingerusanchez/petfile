import { Pressable, View } from "react-native";
import { MONTHS_ES, MONTHS_ES_SHORT, parseISO } from "../../lib/dates";
import { formatDuration } from "../../lib/duration";
import { EVENT_KIND_LABELS, type EventKind } from "../../lib/events";
import { ILLNESS_LABEL } from "../../lib/illnesses";
import type { SearchHit } from "../../lib/search";
import { useSettings } from "../../lib/settings";
import { fold } from "../../lib/text";
import { treatmentLabel } from "../../lib/treatments";
import { EVENT_ICONS, ILLNESS_ICON } from "./eventIcons";
import { Highlighted } from "./Highlighted";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";
import { TREATMENT_ICONS } from "./treatmentIcons";

/** Wide enough for «sep» and «28» at the app's sizes, empty or not. */
const DATE_COLUMN = 36;

/**
 * One search result: enough to recognise the entry, and a door to its day.
 *
 * **The date sits on the left once per day**, the month small over the day's
 * number, as Google Calendar's search does (the tutor's reference). Later rows
 * of the same day leave the column blank but keep its width, so the glyphs
 * stay in one column and a day reads as a block.
 *
 * **A treatment carries its kind's glyph in amber and no time**: it is a
 * date, `administered_on`, and it is read here, never written. An illness has
 * no time either, and its glyph is red.
 *
 * **A meal of the plan carries the glyph of any meal.** The diary draws its
 * diet, which the plan knows and the mark did not copy.
 */
export function SearchRow({
  hit,
  firstOfDay,
  onPress,
}: {
  hit: SearchHit;
  firstOfDay: boolean;
  onPress: () => void;
}) {
  const { settings } = useSettings();
  const parts = parseISO(hit.day);
  const { treatmentKind } = hit;

  const { icon: Glyph, tone } =
    hit.kind === "treatment" && treatmentKind
      ? { icon: TREATMENT_ICONS[treatmentKind], tone: colors.warning }
      : hit.kind === "illness"
        ? ILLNESS_ICON
        : EVENT_ICONS[hit.kind as EventKind];
  const kindWord =
    hit.kind === "treatment" && treatmentKind
      ? treatmentLabel(treatmentKind)
      : hit.kind === "illness"
        ? ILLNESS_LABEL
        : EVENT_KIND_LABELS[hit.kind as EventKind];
  const date = parts
    ? `${parts.day} de ${MONTHS_ES[parts.month - 1].toLowerCase()} de ${parts.year}`
    : hit.day;
  const duration =
    hit.durationMinutes !== null
      ? formatDuration(hit.durationMinutes, settings.durationFormat)
      : "";

  // A title that already says its kind says it once: an entry with nothing
  // written in «what» read «Paseo, Paseo, el 21 de diciembre…», and a meal of
  // the plan can be called «Comida».
  const name = fold(hit.title).includes(fold(kindWord))
    ? hit.title
    : `${hit.title}, ${kindWord}`;

  return (
    <Pressable
      testID={`search-row-${hit.key}`}
      onPress={onPress}
      accessibilityRole="button"
      // A `Pressable` collapses its children, so this is all a screen reader
      // hears of the row.
      accessibilityLabel={`${name}, el ${date}. Abrir el día`}
      style={{ minHeight: TOUCH_TARGET }}
      className="flex-row items-start gap-3 py-3 active:opacity-70"
    >
      <View style={{ width: DATE_COLUMN }} className="items-center">
        {firstOfDay && parts ? (
          <>
            <Text className="text-xs text-text-tertiary">
              {MONTHS_ES_SHORT[parts.month - 1].toLowerCase()}
            </Text>
            <Text className="text-lg text-text-primary">{parts.day}</Text>
          </>
        ) : null}
      </View>
      <View className="shrink-0 pt-0.5">
        <Glyph size={16} color={tone ?? colors.textTertiary} />
      </View>
      <View className="min-w-0 flex-1">
        <Highlighted
          text={hit.title}
          matches={hit.titleMatches}
          numberOfLines={1}
          className="font-semibold text-text-primary"
        />
        {hit.reason ? (
          <Highlighted
            text={hit.reason.text}
            matches={hit.reason.matches}
            numberOfLines={2}
            className="mt-0.5 text-sm text-text-tertiary"
          />
        ) : null}
      </View>
      {duration ? (
        <Text className="shrink-0 text-sm text-text-tertiary">{duration}</Text>
      ) : null}
    </Pressable>
  );
}
