# Enfermedades y tomas de medicación — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** una enfermedad se apunta en Salud y se ve en el diario, el calendario y el buscador (v0.41.0); después cuelga de ella una pauta cuyas tomas se marcan en el diario, y Medicación sale del botón flotante (v0.42.0).

**Architecture:** `pet_illnesses` (`0018`) sigue el patrón de `pet_treatments`: `lib/illnesses.ts` tiene reglas y peticiones, un hook la lee para el diario y Salud es el único sitio donde se escribe. `pet_illness_medicines` (`0019`) es la pauta; una toma dada es una fila de `pet_events` con tres columnas nuevas que la enlazan. `lib/doses.ts` decide qué toca y qué está dado; el diario solo mezcla y pinta.

**Tech Stack:** Supabase (Postgres 17.6, RLS, PostgREST), Expo / React Native, Jest, Playwright. Sin dependencias nuevas.

**Spec:** `docs/specs/2026-10-16-illnesses-design.md` (mandan sus «Amendments, 2026-12-22») y `docs/specs/2026-12-22-tomas-de-medicacion-design.md`.

## Global Constraints

- Permisos de `pet_illnesses` y `pet_illness_medicines`: leen `owner`, `tutor` y `sitter`; escriben `owner` y `tutor`; un `relative` no ve nada. Las políticas de `pet_events` no cambian.
- Toda regla que proteja la tabla va en sus políticas o en un `check`, no solo en la app (lección de la `0017`).
- Las migraciones las aplica **el usuario** a mano en el SQL Editor. Nadie propone una `0014`. `lib/database.types.ts` se parchea a mano y su cabecera lo dice.
- Límites: título 80, descripción 2.000, nombre de la medicación 40, cantidad 30, de 1 a 4 horas al día, duración de 1 a 365 días.
- Fechas: `YYYY-MM-DD` comparadas como texto. Nunca `new Date("YYYY-MM-DD")`: `fromDateKey` / `dateKey` de `lib/treatments.ts`.
- **Una lectura fallida o pendiente no pinta nada y no afirma nada.** En las tomas es seguridad: un círculo vacío que no es cierto invita a repetir la dosis.
- Toda escritura de lo que se busca llama a `forgetReads()`.
- Dos puertas quedan abiertas (spec, «Por revisar con el uso»): `medication` sale de `ORDER` y no de `KINDS`, y nada supone que una fila de Medicación tenga pauta.
- `Text` de `components/ui`; colores de `tokens.ts`; `TOUCH_TARGET`; sin `style` de función en `Pressable`; sin `any`; `@supabase/supabase-js` solo en `lib/supabase.ts`; el separador de clases, en la plantilla y no dentro de las comillas.
- Conventional Commits. La versión y el CHANGELOG van solo en su `chore(release)`. Nunca `--no-verify`. Nadie lee ni imprime `.env`.
- Sin push ni PR.

## Review Focus

- **La lectura de las tomas dadas falla o aún no ha llegado:** no puede salir ningún círculo vacío → e2e en Task 10.
- **Se corta la conexión con la toma ya guardada y se vuelve a pulsar:** una sola fila y «Ya estaba apuntada a las 10:05» → test del `23505` en Task 8 y e2e en Task 10.
- **La enfermedad se borró en el otro móvil con la hoja abierta aquí:** guardar no dice «Guardado» → test de cero filas en Task 2.
- **Se cambia de mascota con una hoja abierta:** la corrección no mueve la enfermedad de ficha → test del filtro por `pet_id` en Task 2.
- **El día del cambio de hora:** «el día siguiente» se calcula con partes de calendario y no sumando 24 h → test de `doseInstant` en Task 8.

## Ejecución

- **Antes de Task 1:** este worktree no tiene `node_modules`. `pnpm install` con el Node de `.nvmrc`, y `pnpm lint && pnpm typecheck && pnpm test` en limpio para saber de dónde se parte.
- Con superpowers:subagent-driven-development. Implementan en **Sonnet**, salvo Task 1 y Task 7 (migración y RLS), en **Opus**. La revisión de cada tarea y la final de la rama las hace la sesión.
- **Dos paradas para el usuario:** aplicar la `0018` tras Task 1 y la `0019` tras Task 7. Mientras no estén aplicadas, sus e2e se saltan con el motivo escrito, y ninguna versión se cierra con ellos saltados.
- **e2e por ficheros sueltos** con `E2E_WORKERS=1` y las cuentas libres. La suite entera ya no cabe en los 8 GB de Metro: antes de cada release se pasa por grupos de ficheros, reiniciando el servidor entre grupos.
- El buscador ya está en `main` (v0.40.2) y esta rama sale de ahí: no hay orden de fusión que decidir.

## Ficheros

| Fichero                                                                     | Responsabilidad                                            |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `supabase/migrations/0018_illnesses.sql`, `0019_illness_doses.sql`          | Tablas, `check`, políticas y su comprobación               |
| `lib/illnesses.ts`                                                          | Reglas y peticiones de una enfermedad                      |
| `lib/dayIllnesses.ts`                                                       | Hook: las enfermedades para el diario y el calendario      |
| `lib/doses.ts`                                                              | La pauta, qué toma toca, a qué instante pertenece una hora |
| `lib/dayDoses.ts`                                                           | Hook: las tomas del día y marcarlas                        |
| `components/ui/IllnessSheet.tsx`                                            | Lectura, formulario y borrado; en v0.42.0, la pauta        |
| `components/ui/MedicineForm.tsx`                                            | Formulario de una medicación, dentro de esa hoja           |
| `components/ui/DoseEntry.tsx`, `DoseSheet.tsx`                              | La fila de una toma y la hoja que confirma su hora         |
| `lib/events.ts`, `components/ui/MonthCalendar.tsx`                          | Segundo motivo del punto rojo                              |
| `lib/meals.ts` (`mergeLog`)                                                 | Las tomas pendientes entran en el registro                 |
| `lib/search.ts`, `lib/diaryRead.ts`, `lib/searchCache.ts`, `app/search.tsx` | La clase «Enfermedad»                                      |
| `app/(tabs)/health.tsx`, `app/(tabs)/index.tsx`                             | Las dos pantallas                                          |

---

## v0.41.0 — la enfermedad

### Task 1: migración 0018, tipos y políticas (Opus)

**Files:**

