import { daysAgo, parseISO } from "./dates";

/**
 * Qué dice un historial de pesadas sobre sí mismo.
 *
 * **Una sola regla con dos presentaciones**, que es la decisión que la spec
 * toma y el motivo de que este módulo exista: la lista enseña el giro y la
 * gráfica enseña el tramo asentado, pero los dos salen del mismo recorrido.
 * Dos detectores independientes se contradirían en pantalla — en el propio
 * historial de Loki el giro cae el 2 de septiembre y la banda no se forma
 * hasta un kilo después, y esa diferencia tiene que venir de una regla que
 * la explique, no de dos que no se hablan.
 *
 * Puro y sin fechas de hoy dentro: `stale` recibe el día contra el que
 * compara.
 */

/** Una pesada, reducida a lo que esta regla necesita. */
export type Reading = { measuredOn: string; grams: number };

export type Turn =
  "stopped-rising" | "started-falling" | "resumed-rising" | "stopped-falling";

export type Annotated = {
  change: { grams: number; days: number } | null;
  turn: Turn | null;
  settled: boolean;
};

export type History = {
  rows: Annotated[];
  band: { low: number; high: number; fromIndex: number } | null;
};

/**
 * **Por `parseISO` y no por `new Date(iso)`.** La columna es una fecha y no
 * un instante, y construir un `Date` desde `"2026-11-02"` lo interpreta como
 * medianoche UTC — que al este de Greenwich es el día anterior. El mismo
 * error que el calendario pagó una vez.
 */
function localDay(iso: string): Date | null {
  const parts = parseISO(iso);
  return parts ? new Date(parts.year, parts.month - 1, parts.day) : null;
}

/**
 * **La banda se observa, no se declara**, y estos tres números son toda la
 * observación.
 *
 * Un umbral fijo —un kilo, que fue la primera idea— vale para un perro y no
 * para el siguiente: en el historial de Loki era el 15% del animal al
 * principio y el 4% al final, y para un chihuahua sería un tercio. Una
 * fracción del propio peso se calibra sola, y el suelo en gramos evita que
 * un cachorro de dos kilos genere banda por quedarse quieto una semana.
 *
 * **El mínimo de cuatro es lo que impide que tres pesadas cualesquiera
 * parezcan un asentamiento.** Con tres, cualquier mes tranquilo abre banda.
 *
 * Medidos contra el historial de Loki: abren la banda el 14 de julio, y no
 * el 5 de junio, porque incluir esa pesada lleva el recorrido a 1.600 g
 * contra un umbral de 1.085.
 */
const BAND_MIN_RUN = 4;
const BAND_FLOOR_GRAMS = 500;
const BAND_SHARE = 0.05;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[Math.floor(middle)];
}

/**
 * El tramo asentado, buscado desde la pesada más reciente hacia atrás.
 *
 * Se extiende mientras el recorrido quepa en el umbral de la propia racha —
 * que crece con ella, porque la mediana cambia al añadir pesadas— y se corta
 * en la primera que no cabe.
 */
function findBand(rows: Reading[]): History["band"] {
  let end = -1;
  for (let candidate = 0; candidate < rows.length; candidate += 1) {
    const run = rows.slice(0, candidate + 1).map((r) => r.grams);
    const spread = Math.max(...run) - Math.min(...run);
    const allowed = Math.max(BAND_FLOOR_GRAMS, BAND_SHARE * median(run));
    if (spread > allowed) break;
    end = candidate;
  }

  if (end + 1 < BAND_MIN_RUN) return null;

  const run = rows.slice(0, end + 1).map((r) => r.grams);
  return { low: Math.min(...run), high: Math.max(...run), fromIndex: end };
}

/**
 * Por debajo de esto una pesada no se ha movido: es la báscula y el día que
 * tuvo, no una tendencia.
 */
const FLAT_GRAMS = 200;

type Trend = "rising" | "falling" | "flat";

function trendOf(change: Annotated["change"]): Trend | null {
  if (!change) return null;
  if (change.grams > FLAT_GRAMS) return "rising";
  if (change.grams < -FLAT_GRAMS) return "falling";
  return "flat";
}

