# Perfil con más de un perro — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorganizar Perfil alrededor del perro ahora que la app atiende a
varios: la casa en caras arriba, el lápiz en vez del botón de editar, el pie
en una fila, la pestaña con su cara y su nombre, y «Cerrar sesión» en
Ajustes.

**Architecture:** `ActivePetProvider` deja de guardar solo un id y pasa a
resolver la fila activa —nombre y URL firmada— con un `refresh()`; el layout
de pestañas la consume y por eso la barra puede decir qué perro es. Perfil
compone su encabezado con el `PetSwitcher` ya existente, que cambia de forma
(caras sueltas, o apiladas con su hoja) sin perder la hoja. Nada de esto
toca cómo resuelven su mascota `index.tsx` ni `health.tsx`.

**Tech Stack:** Expo Router, React Native + NativeWind 4, Supabase, Jest para
`lib/`, Playwright para flujos.

**Spec:** [`docs/specs/2026-10-29-perfil-del-perro-design.md`](../specs/2026-10-29-perfil-del-perro-design.md)
— **solo su primera parte, §1 a §8.** La «Segunda parte» (§9 Amigos de Loki,
§10 el alias) es la feature siguiente y no se planifica aquí.

## Global Constraints

- **pnpm únicamente**, y **nunca `pnpm install`** en esta rama.
- **TypeScript strict, sin `any`** en código commiteado.
- **Ningún color en crudo.** Tokens Nordic Ice: `global.css` para lo que
  alcanza un `className`, `components/ui/tokens.ts` para props de RN.
  Resolución de nombres: Snow White = `text-primary`, Frost Grey =
  `text-secondary`, Mist Grey = `text-tertiary`, Slate Mist = `text-muted`,
  Fjord Slate = `surface`. El 500/600 son pesos de letra.
- **`Text` se importa de `components/ui`**, jamás de `react-native`.
- **Ningún `Pressable` recibe un `style` de función.** Objeto plano para los
  números, `active:opacity-70` en el `className`.
- **Suelo táctil 48 dp desde `TOUCH_TARGET`**, nunca `min-h-12` (3rem → 42).
- **Los insets solo se consumen en `Screen` y `Sheet`.**
- **Definición de done:** `pnpm lint`, `pnpm typecheck`, `pnpm test`,
  `pnpm test:e2e` en verde.
- **Una sola suite e2e a la vez en esta máquina** (cuenta de Supabase
  compartida; `resetE2EPets()` la vacía).
- **Conventional Commits**, descripción en minúscula, sin punto final.
- **Una versión por rama**, en un único commit `chore(release): vX.Y.Z` que
  lleva el bump de `package.json` y la entrada entera de `CHANGELOG.md`.
- **No se alarga `SIGNED_URL_TTL_SECONDS`.**
- **No se mueve «Borrar esta ficha»**: se queda dentro del formulario de
  edición (spec §5.1).

## Review Focus

Cinco casos que la spec implica y que ningún paso ejercitaría por su cuenta.
Tres están clavados por un test; **dos no pueden estarlo con las
herramientas de este repo** —Jest aquí solo prueba lógica pura y no hay
pruebas de componente— y se dice en vez de fingirlo.

1. **Renombrar o cambiar la foto en Perfil**: la pestaña bajo el pulgar tiene
   que cambiar con ello. Es el contrato de `refresh()`. **Test e2e, tarea 5.**
2. **Sin mascota ninguna**, la ventana entre borrar la última y aterrizar en
   el onboarding: etiqueta «Perfil», huella, y sin reventar. **Test e2e,
   tarea 3.**
3. **Perro sin foto**: la pestaña y la franja caen a la inicial, y el aro de
   activa se sigue viendo. **Cubierto sin esfuerzo**: las mascotas que siembra
   la suite no tienen foto, así que todos los tests de pestaña de la tarea 3
   corren ya en este caso.