- Create: `supabase/migrations/0018_illnesses.sql`
- Modify: `lib/database.types.ts`, `e2e/sharing.ts`, `e2e/auth.ts`
- Test: `e2e/sharing-policies.spec.ts`

**Interfaces — Produces:**

- Tabla `pet_illnesses` y su tipo en `Database["public"]["Tables"]`.
- `illnessesReady(): Promise<Readiness>`, copia de `mealsReady()` sobre `pet_illnesses`.
- `seedE2EIllnesses(petId: string, rows: { startedOn: string; title: string; description?: string | null }[]): Promise<string[]>`, que devuelve los ids en orden.

- [ ] **Step 1: escribir la migración**

```sql
create table public.pet_illnesses (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets (id) on delete cascade,
  started_on date not null,
  title text not null
    check (btrim(title) <> '' and char_length(title) <= 80),
  description text
    check (description is null or char_length(description) <= 2000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pet_illnesses_pet_started_idx
  on public.pet_illnesses (pet_id, started_on desc);
```

Con la estructura de `0016`: cabecera con el porqué, RLS activo, `revoke all` a `anon` y `authenticated` y después `grant select, insert, update, delete` a `authenticated`, disparador `force_created_by` y cuatro políticas con `public.pet_role(pet_id)`. `with check` de `insert` y de `update` añade `and started_on <= current_date + 1`; el día de margen es el huso de la casa frente al UTC del servidor. El bloque `do $$` comprueba RLS activo, el disparador, que hay cuatro políticas y que las dos de escritura nombran `started_on` en su `with_check`.

- [ ] **Step 2: parchear los tipos.** `Row`, `Insert`, `Update` y `Relationships`, y un párrafo en la cabecera como el de la `0016`.

- [ ] **Step 3: sonda, sembrador y tests de políticas.** `test.describe("las enfermedades — quién lee y quién escribe")`, con la forma del de las comidas (`stage(role)`, `REFUSED`, `CHECK = "23514"`):
  - `un extraño y un familiar no ven la enfermedad ni la escriben`: `select` da `[]` sin error; `insert` da `REFUSED`; tras `update` y `delete`, el título leído por la dueña no ha cambiado.
  - `un cuidador la lee y no la escribe`: `select` da una fila; lo demás, como arriba.
  - `un tutor la crea, la corrige y la borra`: sin errores, y `created_by` es su id aunque declare otro.
  - `nadie fecha una enfermedad en el futuro`: `insert` y `update` a dentro de 3 días dan `REFUSED`, también a la dueña; con la fecha de hoy entra.
  - `un título en blanco o una descripción de 2001 caracteres no entran`: `CHECK` en los dos.

- [ ] **Step 4: comprobar**

Run: `pnpm typecheck && pnpm lint && pnpm test` → pasan.

- [ ] **Step 5: Commit** `feat(db): la tabla de enfermedades y quién la ve (0018)`

- [ ] **Step 6: PARADA — el usuario aplica `0018_illnesses.sql`.** Después: `E2E_WORKERS=1 pnpm test:e2e e2e/sharing-policies.spec.ts` → pasa sin tests saltados por la `0018`.

### Task 2: `lib/illnesses.ts`

**Files:**

- Create: `lib/illnesses.ts`
- Modify: `lib/failures.ts`
- Test: `lib/__tests__/illnesses.test.ts`, `lib/__tests__/illnesses.write.test.ts`

**Interfaces — Produces:**

```ts
export type PetIllnessRow =
  Database["public"]["Tables"]["pet_illnesses"]["Row"];
export type IllnessDraft = {
  title: string;
  startedOn: string | null;
  description: string;
};
export const ILLNESS_TITLE_LIMIT = 80;
export const ILLNESS_DESCRIPTION_LIMIT = 2000;
export function draftFromIllness(
  row: PetIllnessRow | null,
  today: Date,
): IllnessDraft;
export function validateIllness(
  draft: IllnessDraft,
  today: Date,
): { title?: string; startedOn?: string };
export function illnessesOn(rows: PetIllnessRow[], day: Date): PetIllnessRow[];
export function illnessesSince(
  rows: PetIllnessRow[],
  since: string,
): PetIllnessRow[];
export function illnessesFor(
  petId: string,
): Promise<{ illnesses: PetIllnessRow[]; error: string | null }>;
export function saveIllness(
  petId: string,
  draft: IllnessDraft,
  today: Date,
  id?: string,
): Promise<{ illness: PetIllnessRow | null; error: string | null }>;
export function deleteIllness(id: string): Promise<{ error: string | null }>;
```

En `lib/failures.ts`: `illnessesFor: "leer las enfermedades"`, `saveIllness: "guardar la enfermedad"`, `deleteIllness: "borrar la enfermedad"`, y `ILLNESS_NOT_SAVED = "No se ha guardado: la enfermedad ya no está, o tu acceso no deja cambiarla."`.

- [ ] **Step 1: tests de las reglas**

```ts
const today = new Date(2026, 11, 22);
const draft = { title: "Vómitos", startedOn: "2026-12-21", description: "" };

it("asks for a title and a day that has happened", () => {
  expect(validateIllness(draft, today)).toEqual({});
  expect(validateIllness({ ...draft, title: "   " }, today)).toEqual({
    title: "¿Qué tiene?",
  });
  expect(validateIllness({ ...draft, startedOn: null }, today)).toEqual({
    startedOn: "¿Qué día empezó?",
  });
  expect(validateIllness({ ...draft, startedOn: "2026-12-23" }, today)).toEqual(
    {
      startedOn: "¿Todavía no ha pasado?",
    },
  );
});

it("starts a new one today and reopens a stored one as it is", () => {
  expect(draftFromIllness(null, today)).toEqual({
    title: "",
    startedOn: "2026-12-22",
    description: "",
  });
  expect(draftFromIllness(row({ description: null }), today).description).toBe(
    "",
  );
});
```

`illnessesOn`: solo las del día, por `created_at` y luego `id`, como `treatmentsOn`. `illnessesSince("2026-01-01")`: entra la del `2026-01-01` y no la del `2025-12-31`.

