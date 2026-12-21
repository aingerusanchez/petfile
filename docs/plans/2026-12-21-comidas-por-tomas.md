# Las comidas, por tomas — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** la pauta de comidas se define en el perfil y cada toma sale en el diario como un check que se confirma con un toque; «Ha comido poco» y «No ha comido» se dicen en una hoja.

**Architecture:** tres tablas nuevas (`0016`): la pauta con fecha de inicio, sus tomas y una marca única por día y toma. `lib/meals.ts` tiene las reglas puras (pauta vigente, ración, orden en el día, texto de la fila) y las lecturas y escrituras. `lib/dayMeals.ts` es el hook que el diario usa para leerlas; el diario solo mezcla las tomas con sus entradas y las pinta.

**Tech Stack:** Supabase (Postgres, RLS, PostgREST RPC), Expo / React Native, Jest, Playwright.

**Spec:** `docs/specs/2026-12-21-comidas-por-tomas-design.md`

## Global Constraints

- `pet_events` no se toca y ninguna fila existente cambia. Las comidas libres del botón flotante siguen igual.
- Sin pauta, el diario es el de hoy: mismo estado vacío, mismas peticiones salvo una (la lectura de pautas).
- Con la migración sin aplicar la app no se rompe: una lectura de pautas fallida no pinta nada ni dice nada.
- Estados: `eaten`, `partial`, `skipped`. Copia: «Ha comido poco», «No ha comido», «Sin confirmar»; en la hoja «¿Ha comido?» con «Sí», «Poco», «No». Una toma confirmada no lleva palabras.
- «No ha comido» no se guarda sin nota: lo exige la hoja y lo exige un `check` en la tabla.
- Las tomas no llevan hora. Sin color de alarma. El calendario no las conoce.
- Máximo 4 tomas. Gramos diarios entre 1 y 5000 por componente.
- La ración de una toma: gramos diarios / número de tomas, al gramo; comida antes que pienso: «200 g FfJ + 70 g SP salmón». Sin nombre: «200 g de comida + 70 g de pienso».
- «Sin confirmar» sale en días pasados, y hoy desde 60 minutos después de la hora de la toma.
- La migración es `0016_meal_plans.sql`. `lib/database.types.ts` se parchea a mano y su cabecera lo dice, como con `0015`.
- `Text` de `components/ui`; colores de tokens; `TOUCH_TARGET`; sin `style` de función en `Pressable`; sin `any`; Conventional Commits; versión `0.37.0` en un `chore(release)` aparte.

## Review Focus

- Una pauta sin tomas (la forma de «quitar la pauta») no debe pintar tomas ni romper el reparto de la ración (división por cero) → test de `planOn` y `slotRation` (Task 2).
- Una marca cuya posición ya no existe en la pauta corregida se sigue viendo, con el nombre que copió → test de `dayTomas` (Task 2).
- Cambiar de ficha o de día no enseña las tomas de la ficha o del día anterior → el hook guarda `petId` y `day` con las filas y deriva (Task 5); e2e de cambio de día (Task 5).
- Dos móviles marcan la misma toma: una sola fila, sin error → e2e con dos sesiones (Task 6) y test del `23505` (Task 3).
- Una fecha de inicio falsa no reescribe el pasado: la función rechaza un `starts_on` a más de un día de hoy → e2e de políticas (Task 1).

---

### Task 1: migración 0016, tipos y políticas

**Files:**

- Create: `supabase/migrations/0016_meal_plans.sql`
- Modify: `lib/database.types.ts` (tres tablas y la función; cabecera)
- Modify: `e2e/sharing.ts` (`mealsReady()`), `e2e/auth.ts` (`seedE2EMealPlan`)
- Test: `e2e/sharing-policies.spec.ts`

**Interfaces:**

