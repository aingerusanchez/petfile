# El historial de peso — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la pantalla completa de Peso cuente la progresión —cuánto cambió, en cuánto tiempo, y dónde la tendencia giró— en lugar de listar números sueltos.

**Architecture:** una sola función pura en `lib/trend.ts` recorre el historial una vez y devuelve, por pesada, su cambio, su lapso, si es un giro y a qué tramo pertenece; `app/weights.tsx` la consume y deja de ser un `map` sobre `View` dentro del scroll de `Screen` para pasar a ser una `SectionList` con la gráfica fija encima.

**Tech Stack:** Expo Router, React Native, `react-native-svg`, Supabase. Jest para `lib/`, Playwright para los flujos.

**Spec:** [`docs/specs/2026-11-09-historial-de-peso-design.md`](../specs/2026-11-09-historial-de-peso-design.md)

## Global Constraints

- pnpm; **nunca** `pnpm install`. Nunca leer `.env`.
- TypeScript strict, **sin `any`**.
- Colores de los tokens Nordic Ice; **ningún hex crudo** en componentes.
- Lo puro va en `lib/` con Jest; las pantallas no calculan.
- Hecho = `pnpm lint` + `pnpm typecheck` + `pnpm test` + `pnpm test:e2e`.
- **Una sola suite de Playwright a la vez en esta máquina.**
- Conventional Commits; una versión con su entrada de `CHANGELOG.md` en un único commit `chore(release):`. `pnpm format` **antes** de `node scripts/changelog.mjs`.
- El violeta (`accent-focus`) solo entra donde la §8 de la spec lo autoriza, y `DESIGN.md` se edita en ese mismo cambio.

## Decisiones que toma este plan y la spec dejó abiertas

La spec las lista en «Lo que este documento no decide». Aquí quedan fijadas para que se puedan probar; son los números a afinar si la medición contra el historial real los desmiente.

- **Banda:** una racha de **4 o más** pesadas consecutivas cuyo recorrido (máximo menos mínimo) no pase de `max(500 g, 5% de la mediana de la racha)`. Contra el historial de Loki eso abre la banda el **14 de julio** y no antes: incluir el 5 de junio (20,9) lleva el recorrido a 1,6 kg contra un umbral de 1,08.
- **Giro:** una pesada es giro cuando la tendencia anterior y la posterior difieren **y** la posterior la confirman **2 o más** pesadas siguientes. De ahí sale que las dos últimas pesadas nunca puedan llevar marca.
- **Tendencia** de un tramo: sube si gana más de 200 g, baja si pierde más de 200 g, plana si no.
- **Pesada vieja:** cuando lo que ha pasado desde la última supera `max(60 días, 3 × la mediana de los últimos 6 intervalos)`. El suelo de 60 días evita regañar a quien pesa semanalmente.

## Review Focus

Cinco entradas que la spec implica y ninguna tarea probaría si no se dice aquí. Cada una tiene su prueba en la tarea que la posee.

1. **Un historial de una sola pesada** — sin cambio, sin lapso, sin banda, sin giro. (Tarea 1, paso 1.)
2. **Dos pesadas el mismo mes y el mismo año** — los lapsos de 0 días existen y `formatGap` tiene que decir algo. (Tarea 1.)
3. **Un historial entero dentro de la banda** — un adulto dado de alta hoy: banda desde la primera y ningún giro (Tarea 1, paso 5), y la gráfica sin tramo de crecimiento que marcar (Tarea 5, paso 2: con `band.fromIndex` en la última, la polilínea fina no tiene puntos y no puede dibujarse vacía).
4. **El historial vacío** — la pantalla ya tiene estado vacío y la `SectionList` no puede romperlo. (Tarea 4.)
5. **Una nota muy larga** — la fila crece, y la alineación de las dos columnas no puede irse con ella. (Tarea 6.)

---

## Estructura de ficheros