4. **El id guardado no nombra a nadie** —perro borrado desde otro teléfono—:
   la barra no puede enseñar un nombre fantasma. **Clavado por construcción,
   no por un test nuevo**: el proveedor resuelve con `pickActivePet`, que ya
   devuelve `null` para un id desconocido y ya está probado en
   `lib/__tests__/pets.test.ts`. Lo que la tarea 1 tiene que garantizar es que
   `activePet` siga a esa respuesta y no se quede con el resumen anterior.
5. **Arranque en frío sin parpadeo** de «Perfil» a «Loki». La mitad probable
   —que el nombre se persista y se vuelva a leer— son los tests puros de
   `parseActivePet`/`serializeActivePet` de la tarea 1. **Que no parpadee en
   pantalla se ve en el teléfono**, y es uno de los puntos de la tarea 8.

---

## Estructura de ficheros

| Fichero                               | Responsabilidad                                          |
| ------------------------------------- | -------------------------------------------------------- |
| `lib/pet.tsx` (mod)                   | Id + fila activa resuelta + `refresh()`                  |
| `lib/photos.ts` (mod)                 | `isPhotoUrlStale`, para saber cuándo volver a firmar     |
| `lib/strip.ts` (nuevo)                | Cuántas caras caben en un ancho                          |
| `lib/auth.tsx` (mod)                  | `accountFromSession`, lectura segura del `user_metadata` |
| `components/ui/PetSwitcher.tsx` (mod) | La franja de caras, su desbordamiento y su hoja          |
| `components/ui/NavRow.tsx` (nuevo)    | Fila de navegación en dos pesos                          |
| `app/(tabs)/_layout.tsx` (mod)        | La pestaña con cara, aro y nombre                        |
| `app/(tabs)/profile.tsx` (mod)        | Encabezado (franja + engranaje + lápiz) y pie            |
| `app/settings.tsx` (mod)              | Grupo «Tu cuenta»                                        |

---

## Task 1: La fila activa vive en el proveedor

**Files:**

- Modify: `lib/pet.tsx`
- Test: `lib/__tests__/pet.test.ts` (existe)

**Interfaces:**

- Consumes: `listMyPets()`, `pickActivePet(rows, storedId)` de `lib/pets.ts`;
  `signedPhotoUrl(path)` de `lib/photos.ts`.
- Produces:

```ts
export type ActivePetSummary = {
  id: string;
  name: string;
  photoUri: string | null;
};

// El contexto, ampliado. Lo de antes se queda igual.
type ActivePetContext = {
  activePetId: string | null;
  loading: boolean;
  setActivePetId: (id: string) => void;
  /** Null mientras no se haya resuelto, o cuando no hay ninguna mascota. */
  activePet: ActivePetSummary | null;
  /** Vuelve a leer la fila. La llama quien la cambia. */
  refresh: () => void;
};

export function parseActivePet(raw: string | null): {
  id: string | null;
  name: string | null;
};
export function serializeActivePet(id: string, name: string | null): string;
```

`parseActivePetId` y `serializeActivePetId` **se quedan y siguen
exportados**: `parseActivePet` los envuelve. La clave de almacenamiento
`petfile.pet.v1` **no cambia** — un blob viejo sin `name` se lee como
`name: null`, que es exactamente lo que ya pasa hoy.

- [ ] **Step 1: Write the failing tests**

```ts
describe("parseActivePet", () => {
  it("lee el id y el nombre de un blob nuevo", () => {
    expect(parseActivePet('{"id":"abc","name":"Loki"}')).toEqual({
      id: "abc",
      name: "Loki",
    });
  });
  it("lee un blob viejo sin nombre", () => {
    expect(parseActivePet('{"id":"abc"}')).toEqual({ id: "abc", name: null });
  });
  it("no se cree un nombre que no es cadena", () => {
    expect(parseActivePet('{"id":"abc","name":7}')).toEqual({
      id: "abc",
      name: null,
    });
  });
  it("un blob corrupto no es nadie", () => {
    expect(parseActivePet("{{")).toEqual({ id: null, name: null });
  });
  it("sin id no hay nombre que valga", () => {
    expect(parseActivePet('{"name":"Loki"}')).toEqual({
      id: null,
      name: null,
    });
  });
});

it("serializeActivePet y parseActivePet no se separan", () => {
  expect(parseActivePet(serializeActivePet("abc", "Loki"))).toEqual({
    id: "abc",
    name: "Loki",
  });
  expect(parseActivePet(serializeActivePet("abc", null))).toEqual({
    id: "abc",
    name: null,
  });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test lib/__tests__/pet.test.ts`
