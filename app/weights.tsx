import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ScrollView,
  SectionList,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import {
  colors,
  ErrorNote,
  LoadingScreen,
  Screen,
  ScreenHeader,
  Text,
} from "../components/ui";
import {
  formatColumnDate,
  formatGap,
  MONTHS_ES_SHORT,
  parseISO,
} from "../lib/dates";
import { useActivePet } from "../lib/pet";
import { getMyPet } from "../lib/pets";
import { fromDateKey } from "../lib/treatments";
import { readHistory, stale, type Turn } from "../lib/trend";
import {
  formatChange,
  formatWeight,
  weightsFor,
  type PetWeightRow,
} from "../lib/weights";

/** Lo que mide «200,0 kg», que es el peso más largo que la tabla admite. */
const WEIGHT_COLUMN = 78;

/** Las cifras de Outfit son proporcionales; en columna eso no sirve. */
const TABULAR = { fontVariant: ["tabular-nums" as const] };

const TURN_LABELS: Record<Turn, string> = {
  "stopped-rising": "dejó de subir",
  "started-falling": "empezó a bajar",
  "resumed-rising": "volvió a subir",
  "stopped-falling": "dejó de bajar",
};

/**
 * Every weighing there has ever been, with room to read it.
 *
 * **The miniature answers "which way"; this answers "when, and how much".**
 * Putting every value and every month on the section's own chart would turn a
 * glance into a document — so the labels live here, where there is width for
 * them, and the section keeps the four that fit.
 *
 * **It scrolls sideways rather than squeezing.** Fourteen weighings across a
 * phone is a point every 25dp, which is a row of dots; the chart is as wide as
 * it needs to be and the screen carries it. Turning the phone makes it wider
 * still — which is the real answer to a long line, and one the app cannot
 * force without a native module it does not have today.
 *
 * **The room left at the top is deliberate.** A breed-and-sex average band is
 * a planned feature, and it goes behind this line rather than beside it: the
 * question it answers — "is that normal for a husky?" — is the same question
 * this screen is already about.
 */