- **Crear** `lib/trend.ts` — la regla única: cambio, lapso, giro, banda y vejez. Puro.
- **Crear** `lib/__tests__/trend.test.ts` — con el historial real de Loki como fixture.
- **Modificar** `lib/dates.ts` — una variante de `formatColumnDate` sin año, y `formatGap`.
- **Modificar** `app/weights.tsx` — de `map` sobre `View` a `SectionList`, gráfica fija y acoplada, filas pulsables.
- **Modificar** `e2e/weights.spec.ts` — los flujos nuevos.
- **Modificar** `DESIGN.md` — la regla del violeta.

**La decisión estructural que la spec no vio:** hoy la lista es un `map` dentro del `Screen scroll`. La §6 pide cabeceras pegajosas y la §7 pide saber qué filas están a la vista, y ninguna de las dos sale de ahí. La pantalla pasa a `Screen scroll={false}` con una `SectionList` que posee el scroll (`stickySectionHeadersEnabled`, `onViewableItemsChanged`) y la gráfica como `ListHeaderComponent` **no**, sino como hermana fija por encima.

---

## Task 1: La regla, en `lib/trend.ts`

**Files:**

- Create: `lib/trend.ts`
- Test: `lib/__tests__/trend.test.ts`

**Interfaces:**

- Consumes: `PetWeightRow` de `lib/weights.ts` no; este módulo es puro y toma su propia forma mínima.
- Produces:

```ts
export type Reading = { measuredOn: string; grams: number };
export type Turn = "stopped-rising" | "started-falling" | "resumed-rising";
export type Annotated = {
  change: { grams: number; days: number } | null;
  turn: Turn | null;
  settled: boolean;
};
export type History = {
  rows: Annotated[];
  band: { low: number; high: number; fromIndex: number } | null;
};
export function readHistory(rows: Reading[]): History;
export function stale(rows: Reading[], today: Date): number | null;
```

`rows` entra y sale **de más reciente a más antigua**, que es el orden en que `weightsFor` ya devuelve. `fromIndex` indexa ese mismo orden, así que es el índice de la pesada **más reciente** fuera de la banda menos uno — el extremo antiguo del tramo asentado. `stale` devuelve los días transcurridos cuando la última pesada es vieja, y `null` cuando no.

- [ ] **Step 1: Escribir el fixture y las pruebas del cambio y el lapso**

El fixture es el historial real de Loki, más reciente primero, en `lib/__tests__/trend.test.ts`:

```ts
const LOKI: Reading[] = [
  { measuredOn: "2026-11-02", grams: 21600 },
  { measuredOn: "2026-10-20", grams: 21700 },
  { measuredOn: "2026-10-14", grams: 21600 },
  { measuredOn: "2026-10-02", grams: 22000 },
  { measuredOn: "2026-09-02", grams: 22500 },
  { measuredOn: "2026-07-14", grams: 22500 },
  { measuredOn: "2026-06-05", grams: 20900 },
  { measuredOn: "2026-05-04", grams: 18900 },
  { measuredOn: "2026-04-15", grams: 16900 },
  { measuredOn: "2026-03-02", grams: 14700 },
  { measuredOn: "2026-01-04", grams: 11300 },
  { measuredOn: "2025-12-22", grams: 8700 },
  { measuredOn: "2025-12-16", grams: 7900 },
  { measuredOn: "2025-12-01", grams: 6500 },
];
```

```ts
it("da el cambio contra la pesada anterior y los días que pasaron", () => {
  const { rows } = readHistory(LOKI);
  expect(rows[0].change).toEqual({ grams: -100, days: 13 });
  expect(rows[4].change).toEqual({ grams: 0, days: 50 });
});

it("la pesada más antigua no tiene cambio ni lapso", () => {
  const { rows } = readHistory(LOKI);
  expect(rows[LOKI.length - 1].change).toBeNull();
});

it("un historial de una sola pesada no tiene nada que decir", () => {
  const { rows, band } = readHistory([LOKI[0]]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toEqual({ change: null, turn: null, settled: false });
  expect(band).toBeNull();
});

it("acepta dos pesadas del mismo día", () => {
  const same = [
    { measuredOn: "2026-11-02", grams: 21600 },
    { measuredOn: "2026-11-02", grams: 21500 },
  ];
  expect(readHistory(same).rows[0].change).toEqual({ grams: 100, days: 0 });
});
```