- [ ] **Step 2: tests de las peticiones**, con el mock de `meals.write.test.ts`:
  - `inserts trimmed, and an empty description as null`.
  - `corrects by id and by pet`: el `update` filtra con `eq("id", …)` y `eq("pet_id", …)`, y manda `updated_at`.
  - `a correction that touches no row is not a save`: `{ data: [], error: null }` → `{ illness: null, error: ILLNESS_NOT_SAVED }` y no se llama a `forgetReads`.
  - `forgets the search's reads after a write that landed`: en guardar y en borrar.

- [ ] **Step 3:** `pnpm test lib/__tests__/illnesses` → FAIL, falta el módulo.
- [ ] **Step 4: implementar.** `insert` y `update` terminan en `.select("*")` y leen la primera fila. `illnessesFor` ordena por `started_on` y `created_at`, descendente. Lo demás, con la forma de `lib/treatments.ts`.
- [ ] **Step 5:** el mismo comando → PASS; `pnpm typecheck && pnpm lint`.
- [ ] **Step 6: Commit** `feat(salud): reglas y peticiones de las enfermedades`

### Task 3: Salud

**Files:**

- Create: `components/ui/IllnessSheet.tsx`
- Modify: `components/ui/eventIcons.ts`, `components/ui/index.ts`, `app/(tabs)/health.tsx`, `lib/events.ts` y `lib/failures.ts` (fuera `incidentsFor`)
- Test: `e2e/health.spec.ts`

**Interfaces:**

- Consumes: Task 2; `myPetRole(petId)` de `lib/pets.ts`.
- Produces: `ILLNESS_ICON = { icon: Thermometer, tone: colors.error }` en `eventIcons.ts`; la ruta `/health?illness=<id>`; y

```ts
export function IllnessSheet(props: {
  petId: string;
  today: Date;
  existing: PetIllnessRow | null;
  canEdit: boolean;
  onClose: () => void;
  onChanged: (message: string) => void; // guardado: la hoja sigue abierta
  onDeleted: (message: string) => void;
  onFailed: (message: string) => void;
}): React.JSX.Element;
```

- [ ] **Step 1: e2e.** Reescribir `reads the illnesses back, and each one leads to its day` y añadir, con ids `health-illnesses`, `health-illness-<id>`, `health-add-illness`, `illness-sheet`, `illness-title`, `illness-on`, `illness-description`, `illness-save`, `illness-edit`, `illness-close`, `illness-delete`, `illness-delete-confirm`:
  - `writes an illness and leaves it open to read`: se rellena el título y la descripción `## Pauta\n\n1. Flora`; al guardar, la hoja sigue abierta en lectura, contiene «Flora» y no «##». Al cerrarla, la fila está en `health-illnesses`.
  - `opens a stored illness to read, and corrects it behind «Editar»`: `illness-title` no existe hasta pulsar `illness-edit`.
  - `asks before deleting an illness`.
  - `lists no incidents under ENFERMEDADES`: con una incidencia sembrada, la sección enseña su texto vacío.
  - `?illness= opens that one, once`: calcado de `tapping a treatment opens its own sheet in Salud, once`; con un id que no existe no abre nada y el parámetro se limpia igual.
- [ ] **Step 2: la hoja.** Tres caras en un `Sheet`:
  - **Lectura** (de salida si hay `existing`): título, «Desde el 21 de diciembre», `Markdown` de la descripción, «Cerrar» y «Editar». Sin `canEdit`, solo «Cerrar».
  - **Formulario:** «QUÉ TIENE» (marcador «Vómitos y diarrea»), «DESDE» (`DateField`, solo pasado) y «QUÉ HA DICHO EL VETERINARIO» (multilínea, `limit={ILLNESS_DESCRIPTION_LIMIT}`, `MarkdownHelp`), con `FormActions`. Los errores salen al intentar guardar. Al guardar vuelve a lectura con la fila que devolvió `saveIllness`. Cancelar cierra la hoja si es nueva y vuelve a lectura si no.
  - **Borrar**, al pie del formulario: enlace, y después «¿La borro?» con «No» y «Sí, bórrala», como `entry-delete`.
- [ ] **Step 3: la pantalla.** La lectura de Salud cambia `incidentsFor` por `illnessesFor` y añade `myPetRole`.
  - ENFERMEDADES va detrás de PRÓXIMOS TRATAMIENTOS: entera, de la más nueva a la más antigua, cada fila con título, fecha y descripción a tres líneas.
  - Vacía: «Aquí va lo que diga el veterinario: qué tiene y la pauta a seguir.»
  - Si su lectura falla, la sección no se pinta y el error entra en `dataError`.
  - Con `role === "relative"` tampoco se pinta: el texto vacío le mentiría.
  - `canEdit` es falso solo para `sitter` y `relative`; con el rol sin leer se deja probar y decide la base. El botón «Enfermedad» sale con `canEdit`.
  - `?illness=` repite la máquina de `?treatment=`, con su propio `handled`.
- [ ] **Step 4: borrar `incidentsFor`**, su acción en `failures.ts` y su comentario. `grep -rn incidentsFor lib app components` no devuelve nada.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test`, y `E2E_WORKERS=1 pnpm test:e2e e2e/health.spec.ts` → pasan.
- [ ] **Step 6: Commit** `feat(salud): las enfermedades se apuntan y se leen en su sección`

### Task 4: el diario y el calendario

**Files:**

- Create: `lib/dayIllnesses.ts`, `e2e/diary-illnesses.spec.ts`
- Modify: `lib/events.ts`, `components/ui/MonthCalendar.tsx`, `app/(tabs)/index.tsx`
- Test: `lib/__tests__/events.test.ts`, `e2e/home-calendar.spec.ts`

**Interfaces — Produces:**

```ts
// lib/events.ts
type DaySummary = { /* lo de hoy */ hasIllness: boolean };
summariseMonth(events, treatments = [], illnesses: Pick<PetIllnessRow, "started_on">[] = []);
marksForMonths(events, treatments, illnesses: PetIllnessRow[], day, months);

