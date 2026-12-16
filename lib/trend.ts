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
 *
 * **El suelo bajó de 500 g a 100 g, y 500 era un error de los caros.** Por
 * encima de la fracción para todo perro de menos de diez kilos, así que la
 * parte que se calibra sola nunca llegaba a mandar y decidía el número fijo:
 * medido, un chihuahua cachorro que gana un 30% en tres semanas salía
 * «asentado», y la gráfica dibujaba su crecimiento con el trazo grueso de la
 * etapa adulta. Un suelo tiene que ser ruido de báscula, no un perro.
 */
const BAND_MIN_RUN = 4;
const BAND_FLOOR_GRAMS = 100;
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
function fits(run: number[]): boolean {
  const spread = Math.max(...run) - Math.min(...run);
  return spread <= Math.max(BAND_FLOOR_GRAMS, BAND_SHARE * median(run));
}

function findBand(rows: Reading[]): History["band"] {
  const run: number[] = [];
  let end = -1;

  for (let candidate = 0; candidate < rows.length; candidate += 1) {
    if (fits([...run, rows[candidate].grams])) {
      run.push(rows[candidate].grams);
      end = candidate;
      continue;
    }

    // **Una sola pesada fuera no cierra la banda; la cierran las
    // siguientes.** Lo manda la §4 de la spec y el plan lo perdió por el
    // camino: sin esto, la semana de diarrea de un adulto asentado le
    // quitaría el trazo grueso de la gráfica durante meses, mientras la
    // lista —correctamente— se niega a marcar esa pesada. El mismo
    // anti-objetivo incumplido por la otra puerta.
    const older = rows[candidate + 1];
    if (older && fits([...run, older.grams])) continue;
    break;
  }

  if (run.length < BAND_MIN_RUN) return null;
  return { low: Math.min(...run), high: Math.max(...run), fromIndex: end };
}

/**
 * Por debajo de esto una pesada no se ha movido: es la báscula y el día que
 * tuvo, no una tendencia.
 *
 * **Relativo al propio perro, y 200 g fijos fallaban por los dos lados.**
 * Medido: un mastín de 70 kg con la dispersión normal de una báscula
 * —±300 a 500 g— salía con un «empezó a bajar» en violeta sin haber
 * cambiado de peso, y encima en una fila que la gráfica dibujaba dentro del
 * tramo asentado, que es justo la contradicción que una sola regla con dos
 * presentaciones existe para evitar. Y al revés: un perro de 2,4 kg que
 * deja de crecer de verdad no producía giro nunca, porque todos sus cambios
 * caben por debajo de 200 g. El suelo en gramos es ruido de báscula.
 *
 * **La fracción tiene dos extremos y 0,75% es el centro entre ellos.** Por
 * arriba la fija el mastín: su báscula oscila ±500 g, que a 70 kg pide al
 * menos un 0,6% para no leerse como tendencia. Por abajo la fija Loki: a
 * 21 kg un 1% son 209 g, y con eso su deriva real de 200 g en mes y medio
 * quedaba invisible y la regla anunciaba que había dejado de bajar mientras
 * seguía bajando. 0,75% deja 525 g al mastín y 157 a Loki, con margen por
 * los dos lados. Un número fuera de esa ventana se equivoca con un perro
 * real, y ésos son los dos perros contra los que se mide.
 */
const FLAT_FLOOR_GRAMS = 50;
const FLAT_SHARE = 0.0075;

type Trend = "rising" | "falling" | "flat";

function trendOf(change: Annotated["change"], noise: number): Trend | null {
  if (!change) return null;
  if (change.grams > noise) return "rising";
  if (change.grams < -noise) return "falling";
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
  noise: number,
): Turn | null {
  const here = trendOf(changes[at], noise);
  const before = trendOf(changes[at + 1], noise);
  const established = trendOf(changes[at + 2], noise);
  if (here === null || before === null || here === before) return null;
  if (established !== before) return null;

  const near = changes[at - 1];
  const far = changes[at - 2];
  if (near == null || far == null) return null;
  if (trendOf(near, noise) === before) return null;
  if (trendOf(far, noise) === before) return null;

  // **Y la deriva lenta es la tendencia vieja, aunque ningún paso suelto lo
  // parezca.** Mirar un cambio cada vez no la ve: medido en el historial de
  // Loki, perdió 100 g y otros 100 g después de la pesada que la regla
  // marcaba, y como cada uno cabe bajo el ruido la lista decía «dejó de
  // bajar» con dos bajadas escritas encima. Un perro que pierde 100 g al mes
  // pierde 1,2 kg al año. El ruido no se acumula con los pasos —los extremos
  // siguen siendo dos pesadas— así que el recorrido se mide contra el mismo
  // umbral, y lo que no sobreviva a eso no era un giro.
  const drift = near.grams + far.grams;
  if (trendOf({ grams: drift, days: 0 }, noise) === before) return null;

  return nameTurn(before, here);
}

export function readHistory(rows: Reading[]): History {
  const band = findBand(rows);
  const noise =
    rows.length === 0
      ? FLAT_FLOOR_GRAMS
      : Math.max(
          FLAT_FLOOR_GRAMS,
          FLAT_SHARE * median(rows.map((row) => row.grams)),
        );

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

  // **La banda viaja entera y no repartida fila a fila.** Hubo un `settled`
  // por pesada, calculado aquí y leído por nadie: la gráfica pregunta a
  // `band.fromIndex` directamente, porque lo que dibuja es un tramo y no una
  // sucesión de filas. Un campo que nadie lee es una segunda fuente esperando
  // a discrepar de la primera.
  const annotated: Annotated[] = rows.map((_row, index) => ({
    change: changes[index],
    turn: findTurn(changes, index, noise),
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
