import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { colors, TOUCH_TARGET } from "./tokens";

/** A row's action, icon alone: the name is spoken. */
export function IconAction({
  testID,
  icon: Icon,
  label,
  color = colors.accent,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  color?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
      className="items-center justify-center active:opacity-70"
    >
      <Icon size={20} color={color} />
    </Pressable>
  );
}