// lib/dayIllnesses.ts
export function useDayIllnesses(args: {
  petId: string | null;
  day: Date;
  unasked: number;
}): { all: PetIllnessRow[]; onDay: PetIllnessRow[]; reread: () => void };
```

- [ ] **Step 1: tests del resumen**
  - `an illness marks the day it started, and only that one`: `hasIllness: true`, `hasIncident: false`, `walkedMinutes: 0`.
  - `an illness before the window marks nothing`: con `months = 12`, la del último día antes de `monthsBackStart` no está en el mapa.
  - `nothing is marked until the events have been read`: `events = null` y una enfermedad → mapa vacío.
  - Añadir `hasIllness: false` a los objetos esperados que ya existen.
- [ ] **Step 2:** `pnpm test lib/__tests__/events.test.ts` → FAIL. Implementar → PASS.
- [ ] **Step 3: el calendario.** El punto rojo sale con `hasIncident || hasIllness`, con el mismo `testID`. Al hablar, «con incidencia» y «con enfermedad», cada una si toca. La leyenda dice «Incidencia o enfermedad».
- [ ] **Step 4: el hook.** Lee al enfocar, al volver a la app (`unasked`) y con `reread`; la forma es la de `readTreatments` y la propiedad de las filas va dentro del estado (`petId`). Un fallo conserva las filas de esa ficha para `all` y deja `onDay` vacío.
- [ ] **Step 5: la pantalla.** `Group` `home-illnesses`, título «Enfermedades», encima de `home-treatments`: por fila, `ILLNESS_ICON` en rojo, título, descripción a tres líneas y chevron hacia `/health?illness=<id>` (`home-illness-<id>`). Nada mientras no se ha leído, si no hay o si falla. `reload` llama también a su `reread`, y `marksForMonths` recibe `all`.
- [ ] **Step 6: e2e** en `diary-illnesses.spec.ts`:
  - `shows on the day it started, above the treatments, and on no other`.
  - `opens its sheet in Salud`.
  - `a failed read draws no section and leaves the log alone`.
  - `the calendar gives it the red dot and says «con enfermedad»`: `calendar-mark-incident` una vez.

  En `home-calendar.spec.ts`, la leyenda pasa a «Incidencia o enfermedad».

- [ ] **Step 7:** lint, typecheck, test y `E2E_WORKERS=1 pnpm test:e2e e2e/diary-illnesses.spec.ts e2e/home-calendar.spec.ts e2e/diary-treatments.spec.ts` → pasan.
- [ ] **Step 8: Commit** `feat(diario): la enfermedad sale el día que empezó, y en el calendario`

### Task 5: el buscador

**Files:**

- Modify: `lib/search.ts`, `lib/diaryRead.ts`, `lib/searchCache.ts`, `app/search.tsx`, `components/ui/SearchRow.tsx`
- Test: `lib/__tests__/search.test.ts`, `lib/__tests__/diaryRead.test.ts`, `e2e/search.spec.ts`

**Interfaces — Produces:** `SearchKind = EventKind | "treatment" | "illness"`; `DiaryRead.illnesses: PetIllnessRow[]`; claves `illness:<id>`.

- [ ] **Step 1: tests**
  - `finds an illness by its title and by its description`: «giardias» en la descripción → un resultado con `kind: "illness"`, `day: started_on`, `at: null` y el fragmento resaltado.
  - `the illness chip lists them all, and only them`.
  - `within a day: illnesses, treatments, meals, then the timed entries`.
  - En `diaryRead`: son seis lecturas; el primer error sale en el orden diario, tratamientos, enfermedades, comidas, nombres, rol.
- [ ] **Step 2:** `pnpm test lib/__tests__/search.test.ts lib/__tests__/diaryRead.test.ts` → FAIL. Implementar con `illnessHit`, hermana de `treatmentHit`; la palabra de la clase es «Enfermedad» → PASS.
- [ ] **Step 3: la pantalla.** Chip «Enfermedad» (`search-kind-illness`) detrás de «Tratamiento», y los dos ocultos para `relative`; un chip recordado de otra sesión se lee como «Todos». `KIND_WORDS.illness = { within: "las enfermedades", none: "ninguna enfermedad" }`. La fila usa `ILLNESS_ICON`.
- [ ] **Step 4: e2e.** `finds an illness and opens the day it started`; y `offers no treatment chip to a relative` comprueba también `search-kind-illness`.
- [ ] **Step 5:** lint, typecheck, test y `E2E_WORKERS=1 pnpm test:e2e e2e/search.spec.ts` → pasan.
- [ ] **Step 6: Commit** `feat(buscador): las enfermedades se encuentran por lo que se escribió`

### Task 6: documentación y v0.41.0

**Files:** `PRODUCT.md`, `DESIGN.md`, `README.md`, `supabase/AGENTS.md`, `CHANGELOG.md`, `package.json`, `lib/changelog.generated.ts`

- [ ] **Step 1: documentos.**
  - PRODUCT.md, entrada «An illness is an episode…»: resuelta, con tres campos, sin fecha de fin ni estado, y la frontera «el diario cuenta lo que pasa, Salud lo que se decide».
  - DESIGN.md: el punto rojo tiene dos motivos, y las palabras de la leyenda.
  - README: tabla de ficheros (`illnesses.ts`, `dayIllnesses.ts`), Arquitectura con la `0018` y el rango `0007`–`0018`, y el apunte de los parches de `database.types.ts`.
  - `supabase/AGENTS.md`: un párrafo con la matriz y por qué la fecha va en las políticas.
  - Commit `docs: las enfermedades en producto, diseño y arquitectura`.
- [ ] **Step 2: comprobar.** `pnpm lint && pnpm typecheck && pnpm test`, y la suite e2e por grupos → todo pasa.
- [ ] **Step 3: release** con la skill `release`: `package.json` a `0.41.0` y su entrada. Dice sin rodeos que las incidencias dejan de salir en Salud, y que se encuentran por el punto rojo o con el chip «Incidencia» del buscador. Commit `chore(release): v0.41.0`.

---

## v0.42.0 — las tomas

### Task 7: migración 0019, tipos y políticas (Opus)

**Files:**

- Create: `supabase/migrations/0019_illness_doses.sql`
- Modify: `lib/database.types.ts`, `e2e/sharing.ts`, `e2e/auth.ts`, y las filas de prueba de `lib/__tests__/{events,meals,search}.test.ts`
- Test: `e2e/sharing-policies.spec.ts`

**Interfaces — Produces:**

- Tabla `pet_illness_medicines`; columnas `medicine_id`, `dose_slot` y `dose_day` en `pet_events`.
- En los tipos, `times: (string | null)[]`. El generador escribiría `string[]`; la cabecera lo avisa.
- `dosesReady(): Promise<Readiness>`.
- `seedE2EMedicines(petId: string, illnessId: string, rows: { name: string; amount?: string | null; times: (string | null)[]; startsOn: string; endsOn?: string | null }[]): Promise<string[]>`.
- `seedE2EEvents` acepta por fila `dose?: { medicineId: string; slot: number; day: string }`.

- [ ] **Step 1: escribir la migración**

```sql
alter table public.pet_illnesses
  add constraint pet_illnesses_id_pet_key unique (id, pet_id);