Expected: FAIL, `parseActivePet is not a function`.

- [ ] **Step 3: Implement the pure pair in `lib/pet.tsx`**

- [ ] **Step 4: Run them and watch them pass**

Run: `pnpm test lib/__tests__/pet.test.ts` → PASS.

- [ ] **Step 5: Extend the provider**

En `ActivePetProvider`:

- El nombre persistido alimenta un estado inicial `ActivePetSummary` con
  `photoUri: null` **en cuanto la lectura del disco cae**, antes de que la
  red conteste. Es lo que evita que la etiqueta parpadee (Review Focus 5).
- Un `attempt` nuevo, igual que el que ya tiene `app/(tabs)/profile.tsx`: un
  contador de estado que `refresh()` incrementa y del que depende el efecto.
- Ese efecto depende de `[activePetId, loading, attempt]` —`loading` es el
  flag interno que ya existe—, llama a `listMyPets()`, resuelve con
  `pickActivePet(rows, activePetId)`, firma la foto y guarda el resumen.
  **Si `pickActivePet` no devuelve fila, `activePet` pasa a `null`** y no se
  queda con el resumen anterior — Review Focus 2 y 4.
- Cada vez que se resuelve una fila, se reescribe el blob con su nombre, para
  que el siguiente arranque en frío lo tenga.
- `refresh()` incrementa `attempt`.
- `setActivePetId(id)` escribe el blob con el nombre que ya tenga el resumen
  si coincide el id, o `null`.

Actualizar el docblock del fichero: **deja de ser cierto que no pregunta a la
base de datos**, y el porqué del cambio (la barra de pestañas la necesita)
va escrito ahí.

- [ ] **Step 6: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → todo verde.

- [ ] **Step 7: Commit**

```bash
git add lib/pet.tsx lib/__tests__/pet.test.ts
git commit -m "feat(pet): el proveedor resuelve la mascota activa, no solo su id"
```

---

## Task 2: Una firma caducada se renueva al volver

**Files:**

- Modify: `lib/photos.ts`, `lib/pet.tsx`
- Test: `lib/__tests__/photos.test.ts`

**Interfaces:**

- Consumes: el proveedor de la tarea 1.
- Produces:

```ts
/** Margen antes de que caduque, para no servir una URL a punto de morir. */
export const PHOTO_URL_REFRESH_MARGIN_MS = 5 * 60 * 1000;
export function isPhotoUrlStale(signedAtMs: number, nowMs: number): boolean;
```

- [ ] **Step 1: Write the failing tests**

```ts
const TTL = 60 * 60 * 1000;

it("recién firmada no está caducada", () => {
  expect(isPhotoUrlStale(1_000, 1_000)).toBe(false);
});
it("a media hora aguanta", () => {
  expect(isPhotoUrlStale(0, TTL / 2)).toBe(false);
});
it("dentro del margen ya cuenta como caducada", () => {
  expect(isPhotoUrlStale(0, TTL - PHOTO_URL_REFRESH_MARGIN_MS + 1)).toBe(true);
});
it("pasada la hora, caducada", () => {
  expect(isPhotoUrlStale(0, TTL + 1)).toBe(true);
});
it("un reloj que va hacia atrás no la da por buena para siempre", () => {
  expect(isPhotoUrlStale(TTL * 2, 0)).toBe(true);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test lib/__tests__/photos.test.ts` → FAIL.

- [ ] **Step 3: Implement `isPhotoUrlStale` in `lib/photos.ts`**

Derivado de `SIGNED_URL_TTL_SECONDS`, que **no se toca**. Un `nowMs` anterior
al `signedAtMs` es un reloj movido y cuenta como caducada.

