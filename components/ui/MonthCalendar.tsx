import { Cake, Syringe } from "lucide-react-native";
import { useCallback, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import DateTimePicker from "react-native-ui-datepicker";
import { birthdayOn } from "../../lib/dates";
import { dayKey, type MedicationState } from "../../lib/events";
import { barProgress, barStateAt } from "../../lib/goalbar";
import { NORDIC_ICE } from "./calendar";
import { CALENDAR_ARROWS } from "./calendarArrows";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

/**
 * The floor for the box around a day's number, in dp.
 *
 * Round, so the radius is half of it: the One Radius Rule governs corners, and
 * a circle has none. Grown by its own padding when the text is larger, which
 * is why it is a minimum rather than a size.
 */
const DAY_CHIP = 28;

/**
 * How far the day numbers are allowed to scale with the system font size.
 *
 * The library lays the month out on a fixed row height, so past a point the
 * numbers stop fitting the grid however this component draws them — capping is
 * the honest answer rather than clipping. 1.5 was measured on the device as
 * the last scale where a two-digit number still fits comfortably.
 */
const DAY_MAX_SCALE = 1.5;

/**
 * The strip under each day's number: the goal bar, and the room it takes.
 *
 * **It is reserved on every cell, met or not.** The library centres a cell's
 * content in a fixed row height, so a taller cell does not push the grid
 * around — it shifts its own number up by the difference, which reads as one
 * number sitting crooked in its row. A constant slot costs nothing.
 */
const BAR = 4;
const BAR_GAP = 2;

/**
 * The height the month is given, and the only lever that reaches a day cell.
 *
 * **A calendar with a custom `Day` cannot be sized from the outside.** The
 * library applies `classNames.day` — where `calendar.ts` writes its
 * `min-h-[48px]` — only in its default branch; the `components.Day` branch
 * gets a `style` alone, the same drop that costs us `selected` and `today`.
 * Nor can the cell be grown from the inside: its `Pressable` is `flex: 1`
 * inside a parent whose height is a minimum, so content never pushes it.
 * Both were tried on the device and both left 30 targets at 42.5dp.
 *
 * What does reach it is the library's own arithmetic:
 * `dayCell.minHeight = (containerHeight - 25) / 6`, less the cell's `p-0.5`
 * (1.75dp a side on native) to get the pressable itself. The default 300
 * yields 42.3dp — measured, and 5.7 under Android's floor. 340 yields 49.
 */
const CONTAINER_HEIGHT = 340;

/**
 * The birthday's cake, behind the number rather than beside it.
 *
 * **It was a 10dp glyph sharing the strip, and it was too quiet for the one
 * day a year it marks.** As a watermark it can be three times the size and
 * still take nothing from the number: Steel Frost measures 1.65:1 against the
 * panel, which is a texture rather than a mark, and 9.45:1 below Snow White,
 * which is the number sitting clearly on top of it.
 *
 * Centred on the chip and not on the cell — `bottom: BAR + BAR_GAP` takes the
 * strip out of the reckoning, or the cake would sit 3dp low under its own
 * number.
 *
 * **32dp, which is wider than the chip it sits behind — on purpose.** It was
 * 22 for a while, sized to clear today's 28dp ring, and at that size nobody
 * could tell it was a cake: a 22dp glyph of candles, icing and a plate is
 * three details in the space of a digit. Growing it puts it across the ring,
 * which is exactly what made 30 unreadable the first time — two concentric
 * grey circles cutting through each other. **So the ring changed colour
 * instead of the cake changing size.** Ice Blue Glacial against the cake's
 * Steel Frost separates them by hue, and a crossing is then two shapes rather
 * than a scribble. Centred in a 48×46dp box it spans 8 to 40 across, and the
 * corner marks reach 12 in from the left, over the glyph's own padding.
 */
const CAKE = 32;

/**
 * The vaccine's syringe, in the same slot as the cake.
 *
 * Smaller than the cake at 26: a syringe is a long diagonal and at 32 its
 * barrel runs straight under the day's number, where the cake's mass sits
 * below it. Measured against the same Steel Frost, which reads as a texture
 * rather than as a mark.
 */
const VACCINE = 26;

/**
 * What one day carries, from `summariseMonth` in `lib/events.ts`.
 *
 * `medication` counts a Medicación entry, a course's doses **and a treatment
 * from Salud**: to a cell they are the same fact, and one mark has one meaning.
 */
export type CalendarMark = {
  walkedMinutes: number;
  hasIncident: boolean;
  medication: MedicationState | null;
  hasIllness: boolean;
  /** False on a day here only for its pending doses. */
  logged: boolean;
};

const MEDICATION_SAID: Record<MedicationState, string> = {
  none: "sin dar la medicación",
  partial: "medicación a medias",
  full: "con medicación dada",
};

type MonthCalendarProps = {
  /** Keyed `YYYY-MM-DD`. A day absent from the map has nothing logged. */
  marks: Map<string, CalendarMark>;
  /**
   * The days a vaccine touches, given or due.
   *
   * **The watermark is for vaccines and nothing else from Salud.** A mark
   * earns a watermark by being the exception: after the first four months a
   * vaccine is about annual, which is the birthday's own frequency.
   *
   * **A vaccine wears both**, because every treatment also reaches the grid
   * through `marks`, folded into the medication ring. That is not a
   * collision: a watermark is the day's ground — what the date *is* — and a
   * corner mark is something somebody logged, which is the same two registers
   * the birthday cake already layers with. The ring says "something medical
   * happened here" with no exception to remember, and the syringe says which.
   */
  vaccines?: Map<string, "given" | "due">;
  /** The current daily target, for the bar. Null hides it entirely. */
  goalMinutes: number | null;
  /** Selected day. */
  value: Date;
  /** Latest selectable day — today, on this surface. */
  maxDate: Date;
  onSelect: (day: Date) => void;
  /** Set when the marks could not be read, so the grid can stop pretending. */
  error?: string | null;
  /**
   * The animal's birth date, ISO. Marked with a cake — including the 1st of
   * the month when the date is approximate, which is the convention the tutor
   * opted into rather than a day the app invented.
   */
  birthDate?: string | null;
  /** Jumps back to today and closes. */
  onToday: () => void;
  testID?: string;
};

/**
 * The local `YYYY-MM-DD` a library day falls on.
 *
 * **`day.date` is an instant, not a date.** It arrives as
 * `"2026-08-31T22:00:00.000Z"` for the 1st of September — Madrid is UTC+2, so
 * local midnight is the previous day in UTC. Slicing the first ten characters
 * looked safe and was wrong by a day for every timezone east of Greenwich,
 * which is the kind of thing that marks the wrong cell and nothing complains.
 * It has to go through local getters.
 */
function keyOf(date: string): string {
  const at = new Date(date);
  return Number.isNaN(at.getTime()) ? "" : dayKey(at);
}

/**
 * A month of days, each saying what happened on it.
 *
 * **Hue is reserved for what is rare.** Measured against the household's own
 * pattern — roughly one incident and one medication a month against eleven
 * days short of the goal and eighteen that met it — the two common states are
 * the background texture of a month and the two rare ones are events. So the
 * everyday states differ in **weight**, not colour, and any hue at all means
 * something happened:
 *
 * | | mark | colour |
 * |---|---|---|
 * | Met the goal | a bar under the number | Aqua Glaciar |
 * | Doubled it | the same bar | Aurora Boreal |
 * | Fell short | the number, no bar | `text-primary` |
 * | Nothing logged | the number, dimmed | `text-muted` |
 * | Medication | a ring: empty, half or filled by what was given | Warning Amber |
 * | Incident | a filled dot | Error Red |
 * | An illness starting | a cross | Error Red |
 *
 * The rule holds for every hue, including the friendly one. A month has about
 * eighteen days that met the goal, so **whatever colour that mark is becomes
 * the calendar's background colour rather than its exception** — which is why
 * the day view's bar stopped turning Success Green and turns the secondary
 * accent instead. Aqua Glaciar is already the quiet half of the accent family;
 * red and amber stay the only alarms. Which leaves the two other common states
 * — short of the goal, and nothing logged — differing in weight alone.
 *
 * **The bar is the day view's own goal bar, in miniature** — same element,
 * same colour, same words, so it needs no learning. That is also what makes
 * every other mark legible: the calendar and the log share one vocabulary, so
 * an amber ring on the 8th is the amber pill in the 8th's own list.
 *
 * **Every mark is its own element and none collapse**, which is what lets a
 * day say "met the goal *and* had an incident", or an illness and an incident.
 *
 * **Shape carries the meaning as well as colour.** A ring, a dot and a cross
 * differ in shape as well as hue, and the day's accessible name says it in
 * words — this is the app's first surface that would otherwise communicate by
 * colour alone, which is the one thing its own rules forbid.
 *
 * **A day is two focus stops, and that is the library's doing.** It wraps
 * `components.Day` in its own `Pressable` with a hardcoded
 * `accessibilityLabel` of the number and offers no way to change it, so the
 * label that says what happened has to live on a node inside it: TalkBack
 * lands on "8, botón" and then on "8, día cumplido, con medicación".
 * Measured on the device — both nodes are focusable and share the same
 * bounds. The alternative is one stop that says only "8", which puts the
 * whole month back to communicating by colour alone. The second stop is
 * redundant, never wrong, and the number is repeated inside it deliberately
 * so each stop stands on its own.
 *
 * Contrast on the sheet's Fjord Slate, all above the 3:1 a non-text indicator
 * needs: Error Red 4.53:1, Warning Amber 7.93:1, Aqua Glaciar 10.02:1, Mist
 * Grey 3.58:1. **Snow White was the first proposal for "fell short" and was
 * measured out of it at 15.54:1** — three and a half times the red alert, on
 * the most common state of the month, which would have made failure the
 * loudest mark on the calendar and the alarm the quietest.
 */
export function MonthCalendar({
  marks,
  vaccines,
  goalMinutes,
  value,
  maxDate,
  onSelect,
  error = null,
  birthDate = null,
  onToday,
  testID,
}: MonthCalendarProps) {
  // `maxDate` is today on this surface, which is what the button offers to go
  // back to. Already there, it stays visible and inert rather than vanishing —
  // the same call the forward arrow makes in the header above.
  const atToday = dayKey(value) === dayKey(maxDate);

  /**
   * **Estable, y de eso depende que el calendario se quede donde lo dejaste.**
   *
   * `react-native-ui-datepicker` guarda el mes que muestra en `currentDate`, y
   * su reducer lo reescribe entero al cambiar la selección:
   * `{ ...prev, date: selectedDate, currentDate: selectedDate }`. El efecto que
   * despacha eso lleva `onChange` entre sus dependencias — así que **una flecha
   * en línea aquí hacía que cualquier render tirase la navegación** y devolviera
   * la rejilla al mes del día seleccionado, que no se ha movido.
   *
   * Medido: se abre el calendario, se pulsa ‹, y al volver a la app —que relee
   * el día— la rejilla salta de septiembre a octubre mientras el tutor está
   * mirando. Quien lo sufre estaba buscando qué día cojeaba el perro.
   *
   * Por eso `onSelect` también llega memoizado desde el día: una cadena de
   * `useCallback` solo vale lo que valga su eslabón más flojo.
   */
  const handleChange = useCallback(
    ({ date }: { date: unknown }) => {
      if (date) onSelect(new Date(date as string | number | Date));
    },
    [onSelect],
  );

  return (
    <View testID={testID}>
      <DateTimePicker
        mode="single"
        containerHeight={CONTAINER_HEIGHT}
        date={value}
        maxDate={maxDate}
        locale="es"
        firstDayOfWeek={1}
        classNames={NORDIC_ICE}
        onChange={handleChange}
        // The library's own arrows change the month without calling either
        // of these — `onMonthChange` fires from the month *list* alone — which
        // is why the caller reads a window instead of a month.
        components={{
          ...CALENDAR_ARROWS,
          Day: (day) => {
            const mark = marks.get(keyOf(day.date));
            const logged = mark?.logged ?? false;
            // **The tier is `lib/goalbar.ts`'s to say, not this cell's.** The
            // day view's bar takes its ground from the same two functions, so
            // a day cannot be Tier 2 on one surface and Tier 1 on the other;
            // a `walked >= goal` of this component's own was the arithmetic
            // that used to sit beside the bar and drift from it.
            const progress = mark
              ? barProgress(mark.walkedMinutes, goalMinutes)
              : null;
            const tier = progress === null ? 0 : barStateAt(progress).tier;
            const met = tier >= 1;
            const doubled = tier === 2;

            const years = birthdayOn(new Date(day.date), birthDate);
            const birthday = years !== null;
            const vaccine = vaccines?.get(keyOf(day.date)) ?? null;

            const said = [
              birthday
                ? years === 0
                  ? "nació este día"
                  : `cumple ${years} ${years === 1 ? "año" : "años"}`
                : null,
              vaccine === "given"
                ? "vacuna puesta"
                : vaccine === "due"
                  ? "toca la vacuna"
                  : null,
              logged ? null : "sin registros",
              // **The same words the legend shows and the day view writes
              // under its bar**, lowercase because they are read inside a
              // sentence: "10, día de campeonato". They used to be said
              // differently here — "doble objetivo diario conseguido" — for
              // one reason, that a screen reader reads "x2" as "equis dos".
              // The tiers are named now, so there is nothing left to
              // translate and nothing left to drift.
              doubled
                ? "día de campeonato"
                : met
                  ? "día cumplido"
                  : logged
                    ? "objetivo sin conseguir"
                    : null,
              mark?.hasIncident ? "con incidencia" : null,
              mark?.hasIllness ? "con enfermedad" : null,
              mark?.medication ? MEDICATION_SAID[mark.medication] : null,
            ].filter(Boolean);

            return (
              <View
                accessible
                accessibilityLabel={
                  said.length > 0
                    ? `${day.number}, ${said.join(", ")}`
                    : String(day.number)
                }
                className="h-full w-full items-center justify-center"
              >
                {/* **The birthday is the day's ground, not a mark on it.**
                    It is the rarest thing the calendar shows — once a year
                    against the goal's eighteen days a month — and as a 10dp
                    glyph in the strip it was the quietest. Behind the number
                    it can be 32dp wide and still take nothing: Steel Frost
                    reads 1.65:1 against the panel, a texture rather than a
                    mark, and the number sits 9.45:1 above it.

                    It is the ground for a second reason: both corners are
                    things somebody logged, and a birthday is not an event —
                    it is what the date is. Drawn first, so the chip and the
                    number are both over it; on the selected day the accent
                    fill covers it, which is the one day the header is already
                    shouting the same thing in words. */}
                {birthday ? (
                  <View
                    testID="calendar-mark-birthday"
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: BAR + BAR_GAP,
                      alignItems: "center",
                      justifyContent: "center",
                      // **60%, and the number is why.** Opaque, the focus
                      // colour puts the cake at 6.26:1 against the panel and
                      // the day number at 2.48:1 on top of its strokes —
                      // under the floor, and measured on the device: the cell
                      // read as a cake that happened to have a date in it. At
                      // 60% the cake is 3.11:1 (still twice as present as the
                      // Steel Frost it replaces, still unmistakably the focus
                      // hue) and the number is back to 4.99:1. The birthday
                      // keeps the scarce colour; the date stays the date.
                      opacity: 0.6,
                    }}
                  >
                    <Cake
                      size={CAKE}
                      color={colors.accentFocus}
                      strokeWidth={2}
                    />
                  </View>
                ) : null}

                {/* **The vaccine borrows the birthday's slot, and yields it.**
                    Both are watermarks behind the number for the same reason —
                    they are what the *date* is rather than something somebody
                    logged that day — and both are about annual, so a cell
                    carrying both is a coincidence worth a year of waiting. On
                    that day the cake wins: a birthday is the rarer of two rare
                    things, and the vaccine is still in the list two tabs
                    along. Smaller than the cake because a syringe is a long
                    thin shape and matching the cake's 32 would run it under
                    the day's own number. */}
                {vaccine && !birthday ? (
                  <View
                    testID="calendar-mark-vaccine"
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: BAR + BAR_GAP,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Syringe
                      size={VACCINE}
                      color={colors.borderStrong}
                      strokeWidth={2}
                    />
                  </View>
                ) : null}

                {/* **The event sits in the corner, not above the number.**
                    Stacked, it read as belonging to the row above — a ring
                    over the 8 and a bar under the 1 are two rows apart and
                    four pixels apart. The corner is also where this app
                    already puts a badge, on the portrait.

                    **And each kind has its own corner, so a day can carry
                    both.** They used to collapse, on the reasoning that a day
                    has one headline and an incident outranks a medication —
                    which quietly threw away the medication on the one day it
                    mattered most, the day something also went wrong. Side by
                    side they would not fit: two 6px marks and a gap reach
                    across 15dp of a 44dp cell and land on the round chip's
                    top edge, where an amber ring on Ice Blue Glacial is
                    illegible. Opposite corners cost nothing and buy a third
                    channel — medication is always left, trouble always
                    right — on top of hue and shape. */}
                {mark?.medication ? (
                  <View style={{ position: "absolute", top: 4, left: 4 }}>
                    <MedicationMark
                      state={mark.medication}
                      testID={`calendar-mark-medication-${mark.medication}`}
                    />
                  </View>
                ) : null}
                {/* The cross on top, and the dot under it on a day with
                    both. The cross stands in from the edge, or it reads as
                    the next day's beside that day's ring; the dot cannot,
                    since on a 320dp screen a cell leaves 6dp beside the
                    selected day's chip. */}
                {mark?.hasIllness ? (
                  <View style={{ position: "absolute", top: 3, right: 6 }}>
                    <IllnessMark testID="calendar-mark-illness" />
                  </View>
                ) : null}
                {mark?.hasIncident ? (
                  <View
                    style={{
                      position: "absolute",
                      ...(mark.hasIllness
                        ? { top: 12, right: 1 }
                        : { top: 4, right: 4 }),
                    }}
                  >
                    <IncidentMark testID="calendar-mark-incident" />
                  </View>
                ) : null}

                {/* **Selection is drawn here, not inherited.** A custom `Day`
                    replaces the library's cell content, so its `selected`
                    styling never reaches the number — the chosen day was
                    indistinguishable from any other. Same vocabulary as the
                    chips: the accent fills what is chosen, and the same
                    accent outlines today when it is not — one colour for
                    where you are and where you can go, which is why the way
                    back wears it on its own border too. The secondary accent
                    is left to mean one thing on this grid: the goal, met. */}
                <View
                  // **The chip grows with the number; the grid cannot.**
                  // Fixed at 28dp square it held "10" flush against the
                  // circle at font_scale 1.5, measured on the device, and
                  // would have clipped above that. So the size is a floor
                  // with padding around the digits — and the digits are
                  // capped, because the library computes a fixed row height
                  // and nothing here can make the month taller.
                  style={{
                    minWidth: DAY_CHIP,
                    minHeight: DAY_CHIP,
                    paddingHorizontal: 5,
                    borderRadius: DAY_CHIP / 2,
                    // Only where something is drawn over the fill, so a large
                    // font can never meet a clip it did not need.
                    ...(birthday && day.isSelected
                      ? { overflow: "hidden" as const }
                      : null),
                  }}
                  className={`items-center justify-center ${
                    day.isSelected
                      ? "bg-accent"
                      : day.isToday
                        ? "border border-accent"
                        : ""
                  }`}
                >
                  {/* **The selected day is the one that hid the cake, and
                      it is the day that needs it most.** The calendar opens
                      on today, so on the birthday itself the accent fill
                      covered the watermark completely — the one cell the
                      whole feature exists for. The cake is therefore drawn
                      **twice**: once behind everything in Steel Frost, and
                      once here over the fill in the dark ink the number uses,
                      held down to a fifth so it stays a texture rather than a
                      second number. Both are centred on the same point —
                      the watermark's box excludes the bar strip precisely so
                      that it shares the chip's centre — so the two halves
                      line up into one continuous cake that changes tone where
                      it crosses the circle, dark inside, grey out. Clipped by
                      the chip, because the part of this copy that fell on the
                      panel would be invisible ink on a dark ground. */}
                  {birthday && day.isSelected ? (
                    <View
                      testID="calendar-mark-birthday-selected"
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: 0.2,
                      }}
                    >
                      <Cake
                        size={CAKE}
                        color={colors.onAccent}
                        strokeWidth={2}
                      />
                    </View>
                  ) : null}

                  <Text
                    maxFontSizeMultiplier={DAY_MAX_SCALE}
                    // A birthday is drawn bright whether or not anything was
                    // logged: dimmed over the watermark the two greys would
                    // sit 2.18:1 apart and the number would be the thing that
                    // lost. One day a year borrows the emphasis, and the
                    // watermark underneath says why.
                    className={
                      day.isSelected
                        ? "font-bold text-on-accent"
                        : logged || birthday
                          ? "text-text-primary"
                          : "text-text-muted"
                    }
                  >
                    {day.number}
                  </Text>
                </View>

                {/* **The day view's goal bar, in miniature — in the colour
                    that bar wears at the tier the day reached.** Aqua for the
                    goal, Aurora Boreal for double it: The Shared Mark Rule,
                    one record in one colour wherever it appears. The goal is
                    the colour that appears on most days of the month, so it is
                    the one mark that cannot be an alarm (see the day view);
                    double is a few days a month, which is what lets the scarce
                    accent sit here without becoming the calendar's wallpaper.

                    **Under the birthday's cake, not on it.** Both marks are
                    Aurora Boreal, and a day can be both. The cake is a 60%
                    watermark centred on the number and its base line ends
                    about 3dp above where this strip begins; this is a 16×4
                    bar at full strength below that. Different shape, different
                    weight, different place — and `e2e/home-calendar.spec.ts` pins that
                    the cake's box ends where the bar's begins. */}
                <View
                  style={{ marginTop: BAR_GAP, height: BAR }}
                  className="items-center justify-center"
                >
                  {met ? (
                    <View
                      testID="calendar-mark-goal"
                      className={`h-[4px] w-[16px] rounded-xl ${
                        doubled ? "bg-accent-focus" : "bg-accent"
                      }`}
                    />
                  ) : null}
                </View>
              </View>
            );
          },
        }}
      />

      {/* **The legend names the mark, not the rule.** It carried the
          threshold — "Cumplió 1h" — on the argument that the bar is measured
          against the *current* goal and an invisible rule cannot be trusted.
          But the goal is already on the screen underneath, spelled out over
          the day's own bar, and a legend that restates it is answering a
          question nobody asked of a legend. A label per mark, and no more.

          The cake is left out of it deliberately: it is the one mark that
          explains itself, and the header names it in words the moment you
          land on the day. */}
      {/* Centred rather than bottom-aligned: on one line the legend then
          pairs with the button's middle instead of sitting under it, and a
          legend wrapped by a large font still reads as its opposite number. */}
      {/* **A month that could not be read says so.** An empty map and a quiet
          month render identically — dimmed numbers, "sin registros" — so a
          timed-out read had the calendar asserting that nothing happened,
          which for a product whose promise is never losing a record is worse
          than an error. */}
      {error ? (
        <Text
          testID="calendar-marks-error"
          accessibilityLiveRegion="polite"
          className="mt-2 text-xs text-balance text-error"
        >
          No he podido leer lo que pasó estos días.
        </Text>
      ) : null}

      <View className="mt-2 flex-row items-center justify-between gap-4">
        {/* **Two rows by meaning**: the day's goals, then health. Left to
            the width, a small font mixed them. */}
        <View className="flex-1 gap-y-2">
          {/* Without a goal there is no bar to explain, and a legend that
              names a mark the grid can never draw is a promise it cannot
              keep. */}
          {goalMinutes === null ? null : (
            <View className="flex-row flex-wrap items-center gap-x-4 gap-y-2">
              <Legend
                mark={
                  <View
                    testID="calendar-legend-goal"
                    className="h-[4px] w-[16px] shrink-0 rounded-xl bg-accent"
                  />
                }
                label="Día cumplido"
              />
              {/* Named as the day view names it, because the legend and the
                  bar under the date are the same sentence two taps apart —
                  and now in the same words a cell's name uses, so there is
                  one string per tier and no spoken copy of it. */}
              <Legend
                mark={
                  <View
                    testID="calendar-legend-goal-top"
                    className="h-[4px] w-[16px] shrink-0 rounded-xl bg-accent-focus"
                  />
                }
                label="Día de campeonato"
              />
            </View>
          )}
          <View className="flex-row flex-wrap items-center gap-x-4 gap-y-2">
            <Legend
              mark={
                <View className="shrink-0 flex-row gap-1">
                  <MedicationMark state="none" />
                  <MedicationMark state="partial" />
                  <MedicationMark state="full" />
                </View>
              }
              label="Medicación"
            />
            <Legend mark={<IllnessMark />} label="Enfermedad" />
            <Legend mark={<IncidentMark />} label="Incidencia" />
          </View>
        </View>

        {/* **The way back, in the corner the legend does not reach.** Walking
            home a day at a time is the one thing the arrows are bad at, and
            the calendar is where somebody ends up after going looking. It
            sits in its own column so the legend can wrap under a large font
            without ever running into it, and it wears the chip's own
            vocabulary — a hairline pill — because a bare word beside three
            labels reads as a fourth label.

            **Its border is the ring's own colour**, because it is the ring's
            own subject: the circle in the grid says where today is, and this
            says take me there. On the border and not on the word — the app's
            text actions are Aqua Glaciar, and a link in the primary accent
            here would say something this button does not mean. */}
        <Pressable
          testID="calendar-today"
          onPress={onToday}
          disabled={atToday}
          accessibilityRole="button"
          accessibilityLabel="Ir a hoy"
          accessibilityState={{ disabled: atToday }}
          // See Button: the web renders the role and drops the state.
          aria-disabled={atToday}
          style={{ minHeight: TOUCH_TARGET }}
          // `min-w`, not just the padding: "Hoy" at `text-xs` measured 47.4dp
          // wide on the device, and the floor is both axes.
          className={`min-w-[48px] shrink-0 items-center justify-center rounded-xl border px-4 ${
            atToday
              ? "border-border-default"
              : "border-accent active:opacity-70"
          }`}
        >
          <Text
            className={`font-semibold text-xs ${
              atToday ? "text-text-muted" : "text-text-secondary"
            }`}
          >
            Hoy
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * The three corner marks, drawn once for the cell and the legend so that they
 * cannot drift.
 *
 * Every mark is sized in pixels, never in rem.
 *
 * The native CSS compiler resolves `1rem` to 14 rather than 16, so `h-7` is
 * 24.5dp on the device and 28 in the browser — and `rounded-full` compiles to
 * a `calc()` the compiler discards outright, which would leave the selected
 * day a square. Marks are small enough that a 12.5% shrink would not break
 * anything, but the number has to fit its box, and one rule for all of them
 * is cheaper than remembering which ones were allowed to drift.
 */