function nameTurn(before: Trend, after: Trend): Turn {
  if (after === "rising") return "resumed-rising";
  if (after === "falling") return "started-falling";
  return before === "rising" ? "stopped-rising" : "stopped-falling";
}

/**
 * Dónde la tendencia cambió **y se quedó cambiada**.
 *
 * Tres condiciones, y la segunda es la que la spec no nombra y el escenario
 * de la semana mala necesita:
 *
 *   1. **Algo cambió**: la tendencia de esta pesada no es la de la anterior.
 *   2. **Lo anterior estaba establecido**: las dos pesadas previas comparten
 *      esa tendencia. Sin esto, salir de un bache de una sola pesada cuenta
 *      como «volvió a subir» — el cachorro con diarrea produciría una marca
 *      justo al recuperarse, que es la mitad del escenario que la spec
 *      manda evitar y la que es fácil pasar por alto.
 *   3. **Lo nuevo se confirma**: las dos pesadas siguientes existen y
 *      ninguna vuelve a la tendencia vieja. De aquí sale, sin pedirlo, que
 *      las dos pesadas más recientes nunca lleven marca.
 *
 * Mirar hacia atrás es lo que hace esto asequible, y solo es asequible
 * porque la spec renunció a avisar en el momento.
 */
function findTurn(
  changes: (Annotated["change"] | null)[],
  at: number,
): Turn | null {
  const here = trendOf(changes[at]);
  const before = trendOf(changes[at + 1]);
  const established = trendOf(changes[at + 2]);
  if (here === null || before === null || here === before) return null;
  if (established !== before) return null;

  const confirming = [changes[at - 1], changes[at - 2]];
  if (confirming.some((c) => c === undefined || c === null)) return null;
  if (confirming.some((c) => trendOf(c) === before)) return null;

  return nameTurn(before, here);
}

export function readHistory(rows: Reading[]): History {
  const band = findBand(rows);

  // Los cambios primero y enteros: el giro de una pesada se decide mirando
  // las de los dos lados, así que no puede resolverse dentro del map.
  const changes: (Annotated["change"] | null)[] = rows.map((row, index) => {
    const previous = rows[index + 1];
    if (!previous) return null;
    const from = localDay(previous.measuredOn);
    const to = localDay(row.measuredOn);
    return from && to
      ? { grams: row.grams - previous.grams, days: daysAgo(from, to) }
      : null;
  });

  const annotated: Annotated[] = rows.map((_row, index) => ({
    change: changes[index],
    turn: findTurn(changes, index),
    settled: band !== null && index <= band.fromIndex,
  }));

  return { rows: annotated, band };
}

/**
 * Cuántos días hace que nadie pesa, cuando eso ya es mucho — y `null`
 * cuando no lo es.
 *
 * **Mucho depende del ritmo de la casa y no de un número.** Tres meses sin
 * pesar es raro donde se pesa cada mes porque se baja al veterinario a por
 * la pastilla, y es lo normal donde se pesa dos veces al año. Así que el
 * umbral es el propio ritmo del historial, multiplicado.
 *
 * **Y el suelo en días es lo que evita regañar a quien pesa a diario**, que
 * tendría un ritmo de un día y vería el aviso en una semana. Es también lo
 * único que queda cuando no hay dos pesadas de las que sacar un ritmo.
 */
const STALE_FLOOR_DAYS = 60;
const STALE_RHYTHMS = 3;
const STALE_SAMPLE = 6;

export function stale(rows: Reading[], today: Date): number | null {
  const latest = rows[0] ? localDay(rows[0].measuredOn) : null;
  if (!latest) return null;

  const gaps: number[] = [];
  for (let i = 0; i < Math.min(STALE_SAMPLE, rows.length - 1); i += 1) {
    const from = localDay(rows[i + 1].measuredOn);
    const to = localDay(rows[i].measuredOn);
    if (from && to) gaps.push(daysAgo(from, to));
  }

  const allowed =
    gaps.length === 0
      ? STALE_FLOOR_DAYS
      : Math.max(STALE_FLOOR_DAYS, STALE_RHYTHMS * median(gaps));

  const since = daysAgo(latest, today);
  return since > allowed ? since : null;
}