- [ ] **Step 4: Run them and watch them pass** → PASS.

- [ ] **Step 5: Wire the listener in `lib/pet.tsx`**

El proveedor guarda el instante en que firmó. Un listener de
`AppState` —el mismo patrón que `app/(tabs)/index.tsx` usa para la fecha—
comprueba en `active` si `isPhotoUrlStale(...)` y, si lo está, vuelve a
firmar **solo la foto**, sin releer la lista.

- [ ] **Step 6: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 7: Commit**

```bash
git add lib/photos.ts lib/pet.tsx lib/__tests__/photos.test.ts
git commit -m "fix(photos): la firma de la foto se renueva al volver al primer plano"
```

---

## Task 3: La pestaña lleva su cara, su aro y su nombre

**Files:**

- Modify: `app/(tabs)/_layout.tsx`
- Modify: `e2e/pets.spec.ts:83`, `:233`, `:348` (los tres `name: /Perfil/`)
- Test: `e2e/pets.spec.ts`

**Interfaces:**

- Consumes: `useActivePet()` de la tarea 1 — `activePet: ActivePetSummary | null`.
- Produces: la pestaña se llama como la mascota activa; `Perfil` cuando no
  hay ninguna.

- [ ] **Step 1: Write the failing e2e test**

En `e2e/pets.spec.ts`, con la sesión sembrada y Loki creado:

```ts
test("la pestaña del perfil se llama como la mascota activa", async ({
  page,
}) => {
  // … seedSession + un pet llamado "Loki", sin foto, que es como los siembra
  // la suite — con lo que esto cubre también la caída a la inicial.
  await expect(page.getByRole("tab", { name: /Loki/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Perfil$/ })).toHaveCount(0);
});

test("sin mascotas la pestaña vuelve a llamarse Perfil", async ({ page }) => {
  // Review Focus 2. Con la cuenta vacía la app aterriza en el onboarding,
  // así que lo que se comprueba es que la barra no se queda con un fantasma
  // ni revienta por el camino.
  // … seedSession + resetE2EPets(), sin crear ninguna
  await expect(page.getByRole("tab", { name: /Loki/ })).toHaveCount(0);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm test:e2e e2e/pets.spec.ts -g "se llama como la mascota activa"`
Expected: FAIL — la pestaña sigue diciendo «Perfil».

- [ ] **Step 3: Implement the tab**

En el `Tabs.Screen` de `profile`:

- `tabBarIcon: ({ focused }) => <Avatar uri={…} name={…} size={24} />` con
  aro `colors.accent` de 2 dp cuando `focused`, y atenuada cuando no. **El
  `color` del navegador se ignora a propósito** — una foto no se tiñe; dejar
  un comentario diciéndolo, porque es justo la objeción que la §12 de la
  spec de compartir daba por bloqueante.
- `tabBarLabel: activePet?.name ?? "Perfil"`.
- `tabBarAccessibilityLabel: activePet ? \`${activePet.name}, su ficha\` : "Perfil"`.
- Sin mascota: la huella `PawPrint` de hoy y «Perfil» (Review Focus 2).
- Sin foto: `Avatar` ya cae a la inicial (Review Focus 3).

- [ ] **Step 4: Update the three existing selectors**

`e2e/pets.spec.ts:83`, `:233` y `:348` pasan de `name: /Perfil/` al nombre de
la mascota que ese test tiene activa. **Los `/Diario/` y `/Salud/` no se
tocan.**

- [ ] **Step 5: Run the suite**

Run: `pnpm test:e2e` → verde entera, no solo el fichero.

- [ ] **Step 6: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 7: Commit**

```bash
git add app/\(tabs\)/_layout.tsx e2e/pets.spec.ts
git commit -m "feat(tabs): la pestaña del perfil lleva la cara y el nombre del perro"
```

---

## Task 4: La franja de caras, y qué pasa cuando no caben

**Files:**

- Create: `lib/strip.ts`
- Create: `lib/__tests__/strip.test.ts`
- Modify: `components/ui/PetSwitcher.tsx`

