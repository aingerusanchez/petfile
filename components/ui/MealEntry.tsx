import {
  Circle,
  CircleCheck,
  CircleHelp,
  CircleMinus,
  CircleSlash,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import {
  MEAL_STATUS_LABELS,
  MEAL_UNCONFIRMED,
  rationLines,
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
 * **No alarm colour in any of them.** Red is an incident and amber is
 * medication, in the log and on the calendar alike, and a meal marks neither:
 * a red circle here would be a red the month's view has no dot for. So the
 * three answers are told apart by shape and by brightness. A confirmed meal
 * takes the accent the met goal wears, which is the app's one way of saying
 * «done»; the other two are as bright as text, because somebody said them.
 */
const MARKS: Record<MealStatus, { icon: LucideIcon; color: string }> = {
  eaten: { icon: CircleCheck, color: colors.accent },
  partial: { icon: CircleMinus, color: colors.textPrimary },
  skipped: { icon: CircleSlash, color: colors.textPrimary },
};

/**
 * A meal of the plan, in the day's log.
 *
 * **A row like the others, with two targets.** The row opens the sheet, the
 * door every other row of the log is. The circle at its right end answers
 * «sí» in one tap, which is nearly every meal of every day, and takes a bare
 * «sí» back with a second.
 *
 * **The circle is on the right, where a walk carries what it left behind.**
 * It started under the row's left edge with the diet's icon beneath it, and
 * two glyphs stacked in one narrow column read as one odd mark — and put the
 * one-tap target a finger's width from the title that opens the sheet. On the
 * right it has a column to itself, lines up with the stool marks, and leaves
 * the left for what every other row puts there: what kind of entry this is.
 *
 * **The left column has no hour, because a meal has none.** Its place in the
 * day is the plan's approximate hour and that only orders it; printing it
 * would read as the time the dog ate. `timeSample` is an hour written in the
 * reader's own format, drawn at no height, so this column is exactly as wide
 * as the hour column above and below it and the titles of the whole log stay
 * on one edge.
 *
 * **Two siblings and not a button inside a button.** A pressable nested in a
 * pressable is one control to a screen reader and invalid markup on the web,
 * and which of the two a tap lands on is then the platform's guess. The
 * circle's target is all inside the row's own box, with no negative margin:
 * what Android does with a touch outside a parent's bounds is not something
 * to build the primary action on.
 */
export function MealEntry({
  toma,
  line,
  timeSample,
  onTick,
  onPress,
}: {
  toma: Toma;
  /** What the row says: see `tomaLine`. */
  line: {
    state: string | null;
    unconfirmed: boolean;
    ration: string | null;
    note: string | null;
  };
  timeSample: string;
  onTick: () => void;
  onPress: () => void;
}) {
  const status = (toma.mark?.status ?? null) as MealStatus | null;
  const mark = status ? MARKS[status] : null;
  // Unanswered, a meal is an empty circle until its hour has passed and a
  // question from then on: «¿ha comido?» is what the circle is asking.
  const Glyph = mark?.icon ?? (line.unconfirmed ? CircleHelp : Circle);
  const answered = status
    ? MEAL_STATUS_LABELS[status]
    : line.unconfirmed
      ? MEAL_UNCONFIRMED
      : "Sin marcar";
  // What is in the bowl, where the other rows say what kind of entry they
  // are; a meal the plan has since lost keeps the log's own mark for a meal.
  const Diet = toma.kind ? MEAL_KIND_ICONS[toma.kind] : UtensilsCrossed;

  return (
    <View
      testID={`home-toma-${toma.slot}`}
      className="mb-5 flex-row items-stretch gap-3"
    >
      <Pressable
        testID={`home-toma-row-${toma.slot}`}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[toma.name, line.state, line.ration, line.note]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint="Ábrela para decir cuánto ha comido o dejar una nota"
        style={{ minHeight: TOUCH_TARGET }}
        className="flex-1 flex-row items-start gap-3 active:opacity-70"
      >
        <View className="shrink-0 items-start">
          <Text
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no"
            className="text-text-tertiary opacity-0"
            style={{ fontVariant: ["tabular-nums"], height: 0 }}
          >
            {timeSample}
          </Text>
          <Diet size={20} strokeWidth={2} color={colors.textTertiary} />
        </View>
        <View className="flex-1">
          <Text
            testID={`home-toma-title-${toma.slot}`}
            className="font-semibold text-text-primary"
          >
            {toma.name}
            {line.state ? (
              <Text
                testID={`home-toma-state-${toma.slot}`}
                className="font-normal text-text-secondary"
              >
                {` (${line.state})`}
              </Text>
            ) : null}
          </Text>
          {line.ration ? (
            <Text
              testID={`home-toma-says-${toma.slot}`}
              className="text-text-secondary"
            >
              {/* One food a line: a mixed ration broke mid-name otherwise. */}
              {rationLines(line.ration).join("\n")}
            </Text>
          ) : null}
          {line.note ? (
            <Markdown
              text={line.note}
              className="text-xs text-text-tertiary"
              compact
            />
          ) : null}
        </View>
      </Pressable>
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
        accessibilityState={{
          checked: status !== null,
          busy: toma.pending === true,
        }}
        aria-checked={status !== null}
        // The press is drawn at once and answered a moment later; until then
        // a second one is not taken, and this is how that is said.
        aria-busy={toma.pending === true}
        style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
        // Top right, like the stool marks of a walk: the glyph's edge is the
        // row's edge, and the rest of the 48dp is to its left and below.
        className="shrink-0 items-end pt-0.5 active:opacity-70"
      >
        <Glyph
          size={24}
          strokeWidth={2}
          color={
            mark?.color ??
            (line.unconfirmed ? colors.textSecondary : colors.textTertiary)
          }
        />
      </Pressable>
    </View>
  );
}