- `pet_meal_plans(id, pet_id, starts_on date, kind text, kibble_name, kibble_grams int, fresh_name, fresh_grams int, created_by, created_at, updated_at)`, `unique (pet_id, starts_on)`. `kind in ('kibble','mixed','fresh')` y los gramos acordes al tipo.
- `pet_meal_plan_slots(plan_id, position smallint 1..4, name text, at time)`, clave `(plan_id, position)`.
- `pet_meal_marks(id, pet_id, day date, slot smallint 1..4, status text, slot_name text, ration text, note text, created_by, created_at, updated_at)`, `unique (pet_id, day, slot)`, `check (status <> 'skipped' or btrim(coalesce(note,'')) <> '')`.
- RPC `save_meal_plan(p_pet_id uuid, p_starts_on date, p_kind text, p_kibble_name text, p_kibble_grams int, p_fresh_name text, p_fresh_grams int, p_slots jsonb) returns uuid`, `security invoker`. `p_slots` es `[{"name": "Desayuno", "at": "10:00"}]`, de 0 a 4. Rechaza con `22023` un `p_starts_on` fuera de `current_date ± 1`.
- Políticas: pauta y tomas las lee cualquier rol y las escriben `owner` y `tutor`; las marcas son las de `pet_events` en `0009` (escriben `owner`, `tutor`, `sitter`; el cuidador solo corrige y borra las suyas). `force_created_by` en pautas y marcas.

- [ ] Escribir la migración con su bloque `do $$` de comprobación (RLS activo en las tres, disparador en las dos).
- [ ] Parchear `lib/database.types.ts`.
- [ ] `mealsReady()` como `walkAuthorNamesReady()`; `seedE2EMealPlan(petId, slots)` por la RPC.
- [ ] Añadir a `e2e/sharing-policies.spec.ts`: un extraño no lee pauta ni marcas ni marca; un familiar lee y no marca; un cuidador marca, corrige la suya y no la de un tutor; la pauta con fecha de hace un mes se rechaza.
- [ ] Commit `feat(db): pautas de comida y marcas de toma (0016)`.

### Task 2: reglas puras en `lib/meals.ts`

**Files:** Create `lib/meals.ts`, `lib/__tests__/meals.test.ts`.

**Interfaces (Produces):**

```ts
export type MealKind = "kibble" | "mixed" | "fresh";
export type MealStatus = "eaten" | "partial" | "skipped";
export type MealSlot = { position: number; name: string; at: string }; // "10:00"
export type MealPlan = {
  id: string;
  startsOn: string;
  kind: MealKind;
  kibbleName: string | null;
  kibbleGrams: number | null;
  freshName: string | null;
  freshGrams: number | null;
  slots: MealSlot[];
};
export type MealMarkRow = Database["public"]["Tables"]["pet_meal_marks"]["Row"];
export type Toma = {
  slot: number;
  name: string;
  /** Minutos desde medianoche; null en una marca huérfana. */
  at: number | null;
  /** La de la marca si la hay; si no, la de la pauta. */
  ration: string | null;
  mark: MealMarkRow | null;
};
export const MAX_SLOTS = 4;
export const MAX_DAILY_GRAMS = 5000;
export function planOn(plans: MealPlan[], day: string): MealPlan | null;
export function slotRation(plan: MealPlan): string | null;
export function dayTomas(plan: MealPlan | null, marks: MealMarkRow[]): Toma[];
export type LogRow =
  { type: "event"; event: PetEventRow } | { type: "toma"; toma: Toma };
export function mergeLog(events: PetEventRow[], tomas: Toma[]): LogRow[];
export function tomaDetail(
  toma: Toma,
  when: { past: boolean; nowMinutes: number },
): string | null;
export function canUntick(mark: MealMarkRow): boolean;
export function defaultSlots(count: number): MealSlot[];
export type MealPlanDraft = {
  kind: MealKind;
  kibbleName: string;
  kibbleGrams: string;
  freshName: string;
  freshGrams: string;
  slots: MealSlot[];
};
export function draftFromPlan(plan: MealPlan | null): MealPlanDraft;
export function validateMealPlan(draft: MealPlanDraft): Record<string, string>;
export function describePlan(plan: MealPlan): {
  kind: string;
  kibble: string | null;
  fresh: string | null;
};
```