**Interfaces:**

- Produces:

```ts
/** Lado del retrato en la franja, en dp. El área pulsable es TOUCH_TARGET. */
export const STRIP_FACE = 40;
/** Hueco entre dos caras sueltas, en dp. */
export const STRIP_GAP = 12;

/**
 * Cuántas caras caben sueltas en `width`. 0 significa que hay que apilar.
 * `width` es el ancho medido del contenedor, sin el engranaje.
 */
export function visibleFaceCount(width: number, total: number): number;
```

`PetSwitcher` conserva sus props `{ pets, activeId, onSelect }`, su
`MIN_SWITCHABLE_PETS` y **su hoja entera**. Lo único que cambia es la fila
que la abre.

- [ ] **Step 1: Write the failing tests**

```ts
it("a 290 dp caben cinco", () => {
  expect(visibleFaceCount(290, 5)).toBe(5);
});
it("a 290 dp, seis no caben y se apilan", () => {
  expect(visibleFaceCount(290, 6)).toBe(0);
});
it("a 220 dp caben cuatro", () => {
  expect(visibleFaceCount(220, 4)).toBe(4);
});
it("a 220 dp, cinco se apilan", () => {
  expect(visibleFaceCount(220, 5)).toBe(0);
});
it("nunca devuelve más caras de las que hay", () => {
  expect(visibleFaceCount(600, 2)).toBe(2);
});
it("un ancho sin medir todavía no decide nada", () => {
  expect(visibleFaceCount(0, 3)).toBe(0);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test lib/__tests__/strip.test.ts` → FAIL.

- [ ] **Step 3: Implement `visibleFaceCount`**

`n` caras ocupan `STRIP_FACE * n + STRIP_GAP * (n - 1)`. Devuelve `total`
cuando todas caben y `0` cuando no — **no es un truncado**: la spec apila
todas o ninguna.

- [ ] **Step 4: Run them and watch them pass** → PASS.

- [ ] **Step 5: Rebuild the switcher's row**

`PetSwitcher` mide su contenedor con `onLayout` y, según
`visibleFaceCount(width, pets.length)`:

- **> 0 — caras sueltas.** Un `Pressable` por mascota, retrato de 40 dp,
  área pulsable `TOUCH_TARGET` con el relleno repartido (el paso sigue siendo
  52, así que no cambia cuántas caben). La activa lleva aro de 2 dp en
  `colors.accent`; las demás atenuadas. `accessibilityLabel`: `Loki, mascota
activa` para la activa y `Cambiar a Alai` para el resto. `accessibilityRole`
  `radio` dentro de un `radiogroup`, con `accessibilityState` **y**
  `aria-checked`, como ya hace la hoja. **No se abre la hoja.**
- **0 — apiladas.** Un único `Pressable` con las caras solapadas 15 dp, una
  píldora `+N` en `surface` con texto `text-secondary` al final, **sin aro**,
  y un `ChevronDown`. Abre la hoja de siempre. `accessibilityLabel`:
  `Cambiar de mascota. ${pets.length} en casa, ahora ${active.name}`.
- Antes del primer `onLayout` no se dibuja ninguna cara. La fila ya tiene
  altura por el engranaje que la acompaña, así que no da salto.

Actualizar el docblock: la razón de que la fila con chevron se fuera —
duplicaba el retrato del encabezado — y que la hoja se conserva para el
desbordamiento.

- [ ] **Step 6: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 7: Commit**

```bash
git add lib/strip.ts lib/__tests__/strip.test.ts components/ui/PetSwitcher.tsx
git commit -m "feat(ui): la franja enseña la casa en caras y apila cuando no caben"
```

---

## Task 5: El encabezado de Perfil — franja, engranaje y lápiz

**Files:**

- Modify: `app/(tabs)/profile.tsx`
- Test: `e2e/profile.spec.ts`, `e2e/pets.spec.ts`

**Interfaces:**

- Consumes: `PetSwitcher` de la tarea 4, `refresh()` de la tarea 1.
- Produces: `profile-edit-main` **sigue siendo el testID** de la puerta de
  edición, ahora en el lápiz. `profile-settings` es el nuevo engranaje.

