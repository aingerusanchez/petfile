import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Avatar } from "./Avatar";

/** Where a portrait is on screen, in window coordinates. */
export type FlightRect = { x: number; y: number; size: number };

/**
 * How long the portrait takes to cross.
 *
 * Short enough that it never stands between a tap and the answer, long
 * enough to be a path rather than a jump — the distinction the goal bar's
 * ground wipe was rebuilt around, where 710ms of travel read as a journey
 * and the same change applied at once read as nothing having happened.
 * This crosses a tenth of the distance that one does, hence the smaller
 * number.
 */
export const FLIGHT_MS = 260;

type AvatarFlightProps = {
  from: FlightRect;
  to: FlightRect;
  uri: string | null;
  name: string;
  onDone: () => void;
};

/**
 * One portrait travelling from where it was tapped to where it lands.
 *
 * **Why this exists at all.** Switching dogs changes every value on the page
 * at once and faster than it can be read, so the screen answers a tap with
 * what looks like nothing happening. The cure is not to slow the answer
 * down — a simulated wait says "loading", which is the one thing this
 * screen does not make anybody do — but to make the change legible: the
 * face that was tapped becomes the portrait, visibly, so the swap explains
 * itself.
 *
 * **It is drawn at the destination and transformed backwards.** React Native
 * scales a view about its own centre, so a copy positioned at the source and
 * grown toward the target drifts; sizing it to the target and walking the
 * transform back to the source keeps both ends exact. The arithmetic is in
 * `style` below.
 *
 * **It never carries the camera badge**, because it takes no `onPress`: a
 * portrait in flight is not a control, and the badge belongs to the one that
 * lands.
 */
export function AvatarFlight({
  from,
  to,
  uri,
  name,
  onDone,
}: AvatarFlightProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(
      1,
      // Out-cubic: most of the distance early, settling at the end. A
      // portrait that decelerates into its frame reads as arriving; a linear
      // one reads as being dragged.
      { duration: FLIGHT_MS, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(onDone)();
      },
    );
  }, [progress, onDone]);

  const style = useAnimatedStyle(() => {
    // The offset that puts the destination-sized box's centre on the
    // source's centre, walked to zero as the flight completes.
    const dx = from.x + from.size / 2 - (to.x + to.size / 2);
    const dy = from.y + from.size / 2 - (to.y + to.size / 2);
    const shrink = from.size / to.size;
    const t = progress.value;

    return {
      transform: [
        { translateX: dx * (1 - t) },
        { translateY: dy * (1 - t) },
        { scale: shrink + (1 - shrink) * t },
      ],
    };
  });

  return (
    <Animated.View
      testID="avatar-flight"
      style={[
        {
          position: "absolute",
          left: to.x,
          top: to.y,
          width: to.size,
          height: to.size,
        },
        style,
      ]}
    >
      <Avatar uri={uri} name={name} size={to.size} />
    </Animated.View>
  );
}

/**
 * The full-screen layer the flight is drawn on.
 *
 * `pointerEvents: "none"` throughout, like the celebration's: nothing here
 * is a control, and a layer over the whole page that took taps would make
 * the strip unusable for the quarter-second it exists.
 */
export const flightLayer = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: "none",
  },
}).fill;
