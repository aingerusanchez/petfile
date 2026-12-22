import type { ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "./keyboard";
import { spacing } from "./tokens";

type SheetProps = {
  children: ReactNode;
  /** Called by the scrim, and by Android's system Back. */
  onClose: () => void;
  /**
   * Which edge the panel is attached to. Bottom by default.
   *
   * **`"top"` is for a panel that comes from the header rather than the
   * thumb** — the diary's calendar drops from the date it replaces and goes
   * back up into it. It takes the status-bar inset instead of the keyboard's,
   * because nothing anchored to the top is ever covered by a keyboard.
   */
  anchor?: "bottom" | "top";
  /** Border colour override, for a sheet that carries a consequence. */
  className?: string;
  testID?: string;
  /** testID for the scrim, where a spec wants to dismiss by tapping away. */
  scrimTestID?: string;
};

/**
 * The bottom sheet every modal surface in the app is made of.
 *
 * **It exists because of the keyboard.** Under Android edge-to-edge the window
 * is not resized when the keyboard opens, and a `Modal` sits outside the tree
 * `Screen` pads — so a bottom-anchored panel stayed exactly where it was and
 * the keyboard covered it. Measured on device: with the keyboard up, the walk
 * sheet showed its title and the two field labels, and **the fields, the
 * steppers, the note and Guardar were all behind the keyboard**, unreachable.
 * Every sheet in the app had it, including the one that asks the tutor to type
 * their dog's name before deleting his file.
 *
 * So the panel takes the keyboard as a bottom inset, exactly as `Screen` does
 * with the page. This is the second place window insets are consumed, and the
 * reason is the same one that put them in `Screen`: it should be one decision,
 * not four.
 *
 * **Four ways out**, the contract the date picker set: the scrim, Android's
 * Back, whatever the caller puts in the footer, and — where there is one — the
 * X. Nothing here commits anything.
 *
 * **And it scrolls, because a panel that grows has nowhere to grow to.** The
 * treatment form gained one row of chips and the whole sheet slid off the top
 * of the phone: the title ended up under the system clock and the scrim was
 * gone, so the thing no longer read as a sheet at all — and there was no way
 * back to the content above. Measured on device. The panel is now capped at
 * the window minus the status bar and a strip of scrim, and its content
 * scrolls inside that; a sheet shorter than the cap is unchanged, because a
 * `ScrollView` takes the height of what is in it until there is more.
 *
 * **With the keyboard up it goes higher, and keeps its margin over the keys.**
 * Android's keyboard height leaves out the navigation bar, so that bar ate the
 * panel's bottom padding, while the cap gave the same 20dp away again at the
 * top. Measured on the meal's sheet: Guardar was cut 10dp short.
 */
export function Sheet({
  children,
  onClose,
  anchor = "bottom",
  className = "border-border-default",
  testID,
  scrimTestID,
}: SheetProps) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const fromTop = anchor === "top";
  const typing = !fromTop && keyboard > 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      {/* **The scrim is a sibling of the panel, not its parent.** It used to
          wrap it, which was tidy until the scrim gained the accessible name it
          needed: a `Pressable` with a button role renders as a real `<button>`
          on the web, and every control in the panel became a button inside a
          button — "cannot be a descendant of", once per sheet, in the console.
          Laid side by side the nesting cannot happen, the panel needs no
          `stopPropagation` to survive a tap, and the scrim keeps the name that
          made it one of the four documented ways out. */}
      <View className={`flex-1 ${fromTop ? "justify-start" : "justify-end"}`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          testID={scrimTestID}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
          className="bg-base/80"
        />
        <View
          testID={testID}
          // **The cap lives on the panel and the scroll lives inside it.**
          // Putting the `className` on the `ScrollView` looked right in the
          // browser and arrived on the device with no fill, no border, no
          // radius and no side padding — the form floated edge to edge over
          // the list behind it. A `ScrollView`'s own box ignores padding and
          // does not take the styling this panel is made of, so the panel
          // stays a `View` and only the overflow is delegated.
          style={{
            maxHeight:
              height -
              insets.top -
              (typing
                ? spacing.sm
                : spacing.lg + (fromTop ? 0 : insets.bottom)),
            ...(fromTop
              ? {
                  paddingTop: spacing.md + insets.top,
                  paddingBottom: spacing.md,
                }
              : {
                  paddingBottom: spacing.md + insets.bottom + keyboard,
                }),
          }}
          // `rounded-xl` on all four corners for both anchors: the pair
          // against the screen edge is off-screen either way, and it keeps
          // this off the untested `rounded-t-*` path.
          className={`rounded-xl border bg-surface px-5 ${fromTop ? "" : "pt-5"} ${className}`}
        >
          <ScrollView
            bounces={false}
            overScrollMode="never"
            // A tap on a field while another field's keyboard is up should
            // land on the field, not be eaten dismissing the keyboard.
            keyboardShouldPersistTaps="handled"
            // Nothing to scroll is nothing to show: a sheet shorter than the
            // cap is laid out exactly as it was before this existed.
            contentContainerStyle={{ flexGrow: 0 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
