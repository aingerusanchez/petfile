import { Check, CircleAlert, type LucideIcon } from "lucide-react-native";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Animated, { ZoomIn, useReducedMotion } from "react-native-reanimated";
import { colors, TOUCH_TARGET } from "./tokens";
import { Text } from "./Text";

export type ButtonVariant = "primary" | "outlined" | "secondary" | "link";

/** How long the check or alert stays up before the button returns to rest. */
const RESULT_HOLD_MS = 1400;

type ButtonProps = {
  label: string;
  /**
   * Return a promise resolving to `true` for success and `false` for failure
   * and the button runs the whole feedback cycle itself: loading, then a check
   * or an alert, then back to rest. A synchronous handler skips the cycle.
   *
   * Throwing is treated as failure, so a handler does not have to catch just
   * to report one.
   */
  onPress: () => void | Promise<boolean>;
  variant?: ButtonVariant;
  /** Leading icon. Ignored while the button is showing a status. */
  icon?: LucideIcon;
  /**
   * Arbitrary leading content, for a mark an icon set cannot supply — the
   * Google "G", for instance. Ignored while the button is showing a status.
   */
  leading?: ReactNode;
  /**
   * What the button says once the action resolved. The icon alone is a signal,
   * not an explanation — a red button with a warning glyph tells the user
   * something is wrong but not what, and the screen's own rule is that an icon
   * is never a reason. The caller knows which failure it was, so it names it.
   */
  successLabel?: string;
  errorLabel?: string;
  /**
   * What the button says *while* it waits, beside the spinner.
   *
   * **Sin esto el estado de carga era el único de los tres sin palabra.** El
   * éxito y el fallo emparejan glifo y frase —por la razón que dice
   * `successLabel` ahí arriba: un icono no es una explicación— y la espera
   * mostraba una ruleta a secas. En `Reintentar` eso eran siete segundos de
   * un botón que ni siquiera decía qué estaba intentando.
   *
   * **Sin valor por defecto, a propósito.** Una palabra genérica aparecería
   * de golpe en todos los botones asíncronos de la app sin que nadie la
   * hubiera elegido, y la palabra correcta la sabe quien llama: «Guardando…»
   * y «Reconectando…» no son intercambiables. Un botón que no la pasa se
   * queda como estaba.
   */
  loadingLabel?: string;
  /**
   * What a screen reader announces, when the visible label is written in the
   * app's voice rather than as an action.
   *
   * "¡Vamos, Loki!" tells a tutor looking at the screen exactly what will
   * happen, because the form above it is the context. Read out on its own it
   * is an exclamation, not a control: the accessible name has to say
   * "Registrar mascota". Defaults to `label`, so a button whose text is
   * already literal needs nothing.
   */
  accessibilityLabel?: string;
  /**
   * Red instead of the accent, for an action that destroys something.
   *
   * A tone rather than a variant, because it composes with every shape: the
   * link that opens a delete confirmation, the outlined full-width button that
   * carries it, and the filled button inside the dialog are the same colour
   * decision at three weights. Dressing a destructive action in
   * Ice Blue Glacial is the opposite of what that colour means — it says "this
   * is the one thing to do here" — and the confirmation dialog had exactly
   * that button until this existed.
   */
  tone?: "default" | "danger";
  /**
   * The link without the weight, for the answer that does not take the focus
   * in a pair. Says nothing to the other variants.
   */
  quiet?: boolean;
  disabled?: boolean;
  testID?: string;
};

type Status = "idle" | "loading" | "success" | "error";

/**
 * The app's action button, in three weights, and the owner of async feedback.
 *
 * **Why the button owns the cycle.** Every screen that fires an async action
 * needs the same four things: a visible loading state, a lock against a second
 * press, a result the user can see, and a return to rest. Left to each screen
 * they drift — this app already had two primary buttons disagreeing about the
 * busy state, one swapping in a spinner and the other in the word
 * "Guardando...". Owning the cycle here makes duplicate submissions
 * structurally impossible rather than a thing each caller remembers.
 *
 * **The press lock covers the result phase too**, not just the request. A
 * button that re-arms the instant a promise resolves invites the second tap
 * that was already on its way.
 *
 * Motion honours the system "remove animations" setting via
 * `useReducedMotion()`: the status icon still appears, it just does not zoom.
 */
