# El buscador del diario — plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: superpowers:subagent-driven-development (recomendada) o superpowers:executing-plans, tarea a tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** encontrar un día del diario por lo que se escribió en él, con una pantalla `/search` a la que se entra desde la hoja del calendario.

**Arquitectura:** el móvil lee el diario entero de la ficha activa en páginas de 1.000 (la misma lectura arregla antes el calendario), lo guarda en una caché de sesión y lo filtra con funciones puras en `lib/`. Las búsquedas que llevan a un resultado se cuentan en `AsyncStorage`, por cuenta, para sugerirlas. Tocar un resultado vuelve al diario con `router.dismissTo("/?day=…")`.

**Stack:** Expo 57 / expo-router 57, React Native 0.86, Supabase (postgrest-js), NativeWind, Jest, Playwright.

**Spec:** `docs/specs/2026-12-21-buscador-del-diario-design.md`. Léelo entero antes de empezar; su sección «Revisión al planificar» recoge lo que cambió el 21-12-2026.

## Restricciones globales

- Lo de `AGENTS.md`, `components/AGENTS.md` y `e2e/AGENTS.md` sin excepción: `Text` y colores de `components/ui`, ningún hex en componentes, `TOUCH_TARGET`, `pl-4 pr-4` y `minWidth: 0` en el campo, ningún `style={(…)}` en un `Pressable`, `@supabase/supabase-js` solo en `lib/supabase.ts`, ningún efecto que copie estado (`react-hooks/set-state-in-effect`).
- **Dos versiones en la rama, cada una en su propio commit de release** (`chore(release): vX.Y.Z`, con la subida de `package.json` y la entrada de `CHANGELOG.md` juntas): **v0.38.2** al acabar la tarea 1 y **v0.39.0** al final. Antes de cada una, lee la skill `release`. La rama parte de v0.38.1 (main tras la 0017).
- **No se lanza `pnpm test:e2e` ni se usa `adb` hasta que el tutor lo autorice**: otra sesión está usando las cuentas e2e y el móvil. Las tareas que lo necesitan lo dicen.
- Los fallos nombran la acción en `FAILURE_ACTIONS` (`lib/failures.ts`): «…para leer el diario».
- Los textos de la interfaz son propuestas; se confirman en la revisión de cada tarea. **Ningún ejemplo desagradable** («vómito», «diarrea») en el placeholder ni en la ayuda.
- Commits en Conventional Commits, en minúsculas, en español como el resto del historial.
- Definición de terminado de cada tarea: `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde.

## Puntos de revisión

Cinco casos que el spec implica y que ninguna tarea cubriría sin pedirlo; cada uno tiene su test en la tarea que posee el código:

1. **Una entrada escrita en este móvil y buscada justo después tiene que salir** (la caché no puede quedarse con la lectura vieja). → Tarea 6, `forgets the read when this phone writes`.
2. **Dos entradas a la misma hora en el borde de una página** no pueden perderse ni repetirse. → Tarea 1, `drops a row repeated across pages`.
3. **Una nota con marcas de Markdown** («**Gorbea**») se encuentra por «gorbea» y su fragmento sale sin asteriscos. → Tarea 4, `finds and shows a note through its markdown`.
4. **Un texto que solo tiene espacios** (« ») cuenta como campo vacío, no como una búsqueda que no encuentra nada. → Tarea 4, `treats blank text as no text`.
5. **Una nota larga con la coincidencia al final** da un fragmento que empieza con «…» y la contiene. → Tarea 4, `centres the snippet on a match at the end of a long note`.

---

## Parte 1 · v0.38.2: el calendario lee por páginas

### Task 1: lectura paginada, y el calendario la adopta

**Files:**

- Create: `lib/paging.ts`
- Modify: `lib/events.ts` (`eventsForMonths`, ~l. 802)
- Test: `lib/__tests__/paging.test.ts`, y uno nuevo en `lib/__tests__/events.write.test.ts` (que ya simula `supabase.from`)

**Interfaces:**

- Produces:
  - `export const PAGE_SIZE = 1000;`
  - `export async function readAllPages<T extends { id: string }>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, what: string): Promise<{ rows: T[]; error: string | null }>`, en `lib/paging.ts`. Llama a `page(offset, offset + PAGE_SIZE - 1)` envuelta en `withTimeout(…, what)`. Avanza `offset` **por las filas recibidas**, para en la primera página vacía, descarta ids repetidos conservando la primera aparición, y ante cualquier error devuelve `{ rows: [], error: describeFailure(error, what) }`, nunca una lista a medias. No importa `supabase`: quien llama construye la consulta de cada página.
  - `eventsForMonths` conserva su firma y su `{ events, error }`.

- [ ] **Paso 1: tests de `readAllPages` que fallan**, con una `page` falsa:
  - `reads until an empty page`: páginas de 1000, 1000, 3 y 0 filas → 2003 filas; llamadas con `(0, 999)`, `(1000, 1999)`, `(2000, 2999)` y `(2003, 3002)`.
  - `keeps reading when the server caps lower than asked`: páginas de 500, 500 y 0 → 1000 filas; la segunda llamada es `(500, 1499)`.
  - `drops a row repeated across pages`: el último id de la página 1 repetido al principio de la 2 → aparece una sola vez.
  - `returns no rows when any page fails`: la página 2 trae `error` → `rows` vacío y `error` no nulo.
- [ ] **Paso 2:** `pnpm test lib/__tests__/paging.test.ts` → FAIL (no existe el módulo).
- [ ] **Paso 3:** implementa `readAllPages` en `lib/paging.ts`.
- [ ] **Paso 4:** `pnpm test lib/__tests__/paging.test.ts` → PASS.
- [ ] **Paso 5: test de `eventsForMonths` que falla**, `pages the calendar window in a total order`: el builder simulado registra `.order("occurred_at", { ascending: false })`, `.order("id", { ascending: false })` y `.range(0, 999)`; si la primera página trae 1000 filas, hay una segunda petición.
- [ ] **Paso 6:** reescribe `eventsForMonths` sobre `readAllPages`, construyendo una consulta nueva por página (un builder es una sola petición). Actualiza su docblock: dice «One request for the whole window», y ya no es verdad.
- [ ] **Paso 7:** `pnpm lint && pnpm typecheck && pnpm test` → verde.
- [ ] **Paso 8: commit**

```bash
git add lib/paging.ts lib/events.ts lib/__tests__/paging.test.ts lib/__tests__/events.write.test.ts
git commit -m "fix(calendario): leer la ventana de marcas por páginas, sin perder las que pasan de 1.000"
```

### Task 2: release v0.38.2

- [ ] **Paso 1:** lee `.claude/skills/release/SKILL.md`.
- [ ] **Paso 2:** sube `package.json` a `0.38.2` y escribe la entrada de `CHANGELOG.md`: qué estaba mal (el calendario pedía doce meses en una petición; la API corta en 1.000 filas y una ficha que pasara de ahí, hacia marzo de 2027, perdía marcas sin decirlo) y qué hace ahora. El hook de pre-commit regenera `lib/changelog.generated.ts`.
- [ ] **Paso 3:** `pnpm test` → verde (incluido `changelog.test.ts`).
- [ ] **Paso 4:** `git commit -m "chore(release): v0.38.2"` con `package.json`, `CHANGELOG.md` y `lib/changelog.generated.ts`.

---

## Parte 2 · v0.39.0: el buscador

### Task 3: el texto sin acentos, compartido y con posiciones

**Files:**

- Create: `lib/text.ts`
- Modify: `lib/treatments.ts` (borra su `fold` privado, ~l. 316, e importa el nuevo)
- Test: `lib/__tests__/text.test.ts`

**Interfaces:**

- Produces, en `lib/text.ts`:
  - `export type Range = { start: number; end: number };` (índices sobre el texto **original**, `end` exclusivo)
  - `export function fold(text: string): string`: el mismo cuerpo que hoy tiene `lib/treatments.ts`.
  - `export function searchTerms(text: string): string[]`: lo escrito, partido por espacios, plegado y sin vacíos.
  - `export function findMatches(text: string, terms: string[]): Range[]`: todas las apariciones de todos los términos, ordenadas y fusionadas cuando se solapan. Para traducir posiciones del texto plegado al original, pliega carácter a carácter y guarda el índice de origen de cada carácter plegado.
  - `export function splitByMatches(text: string, matches: Range[]): Array<{ text: string; match: boolean }>`

- [ ] **Paso 1: tests que fallan.** `findMatches("Ha vómitado", ["vomit"])` → `[{ start: 3, end: 8 }]`. `findMatches("200 FfJ Pavo + 70", ["ffj", "pavo"])` → dos rangos. Términos solapados («pic», «picart» en «Picart») → un solo rango `{0, 6}`. `splitByMatches` cubre el texto entero, sin huecos. `searchTerms("  Gorbea   pavo ")` → `["gorbea", "pavo"]`.
- [ ] **Paso 2:** `pnpm test lib/__tests__/text.test.ts` → FAIL.
- [ ] **Paso 3:** implementa; `lib/treatments.ts` importa `fold` y `lib/__tests__/treatments.test.ts` sigue verde sin tocarlo.
- [ ] **Paso 4:** `pnpm test` → PASS.
- [ ] **Paso 5:** `git commit -m "refactor: fold y las coincidencias, en lib/text para los dos buscadores"`

### Task 4: la búsqueda pura sobre entradas y tratamientos

**Files:**

- Create: `lib/search.ts`, `components/ui/eventIcons.ts`
- Modify: `lib/events.ts` (las palabras de cada tipo), `app/(tabs)/index.tsx` (`KINDS` lee palabras e iconos de fuera), `components/ui/index.ts`
- Test: `lib/__tests__/search.test.ts`

**Interfaces:**

- Consumes: `fold`, `searchTerms`, `findMatches`, `Range` (tarea 3); `STOOL_SCALE`, `readStools` (`lib/stools.ts`); `describeTreatment`, `treatmentLabel` (`lib/treatments.ts`); `eventDetail`, `dayKey` (`lib/events.ts`); `parseBlocks` (`lib/markdown.ts`).
- Produces:
  - En `lib/events.ts`: `export const EVENT_KIND_LABELS: Record<EventKind, string>` («Paseo», «Comida», «Medicación», «Incidencia»). `KINDS[k].label` lo lee.
  - En `components/ui/eventIcons.ts`: `export const EVENT_ICONS: Record<EventKind, { icon: LucideIcon; tone?: string }>`, con los iconos y tonos que hoy tiene `KINDS`, como `treatmentIcons.ts`. Exportado desde `components/ui`.
  - En `lib/search.ts`:
    ```ts
    export type SearchKind = EventKind | "treatment";
    export type SearchQuery = { text: string; kind: SearchKind | null };
    export type SearchHit = {
      key: string; // `event:${id}` o `treatment:${id}`
      kind: SearchKind;
      treatmentKind: TreatmentKind | null;
      day: string; // AAAA-MM-DD local
      at: string | null; // occurred_at; null en tratamientos
      title: string;
      titleMatches: Range[];
      reason: { text: string; matches: Range[] } | null;
      durationMinutes: number | null;
    };
    export function searchDiary(
      events: PetEventRow[],
      treatments: PetTreatmentRow[],
      query: SearchQuery,
    ): SearchHit[];
    export function groupByYear(
      hits: SearchHit[],
    ): Array<{ year: number; count: number; data: SearchHit[] }>;
    export function noteSnippet(
      note: string,
      matches: Range[],
      maxChars?: number,
    ): { text: string; matches: Range[] };
    export function plainNote(note: string): string;
    ```
  - Reglas que fija el spec: **«Todos» sin texto → `[]`**; un chip sin texto → todas las de su tipo; con texto, **todos los términos** tienen que estar en el pajar de la entrada: título (`details.what`), nota en texto llano, palabra del tipo y, en un paseo, las `label` de sus kakas. En un tratamiento: nombre, nota y `treatmentLabel`. El título de una entrada es `details.what` o, si no hay, la palabra del tipo; el de un tratamiento, `describeTreatment(row).title`. **Orden:** día descendente; dentro de un día, primero los tratamientos y después las entradas por `occurred_at` descendente. **`reason`**, con esta prioridad: el fragmento de la nota si la nota coincide; las palabras de las kakas («Perfecta · Blanda») si coinciden ellas; si no, el arranque de la nota, o `null` si no hay nota. `maxChars` por defecto 120; un fragmento recortado lleva «…» en el lado recortado.

- [ ] **Paso 1: tests que fallan** en `search.test.ts`: `ignores accents and case` («vomito» encuentra «vómito»); `finds a fragment inside a word` («pic» → «Picart»); `needs every word, in any field` («ffj pavo»); `finds walks by their stools` («diarrea» encuentra el paseo con un 5 y la incidencia); `finds an entry by its kind word`; `lists a whole kind with no text`; `lists nothing for Todos with no text`; `treats blank text as no text`; `finds treatments by name, note and kind`; `puts a day's treatment above its timed entries`; `explains a stool match with the stool words`; `finds and shows a note through its markdown`; `centres the snippet on a match at the end of a long note`; `groups by year with a count`.
- [ ] **Paso 2:** `pnpm test lib/__tests__/search.test.ts` → FAIL.
- [ ] **Paso 3:** saca `EVENT_KIND_LABELS` y `EVENT_ICONS` y haz que `KINDS` los lea (la ruta no cambia de comportamiento). Después implementa `lib/search.ts`.
- [ ] **Paso 4:** `pnpm lint && pnpm typecheck && pnpm test` → verde.
- [ ] **Paso 5:** `git commit -m "feat(buscador): la búsqueda pura sobre entradas y tratamientos"`

