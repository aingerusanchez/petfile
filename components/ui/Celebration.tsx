import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import {
  confettiColour,
  confettiShape,
  type ConfettiShape,
} from "../../lib/celebrated";
import { colors } from "./tokens";

const PIECES = 44;
const FALL_MS = 2200;
const STAGGER_MS = 700;

/**
 * The celebration palette.
 *
 * **This is the one place a Nordic Ice colour appears as decoration**, and it
 * is a deliberate, narrow exception to The One Accent Rule rather than an
 * oversight: every colour in this system is role-scoped to something
 * interactive, so any confetti would break some rule. What licenses the
 * exception is that it passes: decoration in a moment, never decoration
 * sitting on a screen. Error Red is left out — a celebration does not throw
 * warnings.
 */
const CONFETTI = [
  colors.accent,
  // **Aurora Boreal is in here because this is what it is for.** This mix
  // falls on a registration and on a birthday; the day that doubles the goal
  // brings its own `tones`.
  colors.accentFocus,
  colors.success,
  colors.textPrimary,
];

/** Deterministic per-piece variation: stable across renders, no Math.random. */
function vary(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function Piece({
  index,
  width,
  height,
  tones,
}: {
  index: number;
  width: number;
  height: number;
  /** The colours this fall is made of, or null for the default palette. */
  tones: readonly string[] | null;
}) {
  const progress = useSharedValue(0);

  const startX = vary(index, 1) * width;
  const delay = vary(index, 2) * STAGGER_MS;
  const drift = (vary(index, 3) - 0.5) * 90;
  const spin = 180 + vary(index, 4) * 540;
  const color = confettiColour(index, tones ?? CONFETTI);
  const shape = confettiShape(index);
  const cut = shape !== "square" && shape !== "circle";
  // **A silhouette is drawn larger than a scrap of paper**, because at the
  // paper's 6 to 12 px a bone is a smudge: it takes about 16 before the two
  // knuckles separate from the shaft while it tumbles.
  const size = cut ? 15 + vary(index, 5) * 6 : 6 + vary(index, 5) * 6;

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: FALL_MS, easing: Easing.in(Easing.quad) }),
    );
  }, [delay, progress]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: progress.value * (height + 60) },
      { translateX: Math.sin(progress.value * Math.PI * 3) * drift },
      { rotate: `${progress.value * spin}deg` },
    ],
    // Fade only over the last fifth of the fall, so pieces do not wash out
    // while they are still the thing being looked at.
    opacity: progress.value > 0.8 ? (1 - progress.value) / 0.2 : 1,
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: -40,
          left: startX,
          width: size,
          height: shape === "square" ? size * 1.6 : size,
          borderRadius: shape === "circle" ? size / 2 : 1,
          backgroundColor: cut ? undefined : color,
        },
        style,
      ]}
    >
      {cut ? <Silhouette shape={shape} size={size} color={color} /> : null}
    </Animated.View>
  );
}

/**
 * The four pieces that are the animal's: flat, one colour, no outline.
 *
 * **Filled shapes and nothing finer.** Each is seen for two seconds, the size
 * of a fingernail and turning, so anything that depends on a line — a collar,
 * a bowl, the dog himself — arrives as a blot. These four survive it. The
 * ball's seam is the one stroke, and it is drawn in the page's own colour so
 * it reads as a cut in the piece rather than as a second colour on it.
 */
function Silhouette({
  shape,
  size,
  color,
}: {
  shape: ConfettiShape;
  size: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {shape === "bone" ? (
        <>
          <Circle cx={5} cy={8.6} r={3.6} fill={color} />
          <Circle cx={5} cy={15.4} r={3.6} fill={color} />
          <Circle cx={19} cy={8.6} r={3.6} fill={color} />
          <Circle cx={19} cy={15.4} r={3.6} fill={color} />
          <Rect x={5} y={9.2} width={14} height={5.6} fill={color} />
        </>
      ) : null}
      {shape === "paw" ? (
        <>
          <Ellipse cx={12} cy={16} rx={6} ry={4.8} fill={color} />
          <Circle cx={4.6} cy={10.4} r={2.5} fill={color} />
          <Circle cx={9.2} cy={5.6} r={2.6} fill={color} />
          <Circle cx={14.8} cy={5.6} r={2.6} fill={color} />
          <Circle cx={19.4} cy={10.4} r={2.5} fill={color} />
        </>
      ) : null}
      {shape === "biscuit" ? (
        // A round biscuit with a bite out of the corner: the bite is what
        // tells it from the plain circles falling beside it.
        <Path
          d="M12 2a10 10 0 1 0 10 10 4.5 4.5 0 0 1-5.5-5.5A4.5 4.5 0 0 1 12 2Z"
          fill={color}
        />
      ) : null}
      {shape === "ball" ? (
        <>
          <Circle cx={12} cy={12} r={10} fill={color} />
          <Path
            d="M4.6 5.4a10.5 10.5 0 0 1 0 13.2M19.4 5.4a10.5 10.5 0 0 0 0 13.2"
            stroke={colors.base}
            strokeWidth={1.8}
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : null}
    </Svg>
  );
}

/**
 * A one-shot confetti fall, hosted above the navigator.
 *
 * **It degrades to nothing, not to a broken half-animation.** Under the system
 * "remove animations" setting this renders `null`: confetti has no
 * informational content, so there is nothing to preserve when motion is off —
 * unlike the button's status icon, which still appears and merely stops
 * zooming. That distinction is the rule: motion may enhance a state change,
 * never be the only thing communicating it.
 *
 * `pointerEvents: "none"` throughout, so it never intercepts a tap on whatever
 * screen it is falling over.
 */
export function Celebration({
  tones = null,
  onDone,
}: {
  /**
   * The colours of this fall, or null for the palette above.
   *
   * **A fall of its own is for a moment that already has colours.** The day
   * that doubles the goal has earned two of them — the Aqua of the goal and
   * the Aurora Boreal of doubling it — and since the goal alone throws
   * nothing, this is the only place the pair is ever celebrated. It was one
   * violet until a tutor watched it fall and asked where the other half of
   * the day had gone. The birthday keeps the palette: it is not a tier.
   */
  tones?: readonly string[] | null;
  onDone: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      onDone();
      return;
    }
    const timer = setTimeout(onDone, FALL_MS + STAGGER_MS + 200);
    return () => clearTimeout(timer);
  }, [reduceMotion, onDone]);

  if (reduceMotion) return null;

  return (
    <View
      testID="celebration"
      // Decoration, and it says nothing a screen reader needs: the toast
      // announces the outcome. Hidden from the accessibility tree on both
      // platforms so 44 pieces of confetti cannot become 44 nodes to walk.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: "hidden",
        // In the style, not as a prop: the prop form is deprecated and warns
        // on every render.
        pointerEvents: "none",
      }}
    >
      {Array.from({ length: PIECES }, (_, i) => (
        <Piece key={i} index={i} width={width} height={height} tones={tones} />
      ))}
    </View>
  );
}