- [ ] **Step 1: Write the failing e2e tests**

```ts
test("cambiar de perro es un toque, sin hoja", async ({ page }) => {
  // … dos mascotas sembradas
  await page.getByTestId("pet-face-<id de Alai>").click();
  await expect(page.getByTestId("profile-title")).toHaveText("Alai");
  await expect(page.getByTestId("pet-switcher-sheet")).toHaveCount(0);
});

test("el lápiz abre y cierra el formulario", async ({ page }) => {
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toBeVisible();
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-name")).toHaveCount(0);
});

test("renombrar al perro renombra su pestaña", async ({ page }) => {
  // Review Focus 4.
  await page.getByTestId("profile-edit-main").click();
  await page.getByTestId("profile-name").fill("Lokita");
  await page.getByTestId("profile-save").click();
  await expect(page.getByRole("tab", { name: /Lokita/ })).toBeVisible();
});

test("el engranaje lleva a Ajustes", async ({ page }) => {
  await page.getByTestId("profile-settings").click();
  await expect(page.getByTestId("settings-title")).toBeVisible();
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test:e2e e2e/profile.spec.ts` → FAIL.

- [ ] **Step 3: Build the header row**

Sustituir el bloque `choices.length >= MIN_SWITCHABLE_PETS ? …` por una fila
`flex-row items-center` con el `PetSwitcher` en un `flex-1` y, a la derecha,
el engranaje: `Settings` de lucide a 22, control de 48 dp, `testID`
`profile-settings`, `accessibilityLabel` «Ajustes», `router.push("/settings")`.
**El engranaje se dibuja siempre**, también con una sola mascota, y **nunca
dentro del control apilado** — es la única ruta a Ajustes y, con «Cerrar
sesión» allí, la única salida de la cuenta.

- [ ] **Step 4: Move the edit door to the pencil**

Quitar el `EditButton` de la sección `main`. Añadir en la fila del
encabezado, a la derecha del bloque de texto, un `Pressable` de 48 dp con
`SquarePen` de lucide a 21 en `colors.accent`, `testID` `profile-edit-main`,
`accessibilityLabel` `Editar la ficha de ${name}`. **Con el formulario
abierto cierra la sección** (`closeSection`), no se oculta ni se queda
inerte. El bloque de texto pasa a `flex-1` con `min-w-0`.

- [ ] **Step 5: Keep the tab in step**

Llamar a `refresh()` del proveedor después de guardar la ficha, después de
guardar o quitar la foto, y en `confirmDelete`.

- [ ] **Step 6: Run the suite**

Run: `pnpm test:e2e` → verde entera.

- [ ] **Step 7: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 8: Commit**

```bash
git add app/\(tabs\)/profile.tsx e2e/profile.spec.ts e2e/pets.spec.ts
git commit -m "feat(profile): la casa arriba, el engranaje a la derecha y el lápiz en la ficha"
```

---

## Task 6: El pie en filas

**Files:**

- Create: `components/ui/NavRow.tsx`
- Modify: `components/ui/index.ts`
- Modify: `app/(tabs)/profile.tsx`
- Test: `e2e/profile.spec.ts`

**Interfaces:**

- Produces:

```ts
type NavRowProps = {
  label: string;
  /** El dato a la derecha, antes del galón. «Tú y 2 más», por ejemplo. */
  value?: string;
  /** `primary` es del perro; `quiet` es de la cuenta y pesa un escalón menos. */
  tone?: "primary" | "quiet";
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
};
export function NavRow(props: NavRowProps): JSX.Element;
```

`primary`: etiqueta `text-primary` a 600. `quiet`: `text-secondary` a 500.
El dato en `text-tertiary`, el galón `ChevronRight` en `colors.textMuted`.
Altura mínima `TOUCH_TARGET`. **Sin acento y sin caja**: lo que dice que se
pulsa es el galón.

