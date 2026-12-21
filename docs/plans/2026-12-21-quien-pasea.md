# Quién pasea a Loki — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** el título de cada paseo del diario dice quién lo registró: «De paseo con Mikel» en marcha, «Paseo con Mikel» terminado, «Paseo» si no hay nombre.

**Architecture:** una función `security definer` (`0015`) devuelve el nombre de pila de cada autor de un paseo de una ficha, solo a quien tiene acceso a ella. `lib/authors.ts` la llama, guarda los nombres por ficha y da el título como función pura; `Entry` en el diario lo usa.

**Tech Stack:** Supabase (Postgres, PostgREST RPC), Expo / React Native, Jest, Playwright.

**Spec:** `docs/specs/2026-12-18-quien-pasea-design.md`

## Global Constraints

- Solo los paseos (`kind = 'walk'`). Comida, medicación e incidente no cambian.
- Copia exacta: en marcha `De paseo con ${nombre}`; terminado `Paseo con ${nombre}`; sin nombre `Paseo` en los dos casos. Nunca un texto de relleno.
- El título es el mismo para todos, también para el propio autor.
- Solo el nombre de pila sale de la base de datos; nada de nombre completo, foto ni correo.
- Un fallo al leer los nombres no pinta error ni bloquea nada: los títulos se quedan en «Paseo».
- La migración es `0015_walk_author_names.sql`, nunca `0014`.
- `Text` de `components/ui`; colores de tokens; sin `any`; Conventional Commits; versión `0.34.0` en un `chore(release)` aparte.

## Review Focus

- Un autor sin nombre (cuenta de contraseña, cuenta borrada, `created_by` nulo) no debe provocar una nueva petición en cada render ni en cada cambio de día → la prueba unitaria de `unknownWalkAuthors` lo cubre (Task 2).
- Un `display_name` con espacios delante o vacío (`"  "`) cae al nombre de Google y no se queda en cadena vacía → aserción e2e en Task 1.
- Cambiar de ficha con el selector no debe enseñar los nombres de la ficha anterior → los nombres se guardan con su `petId` y se descartan si no coincide (Task 2).
- Un paseo en marcha del **otro** tutor (sin la nota del dispositivo) también lleva «De paseo con…», porque `running` viene del servidor desde v0.33 → e2e en Task 3.
- A quien se le retira el acceso conserva el nombre en sus paseos → e2e en Task 3.

---

### Task 1: migración 0015 y su prueba de política

**Files:**

- Create: `supabase/migrations/0015_walk_author_names.sql`
- Modify: `lib/database.types.ts` (entrada `walk_author_names` en `Functions`, y una línea en la cabecera diciendo que es un parche a confirmar en la próxima regeneración)
- Modify: `e2e/sharing.ts` (probe `walkAuthorNamesReadiness()`)
- Test: `e2e/sharing-policies.spec.ts`

**Interfaces:**

- Produces: RPC `walk_author_names(p_pet_id uuid) returns table (user_id uuid, name text)`; en TS `Database["public"]["Functions"]["walk_author_names"]` con `Args: { p_pet_id: string }` y `Returns: { user_id: string; name: string }[]`.