- [ ] **Step 2: Correrlas y verlas fallar**

Run: `npx jest lib/__tests__/trend.test.ts`
Expected: FAIL, `readHistory` no existe.

- [ ] **Step 3: Implementar `readHistory` con el cambio y el lapso, dejando `turn` y `settled` en `null`/`false`**

Los días salen de `parseISO` de `lib/dates.ts`, no de `new Date(iso)`: el string es una fecha y no un instante, y construir un `Date` desde él lo interpreta en UTC.

- [ ] **Step 4: Verde**

Run: `npx jest lib/__tests__/trend.test.ts`

- [ ] **Step 5: Escribir las pruebas de la banda**

```ts
it("abre la banda el 14 de julio y no antes", () => {
  const { band } = readHistory(LOKI);
  expect(band).toEqual({ low: 21600, high: 22500, fromIndex: 5 });
});

it("marca settled solo las pesadas del tramo", () => {
  const { rows } = readHistory(LOKI);
  expect(rows.slice(0, 6).every((r) => r.settled)).toBe(true);
  expect(rows.slice(6).some((r) => r.settled)).toBe(false);
});

it("un cachorro que solo crece no tiene banda", () => {
  expect(readHistory(LOKI.slice(8)).band).toBeNull();
});

it("un adulto dado de alta hoy tiene banda desde la primera", () => {
  const adulto: Reading[] = [
    { measuredOn: "2026-11-02", grams: 21600 },
    { measuredOn: "2026-10-02", grams: 21800 },
    { measuredOn: "2026-09-02", grams: 21700 },
    { measuredOn: "2026-08-02", grams: 21900 },
  ];
  const { rows, band } = readHistory(adulto);
  expect(band?.fromIndex).toBe(3);
  expect(rows.every((r) => r.settled)).toBe(true);
  expect(rows.every((r) => r.turn === null)).toBe(true);
});
```

- [ ] **Step 6: Correrlas, verlas fallar, implementar la banda, verde**

Umbral: `max(500, 0.05 × mediana de la racha)`, racha mínima de 4. La racha se busca desde la pesada más reciente hacia atrás y se extiende mientras el recorrido quepa en el umbral.

- [ ] **Step 7: Escribir las pruebas del giro, incluida la semana mala**

```ts
it("marca el 2 de septiembre como el día que dejó de subir", () => {
  const { rows } = readHistory(LOKI);
  expect(rows[4].turn).toBe("stopped-rising");
  expect(rows.filter((r) => r.turn !== null)).toHaveLength(1);
});

it("las dos últimas pesadas nunca llevan marca", () => {
  const { rows } = readHistory(LOKI);
  expect(rows[0].turn).toBeNull();
  expect(rows[1].turn).toBeNull();
});

/** El escenario que el tutor planteó: una semana mala no es un techo. */
it("una bajada que el crecimiento retoma no es un giro", () => {
  const enfermo: Reading[] = [
    { measuredOn: "2026-03-02", grams: 14700 },
    { measuredOn: "2026-02-08", grams: 12600 },
    { measuredOn: "2026-01-25", grams: 11100 },
    { measuredOn: "2026-01-18", grams: 10400 },
    { measuredOn: "2026-01-04", grams: 11300 },
    { measuredOn: "2025-12-22", grams: 8700 },
  ];
  expect(readHistory(enfermo).rows.every((r) => r.turn === null)).toBe(true);
});
```

- [ ] **Step 8: Correrlas, verlas fallar, implementar el giro, verde**

Tendencia de un tramo: `> 200 g` sube, `< −200 g` baja, el resto plano. Un giro necesita que la tendencia posterior la confirmen dos pesadas o más.

- [ ] **Step 9: Escribir y pasar las pruebas de `stale`**

```ts
it("no llama vieja a la última pesada de quien pesa cada mes", () => {
  expect(stale(LOKI, new Date(2026, 10, 20))).toBeNull();
});

it("la llama vieja cuando pasa de tres veces el ritmo y de 60 días", () => {
  expect(stale(LOKI, new Date(2027, 6, 2))).toBeGreaterThan(200);
});
```

- [ ] **Step 10: Commit**

