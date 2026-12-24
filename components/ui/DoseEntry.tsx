import {
  Circle,
  CircleCheck,
  CircleDashed,
  CircleHelp,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { doseLabel, type Dose } from "../../lib/doses";
import { MEAL_UNCONFIRMED } from "../../lib/meals";
import { EVENT_ICONS } from "./eventIcons";
import { Markdown } from "./Markdown";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

/**
 * A dose of a course in the day's log: still to be given, or given on another
 * day. One given on this day is an ordinary entry instead.
 *
 * **`MealEntry`'s two targets and its empty hour column**, for the reasons
 * written there: an hour here would read as the hour it was given.
 *
 * **A press on its way claims neither.** A check drawn before the server has
 * answered would read as given for as long as the request takes to fail, so
 * the circle is broken until it is known.
 */
export function DoseEntry({
  dose,
  state,
  timeSample,
  onTick,
  onPress,
}: {
  dose: Dose;
  /** What the row says beside the name: see `doseState`. */
  state: string | null;
  timeSample: string;
  onTick: () => void;
  onPress: () => void;
}) {
  const label = doseLabel(dose);
  const given = dose.given !== null;
  // How to give it matters only while it is still to be given.
  const note = given ? null : dose.medicineNote;
  const unconfirmed = !given && state !== null;
  const busy = dose.pending === true;
  const Glyph = given
    ? CircleCheck
    : busy
      ? CircleDashed
      : unconfirmed
        ? CircleHelp
        : Circle;
  const answered = given
    ? "dada"
    : unconfirmed
      ? MEAL_UNCONFIRMED.toLowerCase()
      : "sin marcar";
  const key = `${dose.medicineId}-${dose.slot}`;
  const { icon: Pill, tone } = EVENT_ICONS.medication;

  return (
    <View
      testID={`home-dose-${key}`}
      className="mb-5 flex-row items-stretch gap-3"
    >
      <Pressable
        testID={`home-dose-row-${key}`}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[label, state, note].filter(Boolean).join(", ")}
        accessibilityHint={
          given
            ? "Ábrela para corregirla o borrarla"
            : "Ábrela para apuntar a qué hora se la has dado"
        }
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
          <Pill size={20} strokeWidth={2} color={tone} />
        </View>
        <View className="flex-1">
          <Text className="font-semibold text-text-primary">
            {label}
            {state ? (
              <Text
                testID={`home-dose-state-${key}`}
                className="font-normal text-text-secondary"
              >
                {` (${state})`}
              </Text>
            ) : null}
          </Text>
          {note ? (
            <Markdown
              text={note}
              className="text-xs text-text-tertiary"
              compact
            />
          ) : null}
        </View>
      </Pressable>
      <Pressable
        testID={`home-dose-check-${key}`}
        onPress={onTick}
        accessibilityRole="checkbox"
        accessibilityLabel={`${label}, ${answered}`}
        accessibilityHint={
          given
            ? "Tócalo para corregirla o borrarla"
            : "Tócalo para apuntar que se la has dado"
        }
        accessibilityState={{ checked: given, busy }}
        aria-checked={given}
        aria-busy={busy}
        style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
        className="shrink-0 items-end pt-0.5 active:opacity-70"
      >
        <Glyph
          size={24}
          strokeWidth={2}
          color={
            given
              ? colors.accent
              : unconfirmed
                ? colors.textSecondary
                : colors.textTertiary
          }
        />
      </Pressable>
    </View>
  );
}