- [ ] **Step 1: leer la skill `postgres-best-practices:supabase-postgres-best-practices`** y la sección de privilegios de `0008` (por qué `revoke … from public` no basta en Supabase).
- [ ] **Step 2: escribir la migración.** `language sql stable security definer set search_path = ''`. Cuerpo: autores distintos de `public.pet_events` con `pet_id = p_pet_id`, `kind = 'walk'`, `created_by is not null`, unidos a `public.profiles` y `auth.users`; nombre = `split_part(` primer no vacío tras `btrim` de `profiles.display_name`, `raw_user_meta_data->>'full_name'`, `->>'name'` `, ' ', 1)`; filas con nombre nulo fuera; todo bajo `where public.pet_role(p_pet_id) is not null`. Privilegios: `revoke execute … from public, anon, authenticated;` y `grant execute … to authenticated;`. Bloque `do $$` final que compruebe que la función existe, es `security definer` y `anon` no tiene `execute`. Cabecera explicando el porqué (spec) y el número.
- [ ] **Step 3: pedir al tutor que la aplique en el SQL Editor** y esperar confirmación antes de las pruebas e2e.
- [ ] **Step 4: tests e2e en `sharing-policies.spec.ts`**, nuevo `describe("quién pasea — los nombres")`, saltando con su razón si `walkAuthorNamesReadiness()` no está listo:
  - `un extraño no saca nombres de una ficha ajena`: el invitado sin acceso llama a la RPC con el id de la ficha del dueño → `data` es `[]` y `error` es `null`.
  - `devuelve el nombre de pila del autor de un paseo y de nadie más`: con `display_name = "Ane Prueba"` en el invitado (tutor), el invitado escribe un paseo y una comida; el dueño escribe una comida → la RPC del dueño devuelve exactamente `[{ user_id: guestId, name: "Ane" }]`.
  - `un nombre en blanco no es un nombre`: `display_name = "   "` en el invitado → sin fila para él.
  - Cada test restaura el `display_name` que leyó al empezar (`afterEach`).
- [ ] **Step 5: ejecutar** `E2E_WORKERS=1 pnpm test:e2e e2e/sharing-policies.spec.ts` → los tres pasan, ninguno se salta.
- [ ] **Step 6: commit** `feat(db): walk_author_names da el nombre de pila de quien apunta un paseo`.

### Task 2: `lib/authors.ts`

**Files:**

- Create: `lib/authors.ts`
- Test: `lib/__tests__/authors.test.ts`

**Interfaces:**

- Consumes: la RPC de Task 1, `PetEventRow` de `lib/events.ts`, `withTimeout` y `describeFailure` como los usa `eventsForDay`.
- Produces:
  - `walkTitle(event: Pick<PetEventRow, "kind" | "created_by">, names: Readonly<Record<string, string>>, running: boolean): string | null` — `null` si no es un paseo.
  - `unknownWalkAuthors(events: readonly Pick<PetEventRow, "kind" | "created_by">[], asked: ReadonlySet<string>): string[]` — ids de autores de paseos que no están en `asked`, únicos y ordenados.
  - `walkAuthorNames(petId: string): Promise<{ names: Record<string, string>; error: string | null }>`.
  - `useWalkAuthorNames(petId: string | null, events: readonly PetEventRow[]): Record<string, string>` — estado `{ petId, asked: string[], names }`; un efecto con dependencias `[petId, clave de unknownWalkAuthors]` pide los nombres y, al contestar bien, añade a `asked` los ids pedidos **y** los devueltos; un fallo no toca el estado. Devuelve `{}` si el `petId` guardado no es el actual.

- [ ] **Step 1: tests unitarios** (`authors.test.ts`):
  - `walkTitle` → `"De paseo con Mikel"` (en marcha, con nombre), `"Paseo con Mikel"` (terminado), `"Paseo"` (sin nombre, en marcha y terminado), `"Paseo"` (`created_by` nulo), `null` (comida).
  - `unknownWalkAuthors` → ignora comidas y `created_by` nulo; no repite; excluye los de `asked`; un autor pedido sin nombre devuelto no vuelve a salir.
  - `walkAuthorNames` con el cliente mockeado como en `events.test.ts` → mapea filas a `{ [user_id]: name }`; con error devuelve `names: {}` y el error.
- [ ] **Step 2: ejecutar** `pnpm test lib/__tests__/authors.test.ts` → falla (módulo no existe).
- [ ] **Step 3: implementar** `lib/authors.ts` con las firmas de arriba. El hook pasa `react-hooks/set-state-in-effect`: el `setState` solo dentro del `then` asíncrono, con bandera de cancelación.
- [ ] **Step 4: ejecutar** el test → pasa; `pnpm lint` y `pnpm typecheck` limpios.
- [ ] **Step 5: commit** `feat(diario): los nombres de quien pasea, por ficha`.