### Task 5: el resaltado

**Files:**

- Create: `components/ui/Highlighted.tsx`
- Modify: `global.css` (`@theme`), `components/ui/tokens.ts`, `components/ui/index.ts`

**Interfaces:**

- Consumes: `splitByMatches`, `Range` (tarea 3).
- Produces: `export function Highlighted({ text, matches, className, numberOfLines }: { text: string; matches: Range[]; className?: string; numberOfLines?: number })`: un `Text` con `Text` anidados en los tramos que coinciden. `export const HIGHLIGHT: "weight" | "background" = "background";`: `"weight"` pone `font-semibold text-text-primary` en el tramo y `"background"` pone `bg-highlight`. Token nuevo `--color-highlight` / `colors.highlight` = `#7dd3e840` (Glacier al 25 %). Si en el móvil no se lee bien, se ajusta en el paso 2 de la tarea 9.

- [ ] **Paso 1:** implementa. La lógica ya está probada en `splitByMatches`; aquí solo se pinta. `components/__tests__/class-strings.test.ts` vigila los separadores de clase.
- [ ] **Paso 2:** `pnpm lint && pnpm typecheck && pnpm test` → verde.
- [ ] **Paso 3:** `git commit -m "feat(ui): Highlighted, el texto con sus coincidencias marcadas"`