create table public.pet_illness_medicines (
  id uuid primary key default gen_random_uuid(),
  illness_id uuid not null,
  pet_id uuid not null references public.pets (id) on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 40),
  amount text check (amount is null or char_length(amount) <= 30),
  -- La posición es la identidad de la toma; un nulo es el hueco de una quitada.
  times time[] not null check (
    array_ndims(times) = 1
    and cardinality(times) between 1 and 4
    and cardinality(array_remove(times, null)) >= 1
  ),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on >= starts_on),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pet_id),
  foreign key (illness_id, pet_id)
    references public.pet_illnesses (id, pet_id) on delete cascade
);
create index pet_illness_medicines_illness_idx
  on public.pet_illness_medicines (illness_id, pet_id);
create index pet_illness_medicines_pet_idx
  on public.pet_illness_medicines (pet_id);

alter table public.pet_events
  add column medicine_id uuid,
  add column dose_slot smallint check (dose_slot between 1 and 4),
  add column dose_day date,
  add constraint pet_events_medicine_fkey foreign key (medicine_id, pet_id)
    references public.pet_illness_medicines (id, pet_id)
    on delete set null (medicine_id),
  add constraint pet_events_dose_complete check (
    medicine_id is null
    or (kind = 'medication' and dose_slot is not null and dose_day is not null)
  ),
  add constraint pet_events_dose_near check (
    medicine_id is null
    or abs((occurred_at at time zone 'UTC')::date - dose_day) <= 1
  ),
  add constraint pet_events_dose_once unique (medicine_id, dose_day, dose_slot);
create index pet_events_dose_day_idx
  on public.pet_events (pet_id, dose_day) where dose_day is not null;
```

Para la tabla nueva: RLS, permisos, disparador y cuatro políticas como en la `0018`, sin regla de fecha (una pauta puede empezar mañana). La cabecera explica por qué la toma es una entrada y la comida no, por qué `set null` nombra una sola columna y por qué el `check` va en un solo sentido. El bloque `do $$` comprueba RLS, disparador, las cuatro políticas y las cuatro restricciones con nombre de `pet_events`.

- [ ] **Step 2: tipos y filas de prueba.** Las filas de `PetEventRow` de los tests ganan `medicine_id: null, dose_slot: null, dose_day: null`.
- [ ] **Step 3: tests de políticas**, `test.describe("las tomas — quién escribe la pauta y quién la marca")`:
  - `un familiar no ve la pauta y sí la toma dada`.
  - `un cuidador lee la pauta, marca una toma y corrige la suya, y no cambia la pauta`.
  - `dos personas marcan la misma toma y queda una`: la segunda da `23505`; hay una fila.
  - `una toma no apunta a la pauta de otra ficha`: `23503`.
  - `borrar la enfermedad borra su pauta y deja la toma en el diario`: la fila sigue, con `medicine_id: null` y su `details.what`.
  - `borrar la ficha con tomas dadas funciona`.
  - `solo una medicación puede ser una toma, y con su día`: `CHECK` con `kind: "meal"`, sin `dose_day` y con `dose_day` a tres días de `occurred_at`.
- [ ] **Step 4:** `pnpm typecheck && pnpm lint && pnpm test` → pasan.
- [ ] **Step 5: Commit** `feat(db): la pauta de una enfermedad y sus tomas (0019)`
- [ ] **Step 6: PARADA — el usuario aplica `0019_illness_doses.sql`.** Después, `sharing-policies.spec.ts` entero → pasa sin saltos.

### Task 8: `lib/doses.ts`

**Files:**

- Create: `lib/doses.ts`
- Modify: `lib/failures.ts`, `lib/meals.ts` (`mergeLog`, `LogRow`)
- Test: `lib/__tests__/doses.test.ts`, `lib/__tests__/doses.write.test.ts`, `lib/__tests__/meals.test.ts`

**Interfaces — Produces:**

```ts
export type Medicine = {
  id: string;
  illnessId: string;
  name: string;
  amount: string | null;
  /** «HH:MM» por posición; null es una hora quitada. */
  times: (string | null)[];
  startsOn: string;
  /** Incluido. Null: hasta que alguien la termine. */
  endsOn: string | null;
};
export type MedicineDraft = {
  name: string;
  amount: string;
  times: (string | null)[];
  startsOn: string | null;
  days: string;
};
export type Dose = {
  medicineId: string;
  slot: number; // posición + 1
  name: string;
  amount: string | null;
  day: string;
  at: number; // minutos desde medianoche, la hora prevista
  given: PetEventRow | null;
  pending?: boolean;
};

export const MEDICINE_NAME_LIMIT = 40;
export const MEDICINE_AMOUNT_LIMIT = 30;
export const MAX_DOSES = 4;
export const MAX_COURSE_DAYS = 365;

export function draftFromMedicine(
  medicine: Medicine | null,
  today: Date,
): MedicineDraft;
export function validateMedicine(draft: MedicineDraft): Record<string, string>;
export function addTime(
  times: (string | null)[],
  at: string,
): (string | null)[];
export function removeTime(
  times: (string | null)[],
  index: number,
): (string | null)[];
export function courseEnd(startsOn: string, days: string): string | null;
export function doseLabel(medicine: Pick<Medicine, "name" | "amount">): string;
export function dayDoses(
  medicines: Medicine[],
  given: PetEventRow[],
  day: string,
): Dose[];
export function settleDoses(
  doses: Dose[],
  events: PetEventRow[],
  day: string,
): { events: PetEventRow[]; rows: Dose[] };
export function doseTap(dose: Dose, now: Date): "now" | "sheet";
export function doseInstant(
  text: string,
  dose: Dose,
  now: Date,
): { at: Date; nextDay: boolean } | null;
export function doseState(
  dose: Dose,
  when: { past: boolean; nowMinutes: number },
  format: "24h" | "12h",
): string | null;