### Task 3: el título en la fila del diario

**Files:**

- Modify: `app/(tabs)/index.tsx` (`HomeScreen` llama a `useWalkAuthorNames(pet?.id ?? null, events)` y pasa `names` a `Entry`; `Entry` muestra `walkTitle(event, names, running) ?? spec?.label ?? event.kind` como título y en el `accessibilityLabel`)
- Create: `e2e/home-author.spec.ts`

**Interfaces:**

- Consumes: `walkTitle`, `useWalkAuthorNames` de Task 2; `seedE2EEvents`, `seedRunningWalk`, `e2eOwner`, `signInGuest`, `grantPetAccess`, `revokePetAccess`, `walkAuthorNamesReadiness`.

- [ ] **Step 1: tests e2e** (`home-author.spec.ts`; ganchos propios como manda `e2e/AGENTS.md`; restaurar `display_name` en `afterEach`; horas fijas en el día de ayer salvo el paseo en marcha, que se siembra hace dos minutos con la guarda de medianoche):
  - `un paseo terminado lleva el nombre de quien lo apuntó`: dueño con `display_name = "Mikel Prueba"`, paseo de ayer → la fila dice `Paseo con Mikel`.
  - `en marcha dice De paseo con…`: paseo abierto de hoy del dueño → `De paseo con Mikel`, y la descripción sigue diciendo `En marcha`.
  - `sin nombre la fila sigue diciendo Paseo`: `display_name` nulo → `Paseo`, sin «con».
  - `el paseo del otro tutor lleva su nombre, también en marcha`: invitado tutor con `display_name = "Ane Prueba"` abre un paseo hoy (sin nota en el dispositivo del dueño) → el dueño ve `De paseo con Ane`.
  - `a quien se le retira el acceso conserva el nombre`: el invitado apunta un paseo de ayer, se le retira el acceso → `Paseo con Ane`.
  - `una comida no cambia`: comida del dueño con nombre → `Comida`.
- [ ] **Step 2: ejecutar** `E2E_WORKERS=1 pnpm test:e2e e2e/home-author.spec.ts` → falla en el título.
- [ ] **Step 3: implementar** el cambio en `index.tsx`.
- [ ] **Step 4: ejecutar** el spec → pasa; `pnpm test` (incluye `class-strings` y `function-styles`) en verde.
- [ ] **Step 5: commit** `feat(diario): el paseo dice quién lo da`.

### Task 4: documentación y release

**Files:**

- Modify: `PRODUCT.md` (la línea «there is no profiles table» es falsa: corregirla; «`De paseo con <tutor>`» pasa a hecho; el diálogo compartido ya no espera al nombre; futuribles: autoría de comidas y resto, y alias resuelto por la misma función), `DESIGN.md` (título de la fila de paseo), `supabase/AGENTS.md` (`0015`, y que los nombres solo salen por esa función), `README.md` (Arquitectura: `0015`), `docs/supabase-setup.md` (añadir `0015` a la lista si la enumera), la spec (Estado: construida en v0.34.0)
- Modify: `package.json` (`0.34.0`), `CHANGELOG.md` (entrada v0.34.0)

- [ ] **Step 1: commit de docs** `docs: quién pasea a Loki en el diario, la tabla de perfiles y 0015`.
- [ ] **Step 2: commit de release** `chore(release): v0.34.0` con el bump y la entrada; el hook regenera `lib/changelog.generated.ts`.
- [ ] **Step 3: gates**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `E2E_WORKERS=1 pnpm test:e2e` → todo verde, recuento de saltados igual al de `main` (1).
- [ ] **Step 4: teléfono**: skill `android-device`, `pnpm android:usb` (sin módulo nativo nuevo); un paseo de prueba empezado y terminado en la ficha real; capturas `adb exec-out screencap -p` de «De paseo con…» y «Paseo con…»; borrar el paseo de prueba y comprobar en otra captura que no queda.