### Task 6: la lectura del buscador y su caché de sesión

**Files:**

- Create: `lib/searchCache.ts` (sin imports, para que lo puedan llamar todos los que escriben sin crear ciclos), `lib/diaryRead.ts`
- Modify: `lib/events.ts` (lectura nueva y `forgetReads()` tras cada escritura correcta: `logEvent`, `updateEvent`, `startWalk`, `closeWalk`, `closeSharedWalk`, `replayStop`, `deleteEvent`), `lib/treatments.ts` (`logTreatment`, `updateTreatment`, `deleteTreatment`), `lib/auth.tsx` (`signOut` olvida lecturas y búsqueda), `lib/pets.ts` (docblock de `myPetRole`: deja de leerla solo el diálogo del paseo compartido), `lib/failures.ts`
- Test: `lib/__tests__/diaryRead.test.ts`

**Interfaces:**

- Consumes: `readAllPages` (tarea 1), `treatmentsFor`, `myPetRole`, `SearchQuery` (tarea 4).
- Produces:
  - `lib/searchCache.ts`: `export type DiaryRead = { petId: string; events: PetEventRow[]; treatments: PetTreatmentRow[]; role: string | null }`, `cachedRead(petId: string): DiaryRead | null`, `rememberRead(read: DiaryRead): void`, `forgetReads(): void`, `lastSearch(): SearchQuery`, `rememberSearch(query: SearchQuery): void`. Los tipos se importan con `import type`, que no crea ciclo.
  - `lib/events.ts`: `export async function allEventsFor(petId: string): Promise<{ events: PetEventRow[]; error: string | null }>`: `select("*")`, como las demás lecturas de `pet_events`, para que las filas sean `PetEventRow` sin un tipo recortado (las tres columnas de más pesan poco al lado de la nota); orden `occurred_at` y `id` descendentes; sobre `readAllPages(…, "allEventsFor")`.
  - `lib/diaryRead.ts`: `export async function readDiary(petId: string, options?: { fresh?: boolean }): Promise<{ read: DiaryRead | null; error: string | null }>`. Sin `fresh` sirve la caché; si no, lanza las tres lecturas en paralelo, devuelve el primer error (diario, tratamientos, rol, en ese orden) y solo guarda en caché lo que salió entero.
  - `lib/failures.ts`: `allEventsFor: "leer el diario"` en `FAILURE_ACTIONS`, y `petRole` pasa de la lista genérica a `FAILURE_ACTIONS` como `"comprobar tu acceso"`, porque ahora su frase sí se enseña. Ajusta el docblock que lo justificaba.