`value` y `tone: "primary"` no los usa nadie en esta rama — existen porque la
§5 de la spec fija el estado final y el orden no se decide dos veces. Si eso
molesta en revisión, es la línea a discutir.

- [ ] **Step 1: Write the failing e2e test**

```ts
test("el pie es una fila y la puerta de Ajustes ya no está", async ({
  page,
}) => {
  await expect(page.getByTestId("profile-add-pet")).toBeVisible();
  await expect(page.getByTestId("profile-signout")).toHaveCount(0);
  await expect(page.getByText("Ajustes", { exact: true })).toHaveCount(0);
  // El borrado sigue detrás de la puerta (spec §5.1).
  await expect(page.getByTestId("profile-delete")).toHaveCount(0);
  await page.getByTestId("profile-edit-main").click();
  await expect(page.getByTestId("profile-delete")).toBeVisible();
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm test:e2e e2e/profile.spec.ts -g "el pie es una fila"` → FAIL.

- [ ] **Step 3: Write `NavRow`**

- [ ] **Step 4: Rebuild the footer**

Quitar el `EditButton` «Ajustes» y el bloque de «Cerrar sesión» con su
`border-t`. «+ Añadir otra mascota» pasa de `Button variant="link"` a
`NavRow tone="quiet"`, conservando el `testID` `profile-add-pet`.

- [ ] **Step 5: Update the touch-floor list**

En `e2e/profile.spec.ts:~455`, quitar `profile-signout` de la lista y añadir
`profile-settings`.

- [ ] **Step 6: Run the suite**

Run: `pnpm test:e2e` → verde entera.

- [ ] **Step 7: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 8: Commit**

```bash
git add components/ui/NavRow.tsx components/ui/index.ts app/\(tabs\)/profile.tsx e2e/profile.spec.ts
git commit -m "feat(profile): el pie deja de ser botones y pasa a filas sin acento"
```

---

## Task 7: Ajustes recibe la cuenta

**Files:**

- Modify: `lib/auth.tsx`
- Create: `lib/__tests__/auth.test.ts`
- Modify: `app/settings.tsx`
- Test: `e2e/profile.spec.ts`

**Interfaces:**

- Produces:

```ts
export type Account = {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
};
/** Lee el `user_metadata` de Google sin `any` y sin creerse lo que no es. */
export function accountFromSession(session: Session | null): Account;
```

- [ ] **Step 1: Write the failing tests**

```ts
const session = (meta: unknown, email?: string) =>
  ({ user: { email, user_metadata: meta } }) as unknown as Session;

it("saca nombre, correo y avatar de Google", () => {
  expect(
    accountFromSession(
      session(
        { full_name: "Aingeru", avatar_url: "https://x/a.png" },
        "a@b.com",
      ),
    ),
  ).toEqual({
    name: "Aingeru",
    email: "a@b.com",
    avatarUrl: "https://x/a.png",
  });
});
it("sin sesión no hay cuenta", () => {
  expect(accountFromSession(null)).toEqual({
    name: null,
    email: null,
    avatarUrl: null,
  });
});
it("ignora lo que no sea cadena", () => {
  expect(accountFromSession(session({ full_name: 7 })).name).toBeNull();
});
it("un metadata que no es objeto no rompe nada", () => {
  expect(accountFromSession(session("nope")).name).toBeNull();
});
it("acepta name cuando no hay full_name", () => {
  expect(accountFromSession(session({ name: "Aingeru" })).name).toBe("Aingeru");
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm test lib/__tests__/auth.test.ts` → FAIL.

- [ ] **Step 3: Implement `accountFromSession`**

Sin `any`: estrechar `user_metadata` con comprobaciones de `typeof`.

- [ ] **Step 4: Run them and watch them pass** → PASS.

- [ ] **Step 5: Write the failing e2e test**

```ts
test("cerrar sesión vive en Ajustes, con la cuenta encima", async ({
  page,
}) => {
  await page.getByTestId("profile-settings").click();
  await expect(page.getByTestId("settings-account-email")).toBeVisible();
  await expect(page.getByTestId("profile-signout")).toBeVisible();
});
```

