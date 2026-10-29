import { ChevronRight } from "lucide-react-native";
import { Pressable } from "react-native";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

type NavRowProps = {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * A row that goes somewhere: the label on the left, a chevron on the right.
 *
 * **No accent and no box.** The chevron is what says "this is pressable", so
 * the row can stay quiet — Frost Grey label, muted glyph — instead of
 * competing with the one action a screen invites. A control that navigates
 * rather than acts does not need the colour an action gets.
 *
 * Born with only what its one caller uses. A value on the right or a heavier
 * weight arrive with the row that needs them, not before.
 */
export function NavRow({
  label,
  onPress,
  accessibilityLabel,
  testID,
}: NavRowProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // A plain object, never a callback: given both a `className` and a
      // callback `style`, native drops the callback and the floor with it.
      style={{ minHeight: TOUCH_TARGET }}
      className="flex-row items-center justify-between active:opacity-70"
    >
      <Text className="text-base text-text-secondary">{label}</Text>
      <ChevronRight size={20} color={colors.textMuted} />
    </Pressable>
  );
}
