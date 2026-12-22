import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

type NavRowProps = {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * A row that goes somewhere: the label on the left, with an optional
 * glyph before it, and a chevron on the right. The glyph is decoration: the
 * label alone names the row.
 *
 * **No accent and no box.** The chevron is what says "this is pressable", so
 * the row can stay quiet — Frost Grey label, muted glyph — instead of
 * competing with the one action a screen invites. A control that navigates
 * rather than acts does not need the colour an action gets.
 *
 * **The 500 the spec asks for is already here, and no class says so.** Two
 * readings of this collided in review — "it comes from `font-sans`" against
 * "nothing carries the weight" — and both are half right: there is no
 * `font-medium` in the class list, and there does not need to be, because
 * `--font-sans` *is* `"Outfit_500Medium"` (see `global.css`) and `Text`
 * applies it to every string in the app. The weight travels in the family
 * name, which is how a `fontFamily` has to carry it on native — the device
 * loads one file per weight and a `font-weight: 500` on top of a named face
 * changes nothing there. So the quiet row is Frost Grey at 500 exactly as
 * §5 of the Perfil spec tabulates it, and the way to make it heavier is
 * `font-semibold`, which names the 600 file rather than a number.
 *
 * Born with only what its one caller uses, the glyph included. A value on the right or a heavier
 * weight arrive with the row that needs them, not before.
 */
export function NavRow({
  label,
  onPress,
  icon: Icon,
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
      <View className="flex-row items-center gap-3">
        {Icon ? <Icon size={20} color={colors.textTertiary} /> : null}
        <Text className="text-base text-text-secondary">{label}</Text>
      </View>
      <ChevronRight size={20} color={colors.textMuted} />
    </Pressable>
  );
}