El `testID` `profile-signout` **se conserva** aunque el botón cambie de
pantalla: es el mismo control y el test de cierre de sesión que ya existe
sigue encontrándolo.

- [ ] **Step 6: Add the group to `app/settings.tsx`**

Un `Group testID="settings-account" title="Tu cuenta"` **al final, detrás de
«Más adelante» y delante del `Version` del pie**. Dentro: `Avatar` de 36 dp
con el `avatarUrl` y el nombre, el nombre en `text-primary`, el correo en
`text-tertiary` con `numberOfLines={1}`, y debajo el `Button` de cerrar
sesión tal cual está hoy — `variant` por defecto (secundario), icono `Power`,
`testID` `profile-signout`.

Partir la línea de intro: la frase sobre el dispositivo baja dentro del grupo
«Formatos», y arriba queda **«Cómo se lee la app en este teléfono, y la
cuenta con la que has entrado.»**

- [ ] **Step 7: Run the suite**

Run: `pnpm test:e2e` → verde entera.

- [ ] **Step 8: Gate**

Run: `pnpm lint && pnpm typecheck && pnpm test` → verde.

- [ ] **Step 9: Commit**

```bash
git add lib/auth.tsx lib/__tests__/auth.test.ts app/settings.tsx e2e/profile.spec.ts
git commit -m "feat(settings): la cuenta y su salida viven en ajustes"
```

---

## Task 8: Medirlo en el teléfono, y la versión

**Files:**

- Modify: lo que diga la medición
- Modify: `package.json`, `CHANGELOG.md`, `README.md` si hace falta

**Interfaces:**

- Consumes: todo lo anterior.

- [ ] **Step 1: Build and install**

```bash
pnpm android
```

- [ ] **Step 2: Measure the header in its worst case**

Un perro con **la ficha incompleta** (sin raza), **el cumpleaños hoy** —así
sale la tarta— y **un nombre largo**. Captura con
`adb exec-out screencap -p`. Lo que hay que ver: que la tarta de 48 dp y el
lápiz de 48 dp no se pisan ni empujan al nombre, y que el nombre se elide en
vez de desbordar.

**Si no cabe, la salida ya está decidida (spec §4.2):** el lápiz sube a la
esquina superior derecha del encabezado en vez de ir centrado, y la tarta se
queda al final de su línea. **No se devuelve el botón de ancho completo.**

- [ ] **Step 3: Measure the cold start**

Review Focus 5, que ningún test puede clavar. Matar la app y abrirla: la
etiqueta de la tercera pestaña tiene que **salir ya con el nombre del
perro**, no decir «Perfil» y cambiar. Grabación, no ráfaga de capturas —
`adb exec-out screencap -p` tarda medio segundo y esto dura menos: ver la
nota de AGENTS.md sobre `screenrecord`.

- [ ] **Step 4: Measure the tab**

Captura de la barra con un perro de foto oscura y con una foto donde el
animal sea pequeño en el encuadre. Si la cara a 24 dp no se lee, volver a la
huella **conservando el nombre como etiqueta** (spec §6).

- [ ] **Step 5: Measure the overflow**

Con seis mascotas: que las caras se apilen, que no haya aro, que el
engranaje siga fuera y que pulsar abra la hoja.

- [ ] **Step 6: Commit whatever the measurements changed**

```bash
git commit -m "fix(profile): <lo que la medición haya pedido>"
```

Si no pidieron nada, no hay commit y se dice en el informe.

- [ ] **Step 7: Release commit**

Versión **menor**: hay features. `package.json` a `0.28.0`, entrada entera en
`CHANGELOG.md` contando qué cambió y por qué estaba mal —no «se arregló un
fallo»—, y repasar la tabla de «Documentation maintenance» de AGENTS.md: aquí
no se tocan scripts, dependencias, migraciones ni `.env.example`, así que
README no debería moverse; confirmarlo antes de cerrar.

```bash
git add package.json CHANGELOG.md
git commit -m "chore(release): v0.28.0"
```

- [ ] **Step 8: Final gate**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` → todo verde.