- [ ] **Paso 1: tests que fallan:** `serves a second read from the cache`; `reads again when fresh`; `does not cache a failed read`; `returns the diary's error before the others`; `keeps one pet's read apart from another's`; `forgets the read when this phone writes` (con `logEvent` y `deleteTreatment` simulados con éxito, el siguiente `readDiary` vuelve a pedir); `keeps the read when a write fails`.
- [ ] **Paso 2:** `pnpm test lib/__tests__/diaryRead.test.ts` → FAIL.
- [ ] **Paso 3:** implementa y engancha `forgetReads()` en cada escritura listada.
- [ ] **Paso 4:** `pnpm lint && pnpm typecheck && pnpm test` → verde (`failures.test.ts` incluido).
- [ ] **Paso 5:** `git commit -m "feat(buscador): leer el diario entero, con caché de sesión que olvidan las escrituras"`

### Task 7: las búsquedas frecuentes

**Files:**

- Create: `lib/frequentSearches.ts`
- Test: `lib/__tests__/frequentSearches.test.ts` (`AsyncStorage` ya está simulado en `jest.setup.ts`)

**Interfaces:**

- Consumes: `fold` (tarea 3).
- Produces:
  - `export type FrequentSearch = { text: string; count: number; lastUsed: number };`
  - `export function recordSearch(list: FrequentSearch[], text: string, now: number): FrequentSearch[]`: ignora textos de menos de 2 caracteres tras recortar; agrupa por `fold`; guarda la última forma escrita; tope de 20, y al pasarse cae la de menos usos y, a igualdad, la más antigua.
  - `export function suggest(list: FrequentSearch[], typed: string, limit = 5): string[]`: con `typed` vacío, las más usadas (desempata la más reciente); con texto, las que empiezan por él una vez plegadas, sin la idéntica.
  - `export function useFrequentSearches(): { suggestions: (typed: string) => string[]; record: (text: string) => void }`: clave `petfile.searches.v1.${session.user.id}` y nada guardado sin sesión. Lee y escribe como `lib/settings.tsx`, tragándose los fallos de disco con un `console.warn`.

