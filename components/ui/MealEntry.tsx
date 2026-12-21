import {
  Circle,
  CircleCheck,
  CircleMinus,
  CircleSlash,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import {
  MEAL_STATUS_LABELS,
  type MealStatus,
  type Toma,
} from "../../lib/meals";
import { Markdown } from "./Markdown";
import { MEAL_KIND_ICONS } from "./mealIcons";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

/**
 * The circle, by what was answered.
 *
 * **No alarm colour in any of them.** Red and amber belong to the calendar,
 * and the meals do not mark it; «ha comido poco» and «no ha comido» are told
 * apart by their words and their shape. A confirmed meal takes the accent the
 * met goal wears, which is the app's one way of saying «done».
 */
const MARKS: Record<MealStatus, { icon: LucideIcon; color: string }> = {
  eaten: { icon: CircleCheck, color: colors.accent },
  partial: { icon: CircleMinus, color: colors.textSecondary },
  skipped: { icon: CircleSlash, color: colors.textSecondary },
};

/**
 * A meal of the plan, in the day's log.
 *
 * **A row like the others, with two targets.** The circle answers «sí» in one
 * tap, which is nearly every meal of every day, and takes a bare «sí» back
 * with a second. The rest of the row opens the sheet, where the two rarer
 * answers and the note live — the same door every other row of the log is.
 *
 * **The circle sits where the hour sits on the other rows, because a meal has
 * none.** Its place in the day is the plan's approximate hour and that only
 * orders it; printing it would read as the time the dog ate. `timeSample` is
 * an hour written in the reader's own format, drawn at no height, so this
 * column is exactly as wide as the hour column above and below it and the
 * titles of the whole log stay on one edge.
 *
 * **Two siblings and not a button inside a button.** A pressable nested in a
 * pressable is one control to a screen reader and invalid markup on the web,
 * and which of the two a tap lands on is then the platform's guess.
 */
export function MealEntry({
  toma,
  line,
  timeSample,
  onTick,
  onPress,
}: {
  toma: Toma;
  /** What the row says under its name: see `tomaLine`. */
  line: { says: string | null; note: string | null };
  timeSample: string;
  onTick: () => void;
  onPress: () => void;
}) {
  const status = (toma.mark?.status ?? null) as MealStatus | null;
  const mark = status ? MARKS[status] : null;
  const Glyph = mark?.icon ?? Circle;
  // What is in the bowl, where the other rows say what kind of entry they
  // are; a meal the plan has since lost keeps the log's own mark for a meal.
  const Diet = toma.kind ? MEAL_KIND_ICONS[toma.kind] : UtensilsCrossed;
  const answered = status ? MEAL_STATUS_LABELS[status] : "Sin marcar";

  return (
    <View testID={`home-toma-${toma.slot}`} className="mb-5 flex-row gap-3">
      <Pressable
        testID={`home-toma-check-${toma.slot}`}
        onPress={onTick}
        accessibilityRole="checkbox"
        accessibilityLabel={`${toma.name}, ${answered}`}
        accessibilityHint={
          status
            ? "Tócalo para desmarcarla o corregirla"
            : "Tócalo para confirmar que ha comido"
        }
        accessibilityState={{ checked: status !== null }}
        aria-checked={status !== null}
        style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
        // The negative margins give the target its 48dp without moving the
        // glyph off the hour column's edge or the row off the log's rhythm.
        // **Padded on the right as well as pulled**: on the phone the 48dp
        // minimum was wider than the hour column plus one padding, and the
        // pull then dragged the title 6dp left of every other row's.
        className="-my-3 -mr-3 -ml-3 shrink-0 items-start gap-1 px-3 py-3 active:opacity-70"
      >
        <Text
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no"
          className="text-text-tertiary opacity-0"
          style={{ fontVariant: ["tabular-nums"], height: 0 }}
        >
          {timeSample}
        </Text>
        <Glyph
          size={22}
          strokeWidth={2}
          color={mark?.color ?? colors.textTertiary}
        />
        <Diet size={18} strokeWidth={2} color={colors.textTertiary} />
      </Pressable>
      <Pressable
        testID={`home-toma-row-${toma.slot}`}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[toma.name, line.says, line.note]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint="Ábrela para decir cuánto ha comido o dejar una nota"
        style={{ minHeight: TOUCH_TARGET }}
        className="flex-1 active:opacity-70"
      >
        <Text
          testID={`home-toma-title-${toma.slot}`}
          className="font-semibold text-text-primary"
        >
          {toma.name}
        </Text>
        {line.says ? (
          <Text
            testID={`home-toma-says-${toma.slot}`}
            className="text-text-secondary"
          >
            {line.says}
          </Text>
        ) : null}
        {line.note ? (
          <Markdown
            text={line.note}
            className="text-xs text-text-tertiary"
            compact
          />
        ) : null}
      </Pressable>
    </View>
  );
}