export function Button({
  label,
  onPress,
  variant = "secondary",
  icon: Icon,
  leading,
  successLabel = "¡Listo!",
  errorLabel = "Algo no ha salido bien",
  loadingLabel,
  accessibilityLabel,
  tone = "default",
  quiet = false,
  disabled = false,
  testID,
}: ButtonProps) {
  const [status, setStatus] = useState<Status>("idle");
  const reduceMotion = useReducedMotion();
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const handlePress = useCallback(() => {
    // Locked for the whole cycle, result phase included.
    if (status !== "idle") return;

    const result = onPress();
    if (!(result instanceof Promise)) return;

    setStatus("loading");
    result
      .then((ok) => {
        if (!alive.current) return;
        setStatus(ok ? "success" : "error");
        timer.current = setTimeout(() => {
          if (alive.current) setStatus("idle");
        }, RESULT_HOLD_MS);
      })
      .catch(() => {
        if (!alive.current) return;
        setStatus("error");
        timer.current = setTimeout(() => {
          if (alive.current) setStatus("idle");
        }, RESULT_HOLD_MS);
      });
  }, [onPress, status]);

  const isLink = variant === "link";
  // `outlined` is a primary-weight action that is not ours to claim: full
  // width and a legible label, but no accent fill, because the accent means
  // "this is the one thing to do here" *in this app*. Federated sign-in is the
  // third party's affordance, and dressing it in our accent makes it look like
  // a Petfile button that happens to mention them.
  const isOutlined = variant === "outlined";
  const locked = status !== "idle";
  const inert = disabled || locked;

  // A disabled primary loses the accent instead of fading it. `opacity-50`
  // over the accent fill put its own label at 2.21:1 — unreadable — and a
  // half-transparent accent still reads as "the one thing to do here". A
  // surface fill says the action is not available; the label steps down to
  // `text-tertiary`, which measures 6.64:1 on that fill.
  const danger = tone === "danger";
  const fill =
    status === "error"
      ? "bg-error"
      : variant === "primary"
        ? disabled
          ? // A hairline with the fill, because the fill alone is not always a
            // shape: inside the delete dialog the panel is Fjord Slate too, and
            // a disabled `bg-surface` button on it vanished into the panel — the
            // confirm control read as a line of grey text rather than as a
            // button waiting for the name.
            "border border-border-default bg-surface"
          : danger
            ? "bg-error"
            : "bg-accent-focus"
        : "";

  // The 48dp floor is a literal in `style`, not `min-h-12`: that class is 3rem,
  // and native resolves 1rem to 14, so it was quietly holding the hit area at
  // 42dp while reading as 48 here. See TOUCH_TARGET in tokens.ts.
  //
  // **And the floor is both axes.** Only the height was held here, so a short
  // label made a target as narrow as its word: measured on the device, the
  // `No` that declines deleting an entry was **16,6 dp wide** beside a
  // `Sí, bórralo` of 59 — the destructive option three and a half times the
  // size of the safe one, seventeen dp apart. The calendar's `Hoy` had
  // already taught this (47,4 dp wide at `text-xs`) and the lesson was fixed
  // where it was found instead of here, which is why it came back somewhere
  // else. A width that the label already exceeds is untouched by this.
  const shape = isLink
    ? // `justify-center` solo hace algo cuando el `minWidth` de abajo supera
      // a la etiqueta, que es justo el caso que existe para arreglar: sin
      // él, los píxeles que el suelo añade se quedan todos a un lado del
      // texto. Medido en el teléfono con el `No` de borrar una entrada —
      // 102 px nuevos, los 102 entre las dos opciones, y la pareja dejó de
      // leerse como dos respuestas a una pregunta.
      "flex-row items-center justify-center gap-2 self-start py-3"
    : variant === "primary"
      ? // `px-4` is the room a shrunk label needs: without it the ellipsis
        // lands on the border instead of short of it.
        `flex-row items-center justify-center gap-2 rounded-xl px-4 py-4 ${fill}`
      : isOutlined
        ? `flex-row items-center justify-center gap-3 rounded-xl border px-4 py-4 ${danger ? "border-error" : "border-border-strong"} ${status === "error" ? fill : ""}`
        : "flex-row items-center justify-center gap-2 rounded-xl border border-border-strong px-6 py-3";

  // On both the accent fill and the error fill the readable colour is the dark
  // navy, not the light text: #0B1120 measures 14.88:1 on Ice Blue Glacial and
  // 5.00:1 on Error Red, while #F1F5F9 on Error Red is 3.44:1 and fails AA.
  const onFill = (variant === "primary" && !disabled) || status === "error";
  // **`shrink` is what makes `numberOfLines` mean anything.** `flexShrink` is
  // 0 by default in React Native, so a label wider than its button does not
  // get ellipsized — it walks straight out of the Pressable and past the
  // border. Seen on the device with a 30-character pet name: the red outline
  // of «Borrar la ficha de …» ended halfway through the word. The separator
  // stays outside the quotes; see `class-strings.test.ts`.
  const labelClass = `shrink ${
    disabled
      ? "text-text-tertiary"
      : isLink
        ? quiet
          ? danger
            ? "text-error"
            : "text-text-secondary"
          : danger
            ? "font-semibold text-error"
            : "font-semibold text-accent"
        : onFill
          ? "font-semibold text-on-accent"
          : isOutlined
            ? danger
              ? "font-semibold text-error"
              : "font-semibold text-text-primary"
            : "text-text-secondary"
  }`;
  const iconColor =
    (isLink || isOutlined) && danger && !onFill
      ? colors.error
      : isLink && !quiet
        ? colors.accent
        : onFill
          ? colors.onAccent
          : colors.textSecondary;

  // The visible label changes with the phase, so the accessible name follows
  // it: a button reading "¡Ya estáis dentro!" that still announces "Registrar
  // mascota" describes a control that is no longer there. The result labels
  // are the caller's own words and already state the outcome, so they are
  // spoken as they are — the toast carries the detail.
  const restingName = accessibilityLabel ?? label;
  const spokenName =
    status === "success"
      ? successLabel
      : status === "error"
        ? errorLabel
        : status === "loading" && loadingLabel
          ? loadingLabel
          : restingName;

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={inert}
      accessibilityRole="button"
      accessibilityLabel={spokenName}
      accessibilityState={{ disabled: inert, busy: status === "loading" }}
      // See Checkbox: the web renders the role and drops the state.
      aria-disabled={inert}
      aria-busy={status === "loading"}
      style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
      className={`${shape} active:opacity-70`}
    >
      {status === "loading" ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator
            testID={testID ? `${testID}-loading` : undefined}
            color={iconColor}
          />
          {loadingLabel ? (
            <Text numberOfLines={1} className={labelClass}>
              {loadingLabel}
            </Text>
          ) : null}
        </View>
      ) : status === "success" ? (
        <Animated.View
          testID={testID ? `${testID}-success` : undefined}
          entering={reduceMotion ? undefined : ZoomIn.duration(220)}
          className="flex-row items-center gap-2"
        >
          <Check size={20} strokeWidth={3} color={iconColor} />
          <Text numberOfLines={1} className={labelClass}>
            {successLabel}
          </Text>
        </Animated.View>
      ) : status === "error" ? (
        <Animated.View
          testID={testID ? `${testID}-error` : undefined}
          entering={reduceMotion ? undefined : ZoomIn.duration(220)}
          className="flex-row items-center gap-2"
        >
          <CircleAlert size={20} strokeWidth={2.5} color={iconColor} />
          <Text numberOfLines={1} className={labelClass}>
            {errorLabel}
          </Text>
        </Animated.View>
      ) : (
        <>
          {leading}
          {Icon ? <Icon size={16} strokeWidth={2.5} color={iconColor} /> : null}
          <Text numberOfLines={1} className={labelClass}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}