- [ ] **Paso 1: tests que fallan:** `counts the same search once whatever its accents`; `ignores a single character`; `keeps twenty, dropping the least used`; `suggests the most used when nothing is typed`; `completes what is being typed`; `keeps each account's searches apart` (dos `userId`, dos claves).
- [ ] **Paso 2:** `pnpm test lib/__tests__/frequentSearches.test.ts` → FAIL.
- [ ] **Paso 3:** implementa.
- [ ] **Paso 4:** `pnpm lint && pnpm typecheck && pnpm test` → verde.
- [ ] **Paso 5:** `git commit -m "feat(buscador): las búsquedas frecuentes, por cuenta y en el móvil"`

### Task 8: la pantalla `/search` y la puerta en el calendario

**Files:**

- Create: `app/search.tsx`, `e2e/search.spec.ts`
- Modify: `app/(tabs)/index.tsx` (fila en la hoja del calendario; `?day=` se limpia una vez aplicado)

**Interfaces:**

- Consumes: todo lo anterior; `Screen` (`scroll={false}`), `ScreenHeader`, `Chip`, `ErrorNote`, `Button`, `NavRow`, `Skeleton`/`LogSkeleton`, `Highlighted`, `EVENT_ICONS`, `TREATMENT_ICONS`, `formatDuration` + `useSettings`.