```bash
git add lib/trend.ts lib/__tests__/trend.test.ts
git commit -m "feat(peso): una sola regla lee el historial"
```

---

## Task 2: Las dos piezas de formato

**Files:**

- Modify: `lib/dates.ts`
- Test: `lib/__tests__/dates.test.ts`

**Interfaces:**

- Produces: `formatColumnDate(iso: string, today?: Date, withYear?: boolean): string` — el tercer argumento, por defecto `true`, conserva el comportamiento de v0.30.6; `false` omite el año siempre. Y `formatGap(days: number): string`.

- [ ] **Step 1: Escribir las pruebas**

```ts
it("omite el año cuando la cabecera ya lo dice", () => {
  expect(formatColumnDate("2025-12-30", new Date(2026, 10, 9), false)).toBe(
    "30 dic",
  );
  expect(formatColumnDate("2025-12-30", new Date(2026, 10, 9))).toBe(
    "30 dic 2025",
  );
});

it("formatGap dice los días, y los meses cuando son muchos", () => {
  expect(formatGap(0)).toBe("mismo día");
  expect(formatGap(13)).toBe("13 d");
  expect(formatGap(50)).toBe("50 d");
  expect(formatGap(400)).toBe("13 meses");
});
```

- [ ] **Step 2: Fallar, implementar, verde**

Run: `npx jest lib/__tests__/dates.test.ts`

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(fechas): la columna puede omitir el año, y el lapso tiene formato"
```

---

## Task 3: La fila

**Files:**

- Modify: `app/weights.tsx:286-301`
- Test: `e2e/weights.spec.ts`

**Interfaces:**

- Consumes: `readHistory` (Tarea 1), `formatColumnDate` y `formatGap` (Tarea 2), `formatChange` de `lib/weights.ts`.
- **Todavía con el año en la fecha.** El tercer argumento lo estrena la Tarea 4, cuando exista la cabecera que lo hace redundante.

Aún sin `SectionList`: esta tarea cambia lo que dice la fila, no cómo se desplaza.

- [ ] **Step 1: Escribir las pruebas e2e**

```ts
test("cada fila dice cuánto cambió y en cuánto tiempo", async ({ page }) => {
  // Sembrar LOKI, ir a /weights
  await expect(page.getByTestId("weight-row-0")).toContainText("21,6 kg");
  await expect(page.getByTestId("weight-row-0")).toContainText("−100 g");
  await expect(page.getByTestId("weight-row-0")).toContainText("13 d");
  await expect(page.getByTestId("weight-row-0")).toContainText("2 nov");
});

test("la más antigua no inventa un cero", async ({ page }) => {
  await expect(page.getByTestId("weight-row-13")).toHaveText(
    /6,5 kg\s*1 dic 2025/,
  );
});

test("el giro ocupa el hueco del cambio", async ({ page }) => {
  await expect(page.getByTestId("weight-row-4")).toContainText("dejó de subir");
  await expect(page.getByTestId("weight-row-4")).not.toContainText("igual");
});
```

- [ ] **Step 2: Correrlas y verlas fallar**

Run: `npx playwright test e2e/weights.spec.ts -g "cada fila dice"`

- [ ] **Step 3: Reescribir la fila**

Tres piezas en una fila: el peso (`width` fija, `textAlign: "right"`, `fontVariant: ["tabular-nums"]`), el cambio y el lapso pegados a él en `text-text-muted`, y la fecha a la derecha en `text-text-tertiary`, también tabular. `testID={`weight-row-${index}`}`.

El texto del giro sustituye al del cambio y va en `colors.accentFocus`; el resto de la fila no cambia. Las etiquetas: `stopped-rising` → «dejó de subir», `started-falling` → «empezó a bajar», `resumed-rising` → «volvió a subir».

- [ ] **Step 4: Verde, y las tres puertas rápidas**

Run: `pnpm lint && pnpm typecheck && pnpm test`

- [ ] **Step 5: Commit**

```bash
git commit -am "feat(peso): la fila cuenta el cambio, el lapso y el giro"
```

---

## Task 4: La `SectionList`, el año pegajoso y el aviso

**Files:**

- Modify: `app/weights.tsx`
- Test: `e2e/weights.spec.ts`

**Interfaces:**

- Consumes: `stale` (Tarea 1), `formatColumnDate(..., false)` (Tarea 2).
- Produces: el contenedor de scroll que la Tarea 5 necesita — una `SectionList` con `ref`, `onViewableItemsChanged` y `stickySectionHeadersEnabled`.

- [ ] **Step 1: Escribir las pruebas**

```ts
test("agrupa por año sin partir la lista", async ({ page }) => {
  await expect(page.getByTestId("weights-year-2025")).toBeVisible();
  await expect(page.getByTestId("weight-row-13")).toHaveText(/1 dic$/);
});