- `planOn`: la de `startsOn` más reciente que no sea posterior a `day`; `null` si no hay o si no tiene tomas.
- `dayTomas`: las tomas de la pauta en orden de hora, cada una con su marca por posición; después, las marcas huérfanas con `at: null`.
- `mergeLog`: cada toma va delante de la primera entrada cuya hora local es posterior a la suya; las huérfanas, al final.
- `tomaDetail`: confirmada → la nota, o la ración; poco → «Ha comido poco · » + nota o ración; no → «No ha comido · » + nota; sin marcar → ración, con «Sin confirmar · » delante si `past` o `nowMinutes >= at + 60`.
- `defaultSlots`: 1 «Comida» 09:00 · 2 «Desayuno» 09:00, «Cena» 21:00 · 3 añade «Comida» 14:00 · 4 añade «Merienda» 18:00.

- [ ] Tests primero (cada regla de arriba, más los dos primeros de Review Focus), verlos fallar, implementar, verlos pasar.
- [ ] Commit `feat(comidas): reglas de la pauta y de las tomas del día`.

### Task 3: lecturas y escrituras

**Files:** Modify `lib/meals.ts`, `lib/failures.ts`; Create `lib/__tests__/meals.write.test.ts`.

**Interfaces (Produces):**

```ts
export async function mealPlansFor(
  petId: string,
): Promise<{ plans: MealPlan[]; error: string | null }>;
export async function saveMealPlan(
  petId: string,
  draft: MealPlanDraft,
  today: Date,
): Promise<{ error: string | null }>;
export async function clearMealPlan(
  petId: string,
  plan: MealPlan,
  today: Date,
): Promise<{ error: string | null }>;
export async function mealMarksFor(
  petId: string,
  day: Date,
): Promise<{ marks: MealMarkRow[]; error: string | null }>;
export async function markMeal(
  petId: string,
  day: Date,
  toma: Toma,
  status: MealStatus,
  note: string | null,
): Promise<{ error: string | null; conflict: boolean }>;
export async function updateMealMark(
  id: string,
  petId: string,
  status: MealStatus,
  note: string | null,
): Promise<{ error: string | null }>;
export async function deleteMealMark(
  id: string,
  petId: string,
): Promise<{ error: string | null }>;
export const MARK_MEAL_REFUSED: string; // en lib/failures.ts
```

- `markMeal` es `insert`, nunca `upsert`: un `23505` devuelve `{ error: null, conflict: true }`.
- `updateMealMark` y `deleteMealMark` filtran por `id` y `pet_id`.
- Un rechazo de RLS al marcar dice `MARK_MEAL_REFUSED`.
- Contextos nuevos en `FAILURE_ACTIONS`: `mealPlansFor` «leer la pauta de comidas», `saveMealPlan` «guardar la pauta de comidas», `mealMarksFor` «leer las tomas», `markMeal`/`updateMealMark` «guardar la toma», `deleteMealMark` «desmarcar la toma».

- [ ] Tests: conflicto `23505`, filtros de corrección y borrado, validación antes de la RPC. Implementar. Commit `feat(comidas): leer y escribir pautas y marcas`.

### Task 4: la pauta en el perfil

**Files:** Create `components/ui/MealPlanForm.tsx`; Modify `components/ui/index.ts`, `app/(tabs)/profile.tsx`; Test `e2e/meals.spec.ts`.

- Grupo «Alimentación» tras «Salud y actividad». Leído: filas «Qué come», «Pienso», «Comida», «Tomas» (hora en el formato del ajuste), o «Sin pauta». Botón «Definir la pauta de comidas» / «Editar la pauta de comidas».
- Editando (`Section` gana `"meals"`): `Segmented` del tipo, nombre y gramos diarios de cada componente, `Segmented` del número de tomas (1–4), y por toma nombre + hora (`TextField` con `TimePicker`, 24 h, se ordena al salir del campo). Nota: «Empieza hoy. Los días anteriores no cambian.» `SectionActions`. Con pauta, enlace «Quitar la pauta» con su «¿La quito?».
- testIDs: `profile-group-meals`, `profile-edit-meals`, `profile-meals-value`, `meal-kind-<kind>`, `meal-kibble-name`, `meal-kibble-grams`, `meal-fresh-name`, `meal-fresh-grams`, `meal-count-<n>`, `meal-slot-<n>-name`, `meal-slot-<n>-at`, `profile-meals-clear`.