**La pantalla**, como las seis maquetas del 21-12-2026 con los cambios que pidió el tutor (fecha al estilo de Google Calendar y placeholder sin ejemplos desagradables):

- Cabecera «Buscar», con vuelta a «Diario». Campo con lupa, placeholder **«Monte, pienso, un nombre…»** y etiqueta accesible «Buscar en el diario». Recibe el foco al abrir solo si el texto restaurado está vacío.
- Chips: «Todos», los cuatro tipos con sus iconos y **«Tratamiento», salvo si `read.role === "relative"`**.
- Sin texto y con «Todos»: las sugerencias de `suggest` (tocar una la escribe) y la línea **«Busca en las notas, en lo que comió o le diste y en las kakas de los paseos. Toca un tipo para verlos todos.»**. Al escribir, las sugerencias que completan lo escrito, encima de la lista.
- Leyendo: esqueleto, con campo y chips utilizables. Error: `ErrorNote` + «Reintentar» / «Reconectando…», nunca el estado vacío.
- Sin resultados con texto: **«Nada con «{texto}».»**, y con chip, **«Nada con «{texto}» en {los paseos | las comidas | la medicación | las incidencias | los tratamientos}.»**. Chip sin texto y sin filas: **«Todavía no hay {ningún paseo | ninguna comida | ninguna medicación | ninguna incidencia | ningún tratamiento}.»**.
- `SectionList` con `groupByYear`, cabecera «2026 · 4» fija al desplazar y `RefreshControl` que llama a `readDiary(petId, { fresh: true })`.
- Fila: a la izquierda, mes corto sobre el número del día, **solo en la primera fila de cada día**; glifo con su tono (Paseo y Comida en `textTertiary`, tratamiento en `warning`); título con `Highlighted`; debajo, `reason` con `Highlighted` en dos líneas como mucho; a la derecha, la duración de un paseo. Etiqueta accesible: «{título}, {tipo}, el {d de mes de aaaa}. Abrir el día».
- Tocar una fila: `record(text)` si hay texto, `rememberSearch(query)` y `router.dismissTo(\`/?day=${hit.day}\`)`. El texto y el chip también se recuerdan al salir con la flecha.
- testIDs: `search-field`, `search-kind-all`, `search-kind-{walk|meal|medication|incident|treatment}`, `search-hint`, `search-suggestion-{i}`, `search-loading`, `search-error`, `search-retry`, `search-empty`, `search-list`, `search-year-{aaaa}`, `search-row-{key}`.