export function medicinesFor(
  petId: string,
): Promise<{ medicines: Medicine[]; error: string | null }>;
export function dosesFor(
  petId: string,
  day: string,
): Promise<{ given: PetEventRow[]; error: string | null }>;
export function saveMedicine(
  petId: string,
  illnessId: string,
  draft: MedicineDraft,
  id?: string,
): Promise<{ error: string | null }>;
export function endMedicine(
  medicine: Medicine,
  petId: string,
  today: Date,
): Promise<{ error: string | null }>;
export function giveDose(
  petId: string,
  dose: Dose,
  at: Date,
  note: string | null,
): Promise<{
  error: string | null;
  already: PetEventRow | null;
  conflict: boolean;
}>;
```

`LogRow` gana `{ type: "dose"; dose: Dose }`; `mergeLog(events, tomas, doses: Dose[] = [])`.

En `lib/failures.ts`: `medicinesFor: "leer la pauta"`, `saveMedicine: "guardar la medicación"`, `endMedicine: "terminar la medicación"`, `dosesFor: "leer las tomas"`, `giveDose: "guardar la toma"`, y `MEDICINE_GONE = "Esa medicación ya no está en la pauta."`.

- [ ] **Step 1: tests de la pauta**

```ts
it("never moves a dose to another position", () => {
  expect(addTime(["16:00"], "08:00")).toEqual(["16:00", "08:00"]);
  expect(removeTime(["10:00", "22:00"], 0)).toEqual([null, "22:00"]);
  // Al final mientras quepa: el hueco pudo darse hoy con la hora de antes.
  expect(addTime([null, "22:00"], "16:00")).toEqual([null, "22:00", "16:00"]);
  expect(addTime([null, "10:00", "14:00", "22:00"], "08:00")).toEqual([
    "08:00",
    "10:00",
    "14:00",
    "22:00",
  ]);
});

it("counts the first day in the course", () => {
  expect(courseEnd("2026-12-21", "7")).toBe("2026-12-27");
  expect(courseEnd("2026-12-21", "")).toBeNull();
});
```

`validateMedicine`: nombre vacío, «¿Qué medicación es?»; hora que `parseClock` no entiende, «Escríbela como 09:15»; hora repetida, «Ya hay otra toma a esa hora»; días fuera de 1–365, «De 1 a 365 días»; sin fecha, «¿Desde qué día?». Claves: `name`, `time-<index>`, `startsOn`, `days`.

- [ ] **Step 2: tests de qué toca.** `dayDoses`:
  - Con `[10:00, 22:00]` desde el 21 hasta el 27: dos tomas el 21 y el 27, ninguna el 20 ni el 28; con `endsOn: null`, dos el 20-01-2027.
  - Un nulo en `times` no da toma, y las demás conservan su `slot`.
  - Una marca con `dose_slot: 2` da por dada la de las 22:00 y no la de las 10:00, también si la hora de la posición 2 pasó a 21:00.
  - Orden: hora, y a igual hora, nombre.

- [ ] **Step 3: tests de `settleDoses`.** La lectura del día y la de las tomas llegan por separado, y ninguna carrera puede enseñar dos veces una toma ni perderla:
  - Pendiente → sale en `rows`.
  - Dada el mismo día → no sale en `rows`; su fila sale una vez en `events`, en orden de hora, la traiga una lectura, la otra o las dos.
  - De ayer y dada hoy a las 00:20, en la página de ayer → sale en `rows` con `given` y no entra en `events`.

- [ ] **Step 4: tests del reloj**

```ts
const dose = { ...flora, day: "2026-12-21", at: 23 * 60 + 30, given: null };
const past = new Date(2026, 11, 22, 9, 0);

it("reads an hour past midnight on the day after the course's", () => {
  expect(doseInstant("00:20", dose, past)).toEqual({
    at: new Date(2026, 11, 22, 0, 20),
    nextDay: true,
  });
  expect(doseInstant("23:10", dose, past)?.nextDay).toBe(false);
  // El día siguiente aún no ha pasado: no se elige un instante futuro.
  expect(doseInstant("08:00", dose, new Date(2026, 11, 21, 23, 40))).toEqual({
    at: new Date(2026, 11, 21, 8, 0),
    nextDay: false,
  });
  expect(doseInstant("25:00", dose, past)).toBeNull();
});

it("moves to the next day by the calendar when the clocks change", () => {
  // El 25 de octubre de 2026 dura 25 horas: sumar 24 caería en el mismo día.
  const night = { ...dose, day: "2026-10-25" };
  expect(doseInstant("00:20", night, new Date(2026, 9, 26, 9, 0))?.at).toEqual(
    new Date(2026, 9, 26, 0, 20),
  );
});

