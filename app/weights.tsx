import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  SectionList,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import {
  colors,
  ErrorNote,
  LoadingScreen,
  Screen,
  ScreenHeader,
  Text,
  useToast,
  WeightSheet,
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
  chartScroll,
} from "../lib/weights";

/**
 * El sitio de cada punto en la gráfica, y por tanto el ancho de la caja en la
 * que se centran sus etiquetas. Está aquí arriba porque el desplazamiento
 * necesita la mitad: es lo que la pantalla tiene que alcanzar más allá de un
 * punto para que su etiqueta se lea entera.
 */
const POINT_ROOM = 64;

/**
 * El respiro a la derecha de la última pesada. El desplazamiento lo cuenta
 * también: sin él la gráfica abría en el tope y el acoplamiento la hacía
 * retroceder estos ocho píxeles nada más entrar.
 */
const CHART_END_PAD = 8;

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
  const [petId, setPetId] = useState<string | null>(null);
  const [weighing, setWeighing] = useState<PetWeightRow | null>(null);
  const [reloads, setReloads] = useState(0);
  const toast = useToast();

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
      setPetId(pet.id);
      const { weights, error: listError } = await weightsFor(pet.id, 200);
      if (cancelled) return;
      setRows(weights);
      setError(listError);
    });
    return () => {
      cancelled = true;
    };
  }, [activePetId, activePetLoading, reloads]);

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

  /**
   * El tramo de la lista que se está mirando, en índices de fila.
   *
   * La gráfica es **mala como entrada y buena como salida**: tocar un punto
   * para mover la lista exige apuntar, y al revés no hay nada que apuntar.
   * Así que esto va en un solo sentido — la lista manda, la gráfica sigue.
   */
  const [visible, setVisible] = useState<{ from: number; to: number } | null>(
    null,
  );
  const chartRef = useRef<ScrollView>(null);
  const opened = useRef(false);

  /**
   * **La geometría viaja en una ref porque el linter tiene razón.** El
   * desplazamiento depende de `points` y de la escala, que son nuevos en cada
   * render; un efecto con esas dependencias correría en cada uno y la
   * gráfica no pararía de moverse. Un efecto sin lista de dependencias la
   * refresca, y el callback —que es estable— la lee cuando le toca.
   */
  const geometry = useRef<{
    at: number[];
    viewport: number;
    rows: number;
    header: number;
  }>({ at: [], viewport: 0, rows: 0, header: 0 });

  /**
   * **Por `onScroll` y no por `onViewableItemsChanged`, que es lo que el
   * plan pedía.** Medido el 16-12-2026: `onViewableItemsChanged` no dispara
   * en react-native-web, ni al montar ni tras un desplazamiento real —498 px
   * de contenido en 280 de alto y el callback nunca llegó—. Con él, esto
   * funcionaría en el teléfono y en el navegador no, y la suite no podría
   * verificarlo. `onScroll` es un solo mecanismo para los dos.
   *
   * **La fracción basta, y no es una renuncia.** Lo que esto dice es por
   * dónde vas, no qué fila es cuál: con catorce filas en pantalla se
   * encienden catorce puntos. La spec lo declara como limitación aceptada,
   * así que medir el tramo por proporción de scroll es exactamente la
   * precisión que hace falta — y aguanta que una fila crezca al llevar nota.
   */
  /**
   * Qué tramo de la lista se está viendo, y la gráfica detrás de él.
   *
   * **Por la fracción de scroll y no por `onViewableItemsChanged`**, que es
   * lo que el plan pedía. Medido el 16-12-2026: ese callback no dispara en
   * react-native-web, ni al montar ni tras un desplazamiento real —498 px de
   * contenido en 280 de alto y no llegó ni una vez—. Con él, esto
   * funcionaría en el teléfono y en el navegador no, y la suite no podría
   * verificarlo nunca. Esto es un solo mecanismo para los dos targets.
   *
   * **La fracción basta, y no es una renuncia.** Lo que esto dice es por
   * dónde vas, no qué fila es cuál: con catorce filas en pantalla se
   * encienden catorce puntos, y la spec lo declara como limitación aceptada.
   * Además aguanta que una fila crezca al llevar nota, que es lo que una
   * cuenta por altura fija no haría.
   */
  const report = useCallback(
    (offsetY: number, viewportHeight: number, contentHeight: number) => {
      const { at, viewport, rows, header } = geometry.current;
      if (rows === 0 || at.length === 0 || viewportHeight === 0) return;

      const band = Math.max(1, contentHeight - header);
      const top = (offsetY - header) / band;
      const bottom = (offsetY + viewportHeight - header) / band;

      const clamp = (value: number) =>
        Math.min(rows - 1, Math.max(0, Math.round(value)));
      const from = clamp(top * rows);
      const to = clamp(bottom * rows - 1);
      const next = { from: Math.min(from, to), to: Math.max(from, to) };
      // **Solo cuando cambia de verdad.** `scrollEventThrottle` dispara esto
      // treinta veces por segundo, y cada `setVisible` rehace la pantalla
      // entera — la lectura del historial, el agrupado por años y los puntos
      // y etiquetas de la gráfica, que a doscientas filas son varios cientos
      // de nodos.
      setVisible((current) =>
        current && current.from === next.from && current.to === next.to
          ? current
          : next,
      );

      // Las filas van de reciente a antigua y los puntos al revés.
      const lo = Math.max(0, at.length - 1 - to);
      const hi = Math.min(at.length - 1, at.length - 1 - from);
      chartRef.current?.scrollTo({
        x: chartScroll(
          at[lo],
          at[hi],
          viewport,
          POINT_ROOM / 2 + CHART_END_PAD,
          // Abajo del todo se mira dónde empieza el historial; en cualquier
          // otro sitio, lo reciente del tramo.
          lo === 0 && hi < at.length - 1 ? "oldest" : "recent",
        ),
        animated: true,
      });
    },
    [],
  );

  const listHeight = useRef(0);
  const listOffset = useRef(0);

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
  const perPoint = POINT_ROOM;
  /**
   * **Media etiqueta, porque es lo que mide el desbordamiento.** Las etiquetas
   * —el peso encima del punto y el mes debajo— se centran en una caja de
   * `perPoint` de ancho colocada en `x - perPoint / 2`, así que el primer
   * punto empuja su caja a la izquierda de donde empieza el lienzo y la
   * tarjeta se come lo que sobresale: medido en el teléfono, «6,5» se leía
   * «5» y «dic 25» se leía «25». Con el margen a media caja la primera
   * etiqueta empieza en cero y no hay nada que recortar.
   */
  const padX = perPoint / 2;
  const chartWidth = Math.max(
    windowWidth - 48,
    padX * 2 + Math.max(points.length - 1, 1) * perPoint,
  );
  const chartHeight = 280;
  const padY = 36;

  // **Dónde empieza el tramo asentado, en índices de punto.** `band.fromIndex`
  // cuenta filas, que van al revés que los puntos.
  const settledFrom =
    history.band === null ? null : points.length - 1 - history.band.fromIndex;

  const litRange =
    visible === null
      ? null
      : {
          lo: Math.max(0, points.length - 1 - visible.to),
          hi: Math.min(points.length - 1, points.length - 1 - visible.from),
        };

  const fullLow = points.length ? Math.min(...points.map((p) => p.grams)) : 0;
  const fullHigh = points.length ? Math.max(...points.map((p) => p.grams)) : 0;

  /**
   * **El eje vertical mide lo que se está mirando, no todo el historial.**
   *
   * Medido en el teléfono: con la escala global, un adulto asentado deja la
   * línea como un roce plano arriba del todo y doscientos píxeles de nada
   * debajo, porque el eje abarcaba los 16 kg que el perro creció y la ventana
   * visible era el kilo que lleva de adulto. Para ver un kilo hacen falta
   * los 280 px, no la dieciseisava parte de ellos.
   *
   * **Y el suelo es lo que impide el efecto contrario.** Una racha donde el
   * perro no se movió tiene recorrido casi cero, y sin mínimo el eje
   * magnificaría el ruido de la báscula hasta dibujar una cordillera de un
   * perro que estuvo quieto. El suelo es el ancho de la propia banda —el
   * mismo 5% que decide si un tramo está asentado— así que un perro
   * asentado llena la caja sin que su oscilación parezca un suceso.
   */
  const seen = (
    litRange ? points.slice(litRange.lo, litRange.hi + 1) : points
  ).map((p) => p.grams);
  const mid = seen.length ? (Math.min(...seen) + Math.max(...seen)) / 2 : 0;
  const range = seen.length
    ? Math.max(Math.max(...seen) - Math.min(...seen), 300, 0.05 * mid)
    : 1;
  const lowest = seen.length ? mid - range / 2 : 0;
  const highest = seen.length ? mid + range / 2 : 0;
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

  // Sin lista de dependencias a propósito: ver el comentario de `geometry`.
  useEffect(() => {
    geometry.current = {
      ...geometry.current,
      at: points.map((point) => x(point.at)),
      viewport: windowWidth - 48,
      rows: points.length,
    };
  });

  const segment = (from: number, to: number) =>
    points
      .slice(from, to + 1)
      .map(
        (point, i) =>
          `${i === 0 ? "M" : "L"}${x(point.at).toFixed(1)} ${y(point.grams).toFixed(1)}`,
      )
      .join(" ");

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
        // **Enuncia, no pregunta**, y sigue valiendo aunque la pantalla
        // haya dejado de ser de solo lectura. Gana **corrección, no alta**:
        // una fila se pulsa para corregir esa pesada, pero no hay forma de
        // apuntar una nueva desde aquí, así que sin pesadas no hay nada que
        // ofrecer y «¿Cuánto pesa Loki?» —la frase que sí usa la tarjeta de
        // Salud, donde sí se apunta— seguiría siendo un callejón.
        <Text
          testID="weights-empty"
          className="text-balance text-text-tertiary"
        >
          {petName
            ? `Aquí aparecerán los pesajes de ${petName}.`
            : "Aquí aparecerán los pesajes."}
        </Text>
      ) : (
        <>
          <View className="mb-6">
            <ScrollView
              ref={chartRef}
              testID="weights-chart"
              horizontal
              showsHorizontalScrollIndicator={false}
              // **Abre por el extremo reciente, y antes abría por el antiguo.**
              // La línea se sigue leyendo de izquierda a derecha en el tiempo,
              // pero la lista abre por la pesada de arriba —la más nueva— y la
              // correlación no funciona si las dos vistas abren por extremos
              // opuestos. Una sola vez: después manda el acoplamiento, y el
              // gesto lateral sigue siendo del tutor.
              onContentSizeChange={() => {
                if (opened.current) return;
                opened.current = true;
                chartRef.current?.scrollToEnd({ animated: false });
              }}
              contentContainerStyle={{ paddingRight: CHART_END_PAD }}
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
                {/* **El tramo que se está mirando, detrás de todo.** Aqua es
                  «todo lo que la app dice en color», estados seleccionados
                  incluidos, y esto es uno. */}
                {litRange === null ? null : (
                  <Rect
                    testID="weights-chart-window"
                    x={x(points[litRange.lo].at) - perPoint / 2}
                    y={0}
                    width={
                      x(points[litRange.hi].at) -
                      x(points[litRange.lo].at) +
                      perPoint
                    }
                    height={chartHeight}
                    fill={colors.accent}
                    opacity={0.1}
                    rx={6}
                  />
                )}
                {/* **Dos trazos y no dos colores.** Crecer es lo normal y va del
                  tono de siempre; lo que se marca es haberse asentado, por grosor,
                  porque el Aqua de esta pantalla ya tiene otro trabajo y DESIGN.md
                  prohíbe que un estado viaje solo en el color. Un cachorro no
                  genera banda, así que ve la gráfica de siempre. */}
                <Path
                  d={segment(0, settledFrom ?? points.length - 1)}
                  stroke={colors.textTertiary}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                {settledFrom === null ? null : (
                  <Path
                    testID="weights-chart-settled"
                    d={segment(settledFrom, points.length - 1)}
                    stroke={colors.textSecondary}
                    strokeWidth={3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
                {/* **El Aqua cambia de significado aquí, a propósito.** Era «la
                  última pesada» y pasa a ser «lo que estás mirando»; la última se
                  distingue ahora por tamaño, que es lo que deja al color decir una
                  sola cosa en toda la pantalla. */}
                {points.map((point, index) => {
                  const lit =
                    litRange !== null &&
                    index >= litRange.lo &&
                    index <= litRange.hi;
                  const latest = index === points.length - 1;
                  return (
                    <Circle
                      key={point.on}
                      cx={x(point.at)}
                      cy={y(point.grams)}
                      r={latest ? 5 : lit ? 4.5 : 3.5}
                      fill={lit ? colors.accent : colors.textTertiary}
                    />
                  );
                })}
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
          </View>

          <SectionList
            testID="weights-list"
            style={{ flex: 1 }}
            sections={sections}
            keyExtractor={(item) => item.row.id}
            stickySectionHeadersEnabled
            onScroll={(event) => {
              listOffset.current = event.nativeEvent.contentOffset.y;
              report(
                listOffset.current,
                event.nativeEvent.layoutMeasurement.height,
                event.nativeEvent.contentSize.height,
              );
            }}
            scrollEventThrottle={32}
            onLayout={(event) => {
              listHeight.current = event.nativeEvent.layout.height;
            }}
            // **Al llegar también hay un tramo a la vista**, y `onScroll` no
            // dispara hasta que alguien desplaza. Sin esto la gráfica llega
            // apagada y solo se enciende al tocarla, que es justo la
            // correlación que no habría.
            // **Con el desplazamiento de verdad, no con cero.** Esto se
            // dispara también cuando la lista virtualizada vuelve a medirse a
            // mitad de scroll —y las filas con nota son más altas, así que se
            // remide—, y con un cero fijo cada una de esas veces decía que el
            // tutor estaba arriba: el tramo encendido saltaba a lo reciente y
            // la gráfica se iba a la derecha mientras alguien leía 2025.
            onContentSizeChange={(_width, height) =>
              report(listOffset.current, listHeight.current, height)
            }
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View
                onLayout={(event) => {
                  // El alto de la cabecera, para que la fracción de scroll
                  // hable de las filas y no del contenido entero.
                  geometry.current = {
                    ...geometry.current,
                    header: event.nativeEvent.layout.height,
                  };
                }}
              >
                <Text className="mb-6 text-text-tertiary">
                  {points.length} {points.length === 1 ? "pesaje" : "pesajes"},
                  de {formatWeight(fullLow)} a {formatWeight(fullHigh)}.
                </Text>

                {staleDays === null ? null : (
                  /* **Sin acento.** La pantalla describe y no valora: una banda
                   de alarma sobre una lista de pesos se lee como un
                   diagnóstico, y esto es un hecho sobre el calendario. */
                  <Text
                    testID="weights-stale"
                    className="mb-6 text-balance text-text-tertiary"
                  >
                    La última pesada es del{" "}
                    {formatColumnDate(rows[0].measured_on)}, hace{" "}
                    {formatGap(staleDays)}.
                  </Text>
                )}
              </View>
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
                <Pressable
                  key={row.id}
                  testID={`weight-row-${index}`}
                  onPress={() => setWeighing(row)}
                  accessibilityRole="button"
                  // **Un `Pressable` colapsa a sus hijos**, así que esta
                  // etiqueta es lo único que se oye: tiene que decir la fila
                  // entera. Antes del cambio la fila eran dos `Text` y los dos
                  // se anunciaban; al volverla pulsable, el cambio, el lapso,
                  // el giro y la nota dejaron de llegar a quien no la ve.
                  accessibilityLabel={[
                    formatWeight(row.grams),
                    turn
                      ? TURN_LABELS[turn]
                      : change
                        ? formatChange(change.grams)
                        : null,
                    change ? formatGap(change.days) : null,
                    formatColumnDate(row.measured_on),
                    row.note,
                    "Corregirlo",
                  ]
                    .filter(Boolean)
                    .join(". ")}
                  className="border-b border-border-default py-3 last:border-b-0 active:opacity-70"
                >
                  <View className="flex-row items-baseline">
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
                    <Text
                      className="text-xs text-text-tertiary"
                      style={TABULAR}
                    >
                      {formatColumnDate(row.measured_on, undefined, false)}
                    </Text>
                  </View>
                  {/* **Debajo de las columnas y no dentro.** Una nota larga
                      empujaría el ancho de la fila y desalinearía los pesos,
                      que es lo único que esa columna existe para evitar. */}
                  {row.note ? (
                    <Text
                      testID={`weight-note-${index}`}
                      className="mt-1 text-xs text-text-tertiary"
                      // Sangrada hasta la columna del cambio: explica eso, y
                      // pegada al margen colgaba de nada.
                      style={{ paddingLeft: WEIGHT_COLUMN + 8 }}
                    >
                      {row.note}
                    </Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
        </>
      )}

      {weighing && petId ? (
        <WeightSheet
          petId={petId}
          today={new Date()}
          existing={weighing}
          onClose={() => setWeighing(null)}
          onSaved={(message) => {
            setWeighing(null);
            toast.show({ variant: "success", message });
            setReloads((count) => count + 1);
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
        />
      ) : null}
    </Screen>
  );
}