- [ ] e2e: definir la pauta de Loki y leerla; corregirla el mismo día; quitarla. Implementar. Commit `feat(perfil): la pauta de comidas`.

### Task 5: las tomas en el diario

**Files:** Create `lib/dayMeals.ts`, `components/ui/MealEntry.tsx`; Modify `components/ui/index.ts`, `components/ui/Segmented.tsx` (valor nulo), `app/(tabs)/index.tsx`; Test `e2e/meals.spec.ts`.

**Interfaces:**

```ts
// lib/dayMeals.ts
export function useDayMeals(args: {
  petId: string | null;
  day: Date;
  unasked: number;
  attempt: number;
}): {
  /** null mientras no se sabe; [] sin pauta o con la lectura fallida. */
  tomas: Toma[] | null;
  reread: () => void;
  tick: (toma: Toma) => Promise<"done" | "open-sheet" | { error: string }>;
};
```

- Las pautas se leen al enfocar la pestaña, al volver a la app y con Reintentar, como los tratamientos. Las marcas solo si la ficha tiene alguna pauta, y por día.
- `tick`: sin marca → `markMeal(…, "eaten", null)`; un conflicto relee en silencio. Con marca que `canUntick` → `deleteMealMark`. Si no → `"open-sheet"`.
- `MealEntry`: columna izquierda con el círculo (`Pressable` propio, `TOUCH_TARGET`, `accessibilityRole="checkbox"`), resto de la fila abre la hoja. Glifos: círculo vacío, check, y para poco/no un círculo con su glifo en el tono terciario. testIDs `home-toma-<slot>`, `home-toma-check-<slot>`, `home-toma-detail-<slot>`.
- En el día: `mergeLog(events, tomas)`. Sin filas → el estado vacío de hoy. Con `events` vacío y `tomas === null` → el esqueleto. Título «Registro de hoy» / «Registro».
- Cumpleaños: `BirthdayLine` (icono `Cake` de `colors.accentFocus`, 18, y «{nombre} cumple N años») abre el recuadro en los dos casos; en el estado vacío sustituye a su título. testID `home-birthday`.

- [ ] e2e: con pauta salen las tomas en un día vacío; un toque confirma y otro desmarca; ‹ no arrastra las tomas de hoy; el cumpleaños abre el recuadro. Implementar. Commit `feat(diario): las tomas de la pauta en el día`.

### Task 6: la hoja de la toma

**Files:** Create `components/ui/MealSheet.tsx`; Modify `components/ui/index.ts`, `app/(tabs)/index.tsx`; Test `e2e/meals.spec.ts`.

- Título: el nombre de la toma. `Segmented` «¿Ha comido?» con valor nulo permitido: tocar el elegido lo suelta. Nota con `NOTE_LIMIT` y hueco «Hoy tocaba pollo 🍗». `[Cancelar] [Guardar]`, Guardar apagado sin cambios.
- Guardar: sin marca y sin estado con nota → error «¿Ha comido?»; «No» sin nota → error en la nota «Cuenta qué ha pasado»; marca y ningún estado → borra; marca y estado → corrige; sin marca y estado → `markMeal`, y si hay conflicto la hoja se queda, relee, dice «Ya estaba marcada» y guardar pasa a corregir.
- testIDs: `toma-sheet`, `toma-status-<status>`, `toma-note`, `toma-save`, `toma-cancel`, `toma-conflict`.

- [ ] e2e: «No» exige nota y la fila dice «No ha comido · …»; soltar el estado desmarca; dos sesiones marcan la misma toma y queda una fila. Implementar. Commit `feat(diario): la hoja de la toma`.

### Task 7: documentación y versión

- [ ] PRODUCT.md (entrada del 10-09-2026 sobre las comidas, enmendada), README (Arquitectura, tipos), `docs/supabase-setup.md`, `supabase/AGENTS.md` (las tres tablas y por qué las marcas no son `pet_events`). Commit `docs: …`.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`.
- [ ] `chore(release): v0.37.0` con `package.json` y `CHANGELOG.md`.
- [ ] En el móvil: las dos zonas de toque de la fila, el tamaño de la tarta y la hoja con el teclado abierto.