it("takes one tap within two hours of the planned one, whatever the page", () => {
  expect(doseTap(dose, new Date(2026, 11, 22, 0, 20))).toBe("now");
  expect(doseTap(dose, new Date(2026, 11, 21, 21, 30))).toBe("now");
  expect(doseTap(dose, new Date(2026, 11, 21, 21, 29))).toBe("sheet");
  expect(doseTap(dose, past)).toBe("sheet");
});
```

`doseState`: null antes de su hora más 60 minutos; «sin confirmar» después y en un día pasado; con `given` del día siguiente, «dada a las 00:20 del día siguiente», con la hora en el formato pedido.

- [ ] **Step 5: test de `mergeLog`.** `puts a pending dose after the meal of the same minute`: desayuno a las 10:00 y toma a las 10:00 → `toma`, `dose`; una entrada de las 10:00 sigue delante de las dos. Los tests que ya existen no cambian.

- [ ] **Step 6: tests de las peticiones**
  - `writes a dose as a medication entry that copies its words`: `insert` en `pet_events` con `kind: "medication"`, `details: { what: "Flora · 1 sobre" }`, `medicine_id`, `dose_slot`, `dose_day` y `occurred_at`.
  - `a dose somebody already gave answers with theirs`: `23505` → lee la fila por `medicine_id`, `dose_day` y `dose_slot` y la devuelve en `already`, con `conflict: true` y `error: null`. Si esa lectura falla, `already: null` y `conflict: true`.
  - `23503` → `MEDICINE_GONE`; un rechazo de RLS → `MARK_MEAL_REFUSED`.
  - `ending a course closes it yesterday`: `ends_on` es ayer; si empezó hoy o más tarde, `delete`.
  - `saving a medicine keeps the empty places`: `times: [null, "22:00"]` viaja tal cual.
  - Guardar una medicación que no toca ninguna fila → `MEDICINE_GONE`.
  - Todas las escrituras que llegan llaman a `forgetReads`.

- [ ] **Step 7:** `pnpm test lib/__tests__/doses lib/__tests__/meals.test.ts` → FAIL. Implementar → PASS. `doseInstant` prueba la hora en `dose.day` y, con `addDays`, en el siguiente, y se queda con el siguiente solo si está más cerca de la prevista y no es futuro. `medicinesFor` recorta `"10:00:00"` a cinco caracteres.
- [ ] **Step 8:** `pnpm typecheck && pnpm lint && pnpm test` → pasan.
- [ ] **Step 9: Commit** `feat(tomas): qué toca cada día, qué se ha dado y a qué hora`

### Task 9: la pauta en la hoja de la enfermedad

**Files:**

- Create: `components/ui/MedicineForm.tsx`
- Modify: `components/ui/IllnessSheet.tsx`, `components/ui/index.ts`, `app/(tabs)/health.tsx`, `lib/search.ts`, `lib/diaryRead.ts`, `lib/searchCache.ts`
- Test: `e2e/health.spec.ts`, `lib/__tests__/search.test.ts`, `lib/__tests__/diaryRead.test.ts`

**Interfaces:**

- Consumes: Task 8.
- Produces: `IllnessSheet` recibe `medicines: Medicine[]`, todas las de la ficha, y filtra las suyas por `illnessId`; `DiaryRead.medicines: Medicine[]`; y

```ts
export function MedicineForm(props: {
  petId: string;
  illnessId: string;
  today: Date;
  existing: Medicine | null;
  onDone: (message: string) => void;
  onCancel: () => void;
  onFailed: (message: string) => void;
}): React.JSX.Element;
```

- [ ] **Step 1: e2e**, con ids `illness-medicine-<id>`, `illness-medicine-add`, `medicine-name`, `medicine-amount`, `medicine-time-<index>`, `medicine-time-add`, `medicine-time-remove-<index>`, `medicine-starts`, `medicine-days`, `medicine-save`, `medicine-end`:
  - `hangs a medicine from an illness just written`: guardar la enfermedad, «Añadir medicación», Flora, 1 sobre, 10:00, 7 días → la hoja vuelve a lectura y dice «Flora · 1 sobre» y «hasta el …» con la fecha de hoy más 6 días.
  - `takes one of two hours away and keeps the other`: con 10:00 y 22:00, quitar la primera → se lee 22:00 y no 10:00.
  - `ends a medicine from today`: con inicio ayer, «Terminar» pregunta antes; después la línea dice que terminó ayer.
  - `says that deleting an illness takes its course with it`.
  - `a sitter reads the course and is offered no way to change it`: con la sesión de invitado de `offers no treatment chip to a relative` (`search.spec.ts`) y rol `sitter`; no existen `health-add-illness`, `illness-edit`, `illness-medicine-add` ni «Editar» en la pauta.
- [ ] **Step 2: la hoja.** La lectura gana «PAUTA»: cada medicación con `doseLabel`, sus horas ordenadas en el formato del lector y «hasta el 27 de diciembre», «sin fecha de fin» o «terminó el …». Con `canEdit`, «Editar» en cada una y «Añadir medicación». Editar una sustituye el contenido de la hoja por `MedicineForm`; al acabar vuelve a lectura. Si hay pauta, el borrado añade «Se borra también su pauta. Las tomas dadas se quedan en el diario.»
- [ ] **Step 3: el formulario.** Nombre, cantidad (marcador «1 sobre»), las horas una a una con `TimePicker` (se normalizan al perder el foco), «Quitar» en cada una si hay más de una, «Añadir otra hora» hasta 4, «DESDE» (`DateField`, `reach="any"`) y «CUÁNTOS DÍAS» (número, «vacío: hasta que la termines»). `FormActions`; al pie, si existe, «Terminar» con su pregunta.
- [ ] **Step 4: Salud y el buscador.** Salud lee `medicinesFor` con lo demás. `illnessHit` busca también en los nombres de su pauta; si solo coincide ahí, el motivo es la línea de esas medicaciones. Test: `finds an illness by a medicine of its course`. En `diaryRead` son siete lecturas; la pauta va detrás de las enfermedades en el orden de errores.
- [ ] **Step 5:** lint, typecheck, test y `E2E_WORKERS=1 pnpm test:e2e e2e/health.spec.ts e2e/search.spec.ts` → pasan.
- [ ] **Step 6: Commit** `feat(salud): la pauta de una enfermedad, con sus horas y sus días`

### Task 10: las tomas en el diario

**Files:**

- Create: `lib/dayDoses.ts`, `components/ui/DoseEntry.tsx`, `components/ui/DoseSheet.tsx`, `e2e/doses.spec.ts`
- Modify: `components/ui/index.ts`, `app/(tabs)/index.tsx`

**Interfaces:**

- Consumes: Task 8; `settledBefore` de `lib/dayMeals.ts`.
- Produces:

```ts
export function useDayDoses(args: {
  petId: string | null;
  day: Date;
  unasked: number;
}): {
  /** Null: no se sabe. Vacío: no hay pauta, o su lectura falló. */
  doses: Dose[] | null;
  expecting: boolean;
  nowMinutes: number;
  reread: () => void;
  rereadDoses: () => void;
  give: (
    dose: Dose,
    at: Date,
    note: string | null,
  ) => Promise<{
    error: string | null;
    already: PetEventRow | null;
    conflict: boolean;
  }>;
};
```

- [ ] **Step 1: e2e**, con ids `home-dose-<medicineId>-<slot>` y los mismos con `row-`, `check-` y `state-`, y `dose-sheet`, `dose-time`, `dose-next-day`, `dose-note`, `dose-save`. Las horas salen de un «ahora» del test, con el salto de medianoche de `tickMoments`:
  - `gives a dose with one tap, at the hour it was tapped`: prevista ahora → la fila pendiente desaparece y el registro tiene una entrada con «Flora · 1 sobre» y la hora actual.
  - `asks for the hour when it is not the time`: ayer → la hoja abre con la hora prevista; al guardar, la entrada queda a esa hora.
  - `a second tap never takes a dose back`: el check de una toma dada abre su hoja, y la fila sigue ahí al cerrarla.
  - `deleting a dose makes it pending again`.
  - `says a dose was not saved when there is no connection`: petición abortada → toast de error y el círculo vuelve a estar vacío.
  - `says who got there first`: con la página abierta se siembra la misma toma por la API; al pulsar, el toast dice «Ya estaba apuntada a las …» y hay una sola fila.
  - `a dose given after midnight answers for the day before`: entrada sembrada con `dose_day` ayer y `occurred_at` hoy a las 00:01 → ayer dice «dada a las 00:01 del día siguiente»; hoy sale como entrada.
  - `shows no empty circle until it knows what was given, nor when that read fails`: la petición con `dose_day=eq.` se retiene y luego se aborta con `page.route` → ninguna fila `home-dose-` en ningún momento, y el registro se pinta.
  - `a day with only pending doses is not an empty day`: `home-empty` no está.
  - `the calendar rings the days with a dose`: tres días sembrados → `calendar-mark-medication` tres veces.
- [ ] **Step 2: el hook**, con la forma de `useDayMeals`. Las pautas se leen al enfocar, al volver y con `reread`; las tomas dadas, por día y ficha, y solo si hay alguna pauta. Una lectura de pautas que falla conserva las de esa ficha. **Una de tomas dadas que falla da `[]`, no pendientes.** `give` marca la pulsación como `pending`, no acepta otra encima y relee al acabar, también tras un conflicto.
- [ ] **Step 3: la fila y la hoja.**
  - `DoseEntry` sigue a `MealEntry`: dos zonas hermanas, sin hora escrita, píldora ámbar, y a la derecha círculo vacío, interrogación si está sin confirmar o check si se dio al día siguiente. Nombre accesible: «Flora · 1 sobre, sin marcar».
  - `DoseSheet` lleva el nombre de título, la hora, la nota y `FormActions` («Apuntar»). Propone la prevista, o la actual si la prevista no ha llegado. Si `doseInstant` cae en el día siguiente, debajo de la hora dice «Del día siguiente». Una hora futura: «¿Todavía no ha pasado?».
- [ ] **Step 4: la pantalla.**
  - `logRows = mergeLog(settled.events, tomas ?? [], settled.rows)`, con `settled = settleDoses(doses ?? [], events, dayKey(day))`. Los minutos del día siguen saliendo de `events`.
  - El registro espera a las tomas con la regla de `mealsPending`: solo si el día está vacío o se sabe que hay pauta.
  - El círculo: con `given`, abre su `EntrySheet`; si no, `doseTap` decide entre `give(dose, new Date(), null)` y la hoja. Tras marcar, releer también el día.
  - `Entry` pinta un `CircleCheck` a la derecha cuando `event.medicine_id !== null`, y su nombre accesible añade «dada».
  - `EntrySheet` recibe como `day` el día local de `occurred_at` cuando corrige una toma, y `dayLabel` sale de ese día. Al guardar o borrar una toma se llama a `rereadDoses`.
  - `reload` llama a `reread`.
- [ ] **Step 5:** lint, typecheck, test y `E2E_WORKERS=1 pnpm test:e2e e2e/doses.spec.ts e2e/meals.spec.ts e2e/home-log.spec.ts` → pasan.
- [ ] **Step 6: Commit** `feat(diario): las tomas de la medicación se marcan en el día`

### Task 11: Medicación sale del botón flotante

**Files:**

- Modify: `app/(tabs)/index.tsx` (`ORDER`), `e2e/home-calendar.spec.ts`, `e2e/home-log.spec.ts`

- [ ] **Step 1: e2e primero.** En `home-log.spec.ts`, el botón ofrece `walk`, `meal` e `incident`, y `home-add-medication` no existe. Los tests que creaban una Medicación con `add(page, "medication")` la siembran con `seedE2EEvents` y siguen afirmando lo mismo: `home-calendar` (el día con las dos marcas) y `home-log` (borrar una entrada). Los que recorren las clases del botón pierden `medication` (`offers the scale on a walk…`, `logs the other three kinds…`, que pasa a `logs the other two kinds…`, y el suelo de 48 dp).
- [ ] **Step 2: test nuevo** `an old medication entry can still be read, corrected and deleted`: sembrada sin pauta.
- [ ] **Step 3:** `ORDER = ["walk", "meal", "incident"]`, con un comentario: `KINDS` conserva `medication` porque una toma dada es una entrada de esa clase, y volver a ofrecerla es añadirla aquí.
- [ ] **Step 4:** `E2E_WORKERS=1 pnpm test:e2e e2e/home-calendar.spec.ts e2e/home-log.spec.ts` → pasan.
- [ ] **Step 5: Commit** `feat(diario): la medicación se apunta desde su pauta, no desde el botón`

### Task 12: documentación y v0.42.0

**Files:** `PRODUCT.md`, `DESIGN.md`, `README.md`, `supabase/AGENTS.md`, `docs/specs/2026-10-26-compartir-la-ficha-design.md`, `CHANGELOG.md`, `package.json`, `lib/changelog.generated.ts`

- [ ] **Step 1: documentos.**
  - PRODUCT.md: la entrada del 16-10-2026 pierde «stays for now»; entrada nueva con las tomas, el check que no se desmarca y las dos reservas del tutor con su salida.
  - DESIGN.md: la fila de una toma y sus círculos.
  - README: Arquitectura con la `0019`, tabla de ficheros y rango `0007`–`0019`.
  - `supabase/AGENTS.md`: por qué una toma es un evento y una comida no, y el `set null` de una columna.
  - §4 de la spec de compartir: una línea que remite a la spec de las tomas.
  - Commit `docs: las tomas de medicación en producto, diseño y arquitectura`.
- [ ] **Step 2: comprobar.** `pnpm lint && pnpm typecheck && pnpm test`, y la suite e2e por grupos → todo pasa. `grep -rnE '\bText\b' app components | grep 'from "react-native"'` solo devuelve `components/ui/Text.tsx`.
- [ ] **Step 3: release:** `0.42.0`, entrada del CHANGELOG y commit `chore(release): v0.42.0`.
- [ ] **Step 4: queda para el dispositivo**, y se dice en el informe final en vez de darlo por hecho: la hoja de lectura con una descripción larga, el formulario de horas con el teclado abierto y la fila de una toma junto a una comida. Se mira cuando el usuario dé permiso para usar el móvil.