test("el aviso de pesada vieja solo sale cuando lo es", async ({ page }) => {
  await expect(page.getByTestId("weights-stale")).toHaveCount(0);
});

test("sin pesadas, el estado vacío sigue ahí", async ({ page }) => {
  await expect(page.getByTestId("weights-empty")).toBeVisible();
});

test("con una sola pesada, la pantalla se dibuja entera", async ({ page }) => {
  await expect(page.getByTestId("weight-row-0")).toBeVisible();
  await expect(page.getByTestId("weights-chart")).toBeVisible();
  await expect(page.getByTestId("weights-stale")).toHaveCount(0);
});
```

- [ ] **Step 2: Fallar, implementar, verde**

`Screen scroll={false}`; la `SectionList` posee el scroll. Secciones por año civil, `stickySectionHeadersEnabled`. Las fechas de las filas pasan a `withYear = false`, porque la cabecera ya lo dice. El aviso va en `ListHeaderComponent`, en `text-text-tertiary` y **sin acento**: «La última pesada es del {fecha}, hace {n} meses.»

- [ ] **Step 3: Las tres puertas y commit**

```bash
git commit -am "feat(peso): la lista se agrupa por año y avisa si nadie pesa"
```

---

## Task 5: La gráfica fija, marcada y acoplada

**Files:**

- Modify: `app/weights.tsx:162-285`
- Test: `e2e/weights.spec.ts`

**Interfaces:**

- Consumes: la banda y `settled` (Tarea 1), la `SectionList` con su `onViewableItemsChanged` (Tarea 4).

La tarea más grande y la única con riesgo de plataforma. Tres cosas, en este orden.

- [ ] **Step 1: Fijar la gráfica y abrirla por el extremo reciente**

La gráfica sale del scroll vertical y queda por encima de la `SectionList`. Su `ScrollView` horizontal arranca a la derecha (`contentOffset` al ancho, o `onContentSizeChange` + `scrollToEnd({ animated: false })`).

**Reescribir el comentario de `app/weights.tsx:172-174`**, que dice que debe abrirse por el extremo más antiguo: la correlación no funciona si las dos vistas abren por extremos opuestos, y eso es lo que lo cambia.

- [ ] **Step 2: Marcar el tramo asentado por grosor**

Dos `Polyline` en lugar de una: el tramo de crecimiento con el grosor de hoy, el asentado más grueso. **Sin cambio de color** — el Aqua de esta pantalla ya tiene dos trabajos y `DESIGN.md` prohíbe que un estado viaje solo en el color.

- [ ] **Step 3: Encender el tramo visible**

`onViewableItemsChanged` da los índices a la vista; sus puntos pasan a `colors.accent` y radio mayor, y una `Rect` de fondo en Aqua al 10% cubre el tramo. **El punto de la última pesada ya es Aqua hoy** (`app/weights.tsx:218`): decidir si se distingue por radio o deja de ser Aqua, y dejarlo escrito.

- [ ] **Step 4: Acoplar el desplazamiento**

Al cambiar el tramo visible, la gráfica se desplaza para dejarlo a la vista. **El gesto lateral se conserva**: moverla a mano la desincroniza y vuelve a sincronizarse en el siguiente desplazamiento de la lista. Un solo sentido — la gráfica **no** mueve la lista.

- [ ] **Step 5: Las pruebas**

```ts
test("la gráfica abre por la pesada más reciente", async ({ page }) => {
  const chart = page.getByTestId("weights-chart");
  expect(await chart.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});

test("el tramo visible se enciende", async ({ page }) => {
  await expect(page.getByTestId("weights-chart-window")).toBeVisible();
});
```

**`onViewableItemsChanged` sobre `react-native-web` no está verificado aquí.** Si no dispara en el navegador, la prueba del tramo encendido se salta con una razón escrita y el dispositivo pasa a ser el único árbitro — la Tarea 7 ya va al teléfono.

- [ ] **Step 6: Las tres puertas y commit**

```bash
git commit -am "feat(peso): la gráfica se fija, marca la etapa y sigue a la lista"
```

---

## Task 6: Las notas y el fin del solo-lectura

**Files:**

- Modify: `app/weights.tsx`
- Test: `e2e/weights.spec.ts`

**Interfaces:**

- Consumes: la hoja de peso que ya existe (la que `app/(tabs)/health.tsx` abre con `setWeighing`).

- [ ] **Step 1: Escribir las pruebas**

```ts
test("una fila con nota la enseña, y una sin nota no crece", async ({
  page,
}) => {
  await expect(page.getByTestId("weight-note-4")).toContainText(
    "Cambio de pienso",
  );
  await expect(page.getByTestId("weight-note-0")).toHaveCount(0);
});

test("pulsar una fila antigua abre su corrección", async ({ page }) => {
  await page.getByTestId("weight-row-6").click();
  await expect(page.getByTestId("weight-sheet")).toBeVisible();
});

test("una nota larga no desalinea las columnas", async ({ page }) => {
  // Sembrar una nota de 300 caracteres y comparar la x del peso con la de otra fila
});
```

- [ ] **Step 2: Fallar, implementar, verde**

La fila con nota crece a una segunda línea en `text-text-tertiary`, **debajo** de las dos columnas para que su ancho no las empuje. La fila entera es `Pressable` y abre la hoja de corrección con esa pesada.

**Reescribir el comentario de `app/weights.tsx:150-156`**: la pantalla gana edición y no alta, así que el estado vacío conserva su frase y su razonamiento.

- [ ] **Step 3: Las tres puertas y commit**

```bash
git commit -am "feat(peso): las notas se leen, y una pesada antigua se puede corregir"
```

---

## Task 7: `DESIGN.md`, el teléfono y la versión

**Files:**

- Modify: `DESIGN.md`, `README.md` si hace falta, `CHANGELOG.md`, `package.json`

- [ ] **Step 1: Reformular la regla del violeta en `DESIGN.md`**

Los cuatro sitios actuales pasan de ser una enumeración a ser ejemplos de la regla: el violeta es el acento que reclama atención **en una pantalla donde el Aqua ya trabaja** y por tanto ya no puede crear jerarquía. Con sus dos pruebas: una pantalla sin Aqua no necesita violeta, y dos violetas en una misma pantalla son un error. El giro del historial de peso entra como quinto ejemplo.

- [ ] **Step 2: Medir en el teléfono las dos cosas que el navegador esconde**

```bash
pnpm android && adb exec-out screencap -p > /tmp/peso.png
```

Lo que hay que ver, y escribir el resultado en el informe aunque no pida cambios:

1. **Si el giro en violeta destaca** sobre una fila de cifras, a tamaño de texto normal y ampliado.
2. **Cómo se comporta la gráfica fija de 280 px** en esta pantalla y con el texto grande. Si no deja sitio a la lista, **dejarla desplazarse es una salida válida** y la spec lo autoriza.

- [ ] **Step 3: Commitear lo que la medición haya pedido**

Si no pidió nada, no hay commit y se dice en el informe.

- [ ] **Step 4: La suite entera**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`

- [ ] **Step 5: El commit de release**

Versión **menor**: hay features. `CHANGELOG.md` con la entrada entera y el bump de `package.json` en el mismo commit. `pnpm format` antes de `node scripts/changelog.mjs`, y **volver a correr `node scripts/changelog.mjs` y `pnpm test` después del commit**, porque el hook prettifica el changelog cuando la puerta ya ha pasado.

```bash
git commit -m "chore(release): vX.Y.0"
```