export default function Weights() {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const { activePetId, loading: activePetLoading } = useActivePet();

  const [rows, setRows] = useState<PetWeightRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Solo para el estado vacío, que nombra al perro. Se fija en el mismo paso
  // que las filas y bajo el mismo `cancelled`, así que no puede quedar
  // nombrando a uno mientras la gráfica dibuja a otro.
  const [petName, setPetName] = useState<string | null>(null);

  // **It waits while the stored choice is still being read**, and resolves on
  // a non-null id at once: `null` is "the disk has not answered" while
  // `loading` is up and "nobody chose" once it is down, and only the second
  // may fall back to the oldest pet (see `lib/pet.tsx`). **`getMyPet`, not the
  // list** — this screen draws no switcher, and the failure keeps saying
  // «leer la ficha». **`cancelled` keeps the answers in order** now that the
  // pet is a dependency: the slower of two reads must not paint the dog the
  // tutor left.
  //
  // Nothing here writes, and `rows` are only ever set from the pet this very
  // run read, so there is no mixed state that could reach the server — the
  // screen is a push over the tabs, so the pet cannot change under it in
  // practice. What a switch *could* leave on screen is handled inside the
  // `then` below.
  useEffect(() => {
    if (activePetLoading && activePetId === null) return;

    let cancelled = false;
    getMyPet(activePetId).then(async ({ pet, error: failure }) => {
      if (cancelled) return;
      if (failure || !pet) return setError(failure ?? "No hay ninguna mascota");
      // **Back to the skeleton the moment the pet lands, error and rows
      // together.** `error` takes the whole screen and nothing but this
      // effect ever clears it, so after a pet change the old sentence would
      // have covered the new dog for a whole round trip — the line
      // `app/(tabs)/health.tsx` and `app/treatments.tsx` already carry, for
      // the same reason.
      //
      // `rows` goes with it, and here that is not symmetry for its own sake:
      // those two screens derive their rows against the pet, so clearing the
      // error uncovers a skeleton. This screen holds a bare array, so on its
      // own the cleared error would uncover the *previous* dog's chart —
      // which is what the gap already shows when there is no error to cover
      // it. Two lines buy the skeleton in both cases, where identifying the
      // rows would mean identifying them against a pet the chart itself
      // never reads. On mount both are already null, so this costs nothing
      // there.
      setError(null);
      setRows(null);
      setPetName(pet.name);
      const { weights, error: listError } = await weightsFor(pet.id, 200);
      if (cancelled) return;
      setRows(weights);
      setError(listError);
    });
    return () => {
      cancelled = true;
    };
  }, [activePetId, activePetLoading]);

  // Una sola lectura del historial para toda la pantalla: la fila saca de
  // aquí su cambio y su giro, y la gráfica sacará su tramo asentado.
  const history = readHistory(
    (rows ?? []).map((row) => ({
      measuredOn: row.measured_on,
      grams: row.grams,
    })),
  );

  // Cada fila con su índice global ya puesto: `renderItem` de una
  // `SectionList` entrega el índice **dentro de la sección**, y tanto el
  // testID como la anotación de `readHistory` hablan del global.
  const entries = (rows ?? []).map((row, index) => ({
    row,
    index,
    ...history.rows[index],
  }));

  const sections = entries.reduce<{ year: number; data: typeof entries }[]>(
    (acc, entry) => {
      const year = parseISO(entry.row.measured_on)?.year ?? 0;
      const last = acc[acc.length - 1];
      if (last && last.year === year) last.data.push(entry);
      else acc.push({ year, data: [entry] });
      return acc;
    },
    [],
  );

  const staleDays = stale(
    (rows ?? []).map((row) => ({
      measuredOn: row.measured_on,
      grams: row.grams,
    })),
    new Date(),
  );

  const points = [...(rows ?? [])]
    .reverse()
    .map((row) => {
      const at = fromDateKey(row.measured_on);
      return at ? { at, grams: row.grams, on: row.measured_on } : null;
    })
    .filter((p): p is { at: Date; grams: number; on: string } => p !== null);

  // Room per point, so a year of weighings is a line rather than a picket
  // fence. The chart is at least as wide as the window, and wider when the
  // history asks for it.
  const perPoint = 64;
  const padX = 28;
  const chartWidth = Math.max(
    windowWidth - 48,
    padX * 2 + Math.max(points.length - 1, 1) * perPoint,
  );
  const chartHeight = 280;
  const padY = 36;

  const lowest = points.length ? Math.min(...points.map((p) => p.grams)) : 0;
  const highest = points.length ? Math.max(...points.map((p) => p.grams)) : 0;
  const range = highest - lowest || 1;
  const first = points[0];
  const last = points[points.length - 1];
  const span = first && last ? last.at.getTime() - first.at.getTime() : 0;

  const x = (at: Date) =>
    span === 0
      ? chartWidth / 2
      : padX +
        ((at.getTime() - (first?.at.getTime() ?? 0)) / span) *
          (chartWidth - padX * 2);
  const y = (grams: number) =>
    chartHeight - padY - ((grams - lowest) / range) * (chartHeight - padY * 2);

  return (
    <Screen scroll={false}>
      <ScreenHeader
        testID="weights-title"
        backTestID="weights-back"
        title="Peso"
        backTo="Salud"
        onBack={() => router.back()}
      />

      {error ? (
        <ErrorNote testID="weights-error" message={error} className="" />
      ) : rows === null ? (
        <LoadingScreen />
      ) : points.length === 0 ? (
        // **Enuncia, no pregunta.** Esta pantalla es de solo lectura: no
        // tiene con qué apuntar un peso, así que «¿Cuánto pesa Loki?» —la
        // frase que sí usa la tarjeta de Salud, donde hay acción— sería aquí
        // un callejón. Dice para qué sirve la pantalla, como el estado vacío
        // de tratamientos.
        <Text testID="weights-empty" className="text-text-tertiary">
          {petName
            ? `Aquí aparecerán los pesajes de ${petName}.`
            : "Aquí aparecerán los pesajes."}
        </Text>
      ) : (
        <SectionList
          testID="weights-list"
          style={{ flex: 1 }}
          sections={sections}
          keyExtractor={(item) => item.row.id}
          stickySectionHeadersEnabled
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <>
              <Text className="mb-6 text-text-tertiary">
                {points.length} {points.length === 1 ? "pesaje" : "pesajes"}, de{" "}
                {formatWeight(lowest)} a {formatWeight(highest)}.
              </Text>

              {staleDays === null ? null : (
                /* **Sin acento.** La pantalla describe y no valora: una banda
                   de alarma sobre una lista de pesos se lee como un
                   diagnóstico, y esto es un hecho sobre el calendario. */
                <Text
                  testID="weights-stale"
                  className="mb-6 text-text-tertiary"
                >
                  La última pesada es del{" "}
                  {formatColumnDate(rows[0].measured_on)}, hace{" "}
                  {formatGap(staleDays)}.
                </Text>
              )}

              <ScrollView
                testID="weights-chart"
                horizontal
                showsHorizontalScrollIndicator={false}
                // The line reads left to right in time, so a history longer than
                // the screen should open on its oldest end and be walked forward.
                contentContainerStyle={{ paddingRight: 8 }}
              >
                <Svg width={chartWidth} height={chartHeight}>
                  {/* Two hairlines rather than a grid: the ends of the range are
                      the only two values a reader needs to place the rest. */}
                  <Line
                    x1={0}
                    y1={y(highest)}
                    x2={chartWidth}
                    y2={y(highest)}
                    stroke={colors.borderDefault}
                    strokeWidth={1}
                  />
                  <Line
                    x1={0}
                    y1={y(lowest)}
                    x2={chartWidth}
                    y2={y(lowest)}
                    stroke={colors.borderDefault}
                    strokeWidth={1}
                  />
                  <Path
                    d={points
                      .map(
                        (point, index) =>
                          `${index === 0 ? "M" : "L"}${x(point.at).toFixed(1)} ${y(
                            point.grams,
                          ).toFixed(1)}`,
                      )
                      .join(" ")}
                    stroke={colors.textTertiary}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  {points.map((point, index) => (
                    <Circle
                      key={point.on}
                      cx={x(point.at)}
                      cy={y(point.grams)}
                      r={index === points.length - 1 ? 5 : 3.5}
                      fill={
                        index === points.length - 1
                          ? colors.accent
                          : colors.textTertiary
                      }
                    />
                  ))}
                </Svg>

                {/* The labels are Text rather than SVG: they take the app's own
                    typeface and its font-size preference, which an `<SvgText>`
                    would not. */}
                <View
                  style={{
                    position: "absolute",
                    width: chartWidth,
                    height: chartHeight,
                  }}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  aria-hidden
                >
                  {points.map((point) => (
                    <View
                      key={point.on}
                      style={{
                        position: "absolute",
                        left: x(point.at) - perPoint / 2,
                        top: y(point.grams) - 30,
                        width: perPoint,
                      }}
                    >
                      <Text className="text-center text-xs text-text-secondary">
                        {formatWeight(point.grams).replace(" kg", "")}
                      </Text>
                    </View>
                  ))}
                  {points.map((point, index) => {
                    // One month label per month, not per point: a fortnightly
                    // routine would otherwise write "sep" four times in a row.
                    const parts = parseISO(point.on);
                    const previous =
                      index > 0 ? parseISO(points[index - 1].on) : null;
                    if (
                      !parts ||
                      (previous &&
                        previous.month === parts.month &&
                        previous.year === parts.year)
                    )
                      return null;
                    return (
                      <View
                        key={`m-${point.on}`}
                        style={{
                          position: "absolute",
                          left: x(point.at) - perPoint / 2,
                          top: chartHeight - 22,
                          width: perPoint,
                        }}
                      >
                        <Text className="text-center text-xs text-text-muted">
                          {MONTHS_ES_SHORT[parts.month - 1].toLowerCase()}{" "}
                          {String(parts.year).slice(2)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          }
          renderSectionHeader={({ section }) => (
            /* **Pegajosa y no un separador con título.** Un título por tramo
               parte una historia en dos listas; esta solo dice por dónde vas
               mientras bajas. */
            <Text
              testID={`weights-year-${section.year}`}
              className="bg-base pt-4 pb-1 text-xs tracking-widest text-text-muted"
            >
              {section.year}
            </Text>
          )}
          renderItem={({ item }) => {
            const { row, index, change, turn } = item;
            return (
              <View
                key={row.id}
                testID={`weight-row-${index}`}
                className="flex-row items-baseline border-b border-border-default py-3 last:border-b-0"
              >
                {/* **Ancho fijo y a la derecha, con cifras tabulares.** Es
              lo que pone la coma de «8,7» donde la de «21,6»; los
              dígitos de Outfit son proporcionales y sin esto cada
              fila empieza su decimal en otro sitio. El precedente y
              su medida están en las horas del diario. */}
                <Text
                  className="font-semibold text-text-primary"
                  style={{
                    width: WEIGHT_COLUMN,
                    textAlign: "right",
                    ...TABULAR,
                  }}
                >
                  {formatWeight(row.grams)}
                </Text>
                {/* El cambio y el lapso, pegados al peso: un cambio sin su
              intervalo no dice nada. En el giro, lo que pasó ocupa
              el sitio del número. */}
                <Text
                  className={`pl-2 text-xs ${turn ? "text-accent-focus" : "text-text-muted"}`}
                  style={TABULAR}
                >
                  {turn
                    ? TURN_LABELS[turn]
                    : change
                      ? formatChange(change.grams)
                      : ""}
                  {change ? ` · ${formatGap(change.days)}` : ""}
                </Text>
                <View className="flex-1" />
                <Text className="text-xs text-text-tertiary" style={TABULAR}>
                  {formatColumnDate(row.measured_on, undefined, false)}
                </Text>
              </View>
            );
          }}
        />
      )}
    </Screen>
  );
}