function MedicationMark({
  state,
  testID,
}: {
  state: MedicationState;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={`h-[8px] w-[8px] overflow-hidden rounded-[4px] ${
        state === "full" ? "bg-warning" : ""
      }`}
    >
      {/* Half: a bar turned 45° whose upper edge is the mark's diagonal, so
          that what it covers is the bottom-left half. **The ring goes over
          it and not around it**: clipped by a border, the phone drew a dark
          seam between the two. */}
      {state === "partial" ? (
        <View
          style={{
            position: "absolute",
            left: -4.1,
            top: 3.1,
            width: 12,
            height: 6,
            transform: [{ rotate: "45deg" }],
          }}
          className="bg-warning"
        />
      ) : null}
      <View
        style={{ borderWidth: 1.5 }}
        className="absolute inset-0 rounded-[4px] border-warning"
      />
    </View>
  );
}

/** A red cross: two bars. */
function IllnessMark({ testID }: { testID?: string }) {
  return (
    <View testID={testID} className="h-[8px] w-[8px] shrink-0">
      <View
        style={{ position: "absolute", top: 2.5, left: 0 }}
        className="h-[3px] w-[8px] bg-error"
      />
      <View
        style={{ position: "absolute", top: 0, left: 2.5 }}
        className="h-[8px] w-[3px] bg-error"
      />
    </View>
  );
}

function IncidentMark({ testID }: { testID?: string }) {
  return (
    <View
      testID={testID}
      className="h-[6px] w-[6px] shrink-0 rounded-[3px] bg-error"
    />
  );
}

function Legend({ mark, label }: { mark: ReactNode; label: string }) {
  return (
    // **`max-w-full` and a shrinking label: a long entry wraps rather than
    // clipping.** React Native's `flexShrink` defaults to 0, so an entry wider
    // than its line would overflow it instead of folding. "Día de campeonato"
    // is the longest label and is nowhere near a whole line at the largest
    // font the tutor runs, but a legend that depends on that is one
    // translation away from clipping.
    //
    // **No spoken form.** It carried one while the top tier was written "x2",
    // which a screen reader read as "equis dos"; the tiers are named now, so
    // every entry here is said exactly as it is shown.
    <View className="max-w-full flex-row items-center gap-2">
      {mark}
      <Text className="shrink text-xs text-text-tertiary">{label}</Text>
    </View>
  );
}