**El diario:**

- En la hoja del calendario, encima de `MonthCalendar`: `NavRow` «Buscar en el diario», `testID="calendar-search"`, que hace `setPicking(false)` y `router.push("/search")`.
- `?day=`: tras aplicarlo, `router.setParams({ day: undefined })` desde un efecto, con la forma `handled` de `app/(tabs)/health.tsx` (~l. 160-178). Sin eso, buscar dos veces el mismo día no movería el diario.

- [ ] **Paso 1:** escribe `e2e/search.spec.ts` (léete antes `e2e/AGENTS.md` y `e2e/home-helpers.ts`): `finds an entry without its accents and opens its day`; `lists a whole kind with no text`; `opens the same day twice from two searches`; `finds an entry written a moment ago`; `says it could not read the diary instead of finding nothing` (`page.route` aborta `pet_events`; afirma el texto del error, no solo que lo hay); `offers no treatment chip to a relative` (helpers de `e2e/sharing.ts`); `restores the last search on reopening`. **No lo ejecutes** hasta que el tutor libere las cuentas e2e.
- [ ] **Paso 2:** implementa la pantalla y los cambios del diario.
- [ ] **Paso 3:** `pnpm lint && pnpm typecheck && pnpm test` → verde, y repasa a mano con `pnpm web` que las seis pantallas de las maquetas se ven.
- [ ] **Paso 4:** `git commit -m "feat(buscador): la pantalla /search y su puerta en el calendario"`
- [ ] **Paso 5:** cuando el tutor lo autorice, `pnpm test:e2e` entero → verde. Si algo falla, primero `E2E_WORKERS=1`, como dice `AGENTS.md`.

### Task 9: en el móvil, el resaltado y la release v0.39.0

Necesita el móvil y las cuentas e2e libres: pide permiso antes de empezar.

- [ ] **Paso 1:** lee la skill `android-device`. Instala la dev build (`pnpm android`; `expo-image-manipulator` no cambia, pero hay rutas nuevas) y haz capturas con `adb exec-out screencap -p` de: el calendario con la fila, el buscador vacío con sugerencias, resultados con resaltado en título y en fragmento, el chip Paseo sin texto desplazado (cabecera fija), el error y el tirón.
- [ ] **Paso 2:** el tutor elige entre `HIGHLIGHT = "weight"` y `"background"` mirando las capturas con varios ejemplos. Si se queda con `"weight"`, borra el token `highlight` que ya no usa nadie. Commit `fix(buscador): …` si cambia algo.
- [ ] **Paso 3:** restaura en el teléfono cualquier ajuste que hayas tocado (fuente, giro, apagado de pantalla).
- [ ] **Paso 4:** lee la skill `release`; sube a `0.39.0` y escribe la entrada de `CHANGELOG.md` en la voz de las demás. No cambian ni scripts ni dependencias, así que el README no se toca.
- [ ] **Paso 5:** `pnpm lint && pnpm typecheck && pnpm test` → verde; `git commit -m "chore(release): v0.39.0"`.

### Task 10: lupa, textos, X y un solo resaltado

Tras usarlo en el móvil (22-12-2026); el detalle está en «Revisión tras usarlo en el móvil», en el spec.

- [ ] Lupa en la fila del calendario, textos nuevos, X para borrar, fuera el resaltado en negrita, y su e2e.

### Task 11: buscar por quien pasea y en las tomas

- [ ] `allMealMarksFor` por páginas, nombres y tomas en `DiaryRead`, `forgetReads()` en las escrituras de tomas, `searchDiary` con títulos y tomas, tests y e2e.
- [ ] Después, la Task 9: comprobar en el móvil y sacar la v0.39.0.
