# Compartir la ficha, fase 1: la frontera de seguridad — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `pet_owners` deje de significar «eres miembro» y pase a
significar «eres miembro con este nivel y hasta esta hora», y que las
diecinueve políticas que hoy preguntan lo primero pregunten lo segundo. Sin
una sola pantalla nueva.

**Architecture:** Una función `security definer` —`pet_role(pet_id)`— devuelve
el rol **efectivo** de quien pregunta, ya descontada la caducidad, o `null` si
no tiene acceso. Las políticas dejan de llamar a `is_pet_owner` y pasan a
comparar contra ella. Las tres escrituras nuevas sobre `pet_owners` —conceder,
cambiar, retirar— no son políticas sino funciones `security definer`, como
`create_pet_with_owner`, porque un `UPDATE` abierto sobre esa tabla deja que
un cuidador se suba el rol a sí mismo y ése es el agujero entero de esta
funcionalidad.

**Tech Stack:** Postgres + RLS sobre Supabase. Playwright como corredor de las
pruebas de permisos, que hablan con la API y no abren página.

**Spec:**
[`docs/specs/2026-10-26-compartir-la-ficha-design.md`](../specs/2026-10-26-compartir-la-ficha-design.md),
**enmendada** por la §11 de
[`docs/specs/2026-10-29-perfil-del-perro-design.md`](../specs/2026-10-29-perfil-del-perro-design.md).
De sus doce secciones, esta fase construye el sustrato de las §1, §3, §4, §7,
§8, §9 y §10. **No** construye invitaciones, códigos, QR, ni pantalla alguna:
eso es la fase 2 en adelante.

---

## Prerrequisito que bloquea: dos cuentas e2e más, y de otra clase

**Esto hay que resolverlo antes de la tarea 3, y solo lo puede hacer el
tutor.**

`e2e/auth.ts` asigna **una cuenta por worker** (`TEST_PARALLEL_INDEX`), y todo
lo que esta fase prueba ocurre **entre dos personas**: la cuenta que abre la
ficha y la que recibe el acceso. Usar dentro de un worker la cuenta de otro
worker reintroduce exactamente la carrera que `e2e/accounts.ts` existe para
impedir —`resetE2EPets()` borra todas las mascotas de la cuenta con la que
firma— y aparecería como pruebas fallando por elementos que faltan en sitios
sin relación.

La forma es una **segunda lista**, no una lista más larga: cuentas invitadas,
una por worker, que ningún worker usa como propia.

- `E2E_GUEST_EMAIL` / `E2E_GUEST_PASSWORD`, `E2E_GUEST_EMAIL_2` / `..._2`, …
- Con el techo medido en dos workers hacen falta **dos**; cuatro si algún día
  se levanta ese techo.
- Van a `E2E_GUEST_ACCOUNTS` en `e2e/accounts.ts`, con el mismo `expected`
  exacto y por la misma razón: es lo único que separa un `.env` mal tecleado
  de los registros de una persona real.

**Bloquea de la tarea 2 en adelante.** Las cuatro aserciones de esa tarea
—el invitado ve la mascota, no se concede nada a sí mismo, no se sube el rol,
deja de verla al retirarle— necesitan **dos personas firmadas**. Solo una de
sus reglas se prueba con una cuenta: que quien abrió la ficha no puede
cambiarse a sí mismo.

**La tarea 1 sí se puede hacer ya**, porque su única verificación es que la
suite entera siga dando lo mismo.

---

## Quien ejecuta este plan no puede aplicar sus migraciones

`docs/supabase-setup.md` lo dice: una migración se aplica **pegándola en el
editor SQL de Supabase**, a mano, o con el CLI enlazado al proyecto. No hay
base de datos local, y la suite e2e corre contra el proyecto de verdad.

De ahí tres consecuencias que gobiernan cómo se ejecuta esto:

- **Cada tarea tiene una parada.** El ciclo es: escribir la prueba, verla
  fallar, escribir la migración, **el tutor la aplica**, y entonces la prueba
  pasa. Son cuatro paradas. Un implementador que no lo sepa escribirá la
  migración, verá la prueba seguir en rojo y buscará el defecto en su SQL.
- **Se aplican de una en una**, en orden, conforme cada tarea termina. Es lo
  que hace que la regla de «solo apretar» sirva de algo.
- **Esto toca la casa del tutor mientras la usa.** Lo único que van a notar
  está en la tarea 3 y conviene decirlo antes de aplicarla: **hoy el segundo
  tutor puede borrar la ficha del perro** —la política de `delete` solo
  pregunta si eres miembro— y después no podrá. Es la §3 de la spec
  funcionando, no una regresión, pero es un permiso que alguien tiene hoy y
  mañana no.

---

## Global Constraints

- **pnpm únicamente**, y **nunca `pnpm install`**.
- **Cada migración solo puede apretar, nunca aflojar.** Se aplican en orden y
  por separado sobre un proyecto vivo, así que en ningún punto intermedio
  puede haber alguien que pueda más que antes. Es lo que permite partir esta
  fase en cuatro migraciones en vez de una sola irrevisable.
- **Ninguna migración ya aplicada se modifica**, salvo sus comentarios: el
  tutor ya las corrió sobre su proyecto y un cambio de comportamiento ahí no
  llegaría nunca. La tarea 5 corrige un comentario y nada más.
- **Toda escritura sobre `pet_owners` pasa por una función `security
definer`.** No se concede `insert`, `update` ni `delete` sobre esa tabla a
  `authenticated`, por la misma razón por la que `create_pet_with_owner` es
  el único camino de entrada hoy.
- **`revoke` antes de `grant`, siempre.** `CREATE FUNCTION` concede `execute`
  a `PUBLIC` por defecto, así que toda función nueva se revoca de `public` y
  se concede a `authenticated` explícitamente, como hace `0001`.
- **Un permiso mal calculado no lanza**: enseña a alguien algo que no debería
  ver. Toda regla de esta fase se prueba por los dos lados — que quien puede,
  puede, y que quien no, **no**.
- Conventional Commits. La fase entera lleva **una** versión, en su commit de
  release, aunque no haya nada visible: cambia lo que el servidor permite.

## Review Focus

Las cinco formas en que esto se rompe sin que nadie lo note, cada una con la
tarea que la prueba:

1. **Un cuidador se sube el rol a sí mismo.** Es el agujero entero en una
   línea. Tarea 2.
2. **Un acceso caducado sigue valiendo** porque la caducidad se comprobó en la
   pantalla y no en la política. Tarea 1 y tarea 3.
3. **Un familiar borra o reemplaza la foto del perro.** Hoy puede: las cuatro
   políticas de Storage solo preguntan si existes en `pet_owners`. Tarea 5.
4. **Alguien se atribuye una entrada ajena**, o un tutor se lleva por delante
   la autoría al corregirla. `created_by` tiene valor por defecto y nada la
   protege. Tarea 4.
5. **La fila metida a mano queda mal migrada** y la casa del tutor se parte:
   los dos como `owner`, o ninguno. No se distingue por el rol —las dos dirán
   `owner`— sino por `joined_at`. Tarea 1.

---

## Decisiones que toma este plan

La spec las deja al constructor; quedan aquí para que no se decidan dos veces.

**Los cuatro valores de `role` son `owner`, `tutor`, `sitter`,
`relative`.** `owner` es quien abrió la ficha. Se conserva la palabra pese a
que la §2 de la spec descarta _propietario_ en pantalla, por tres razones: ya
existe, `create_pet_with_owner` ya la escribe, y el argumento de la §2 es
sobre **lo que la app dice**, no sobre lo que la columna guarda. **Ninguna
cadena de interfaz puede renderizar este valor**: la §3 manda `Tutor` más la
llave. Si al construir la fase 3 esa distancia molesta, cambiarla es una
migración de un `check` y un `update`, no un rediseño.

**En el esquema manda la precisión; la palabra amable es cosa de la
pantalla.** Es la regla del tutor y gobierna los cuatro valores. De ahí
`sitter` y no `caregiver`: este rol lleva caducidad y al vencer baja a
familiar, así que **la temporalidad es la mitad de su definición** y
`caregiver` no la dice — se lee igual para quien cuida un fin de semana que
para quien cuida siempre. `sitter` es además el término del dominio: en
inglés quien cuida un animal mientras no está su tutor es un _pet sitter_.

**`babysitter` se consideró y se descartó** por ser esa misma idea en el
dominio equivocado: es vocabulario de bebés humanos, y en una columna que va a
durar años se lee como copiada de otro esquema.

**La contrapartida, aceptada:** los valores ya no mapean uno a uno con las
palabras de la interfaz. Nunca iban a hacerlo —`owner` y `tutor` muestran
ambos `Tutor`—, así que la fase 3 lleva una tabla de traducción de cuatro
líneas en cualquier caso.

**`member` no sobrevive.** Hoy lo lleva —o debería— la fila metida a mano, que
es un tutor.

**La inmutabilidad de `created_by` es un trigger, no una política.** La spec
dice «se fija en la política» y no se puede: una política `WITH CHECK` no ve
la fila anterior, así que no puede exigir «no ha cambiado», y exigir
`created_by = auth.uid()` impediría a un tutor corregir la entrada de otro sin
robarle la autoría. Un `BEFORE INSERT OR UPDATE` que fuerza el valor en el
alta y lo restaura en la edición sí lo expresa.

**Las pruebas de permisos no abren página.** Playwright es aquí el corredor
—por sus cuentas por worker y su `webServer`—, pero las pruebas hablan con la
API con dos clientes. Probar «un familiar no puede borrar el peso» por la
interfaz probaría que el botón no está, que es otra cosa y es la fase 3.

---

## Estructura de ficheros

| Fichero                                            | Responsabilidad                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| `supabase/migrations/0007_sharing_roles.sql`       | Los cuatro roles, `expires_at`, `pet_role()`, migración de datos |
| `supabase/migrations/0008_sharing_grants.sql`      | Conceder, cambiar y retirar; y ver la lista                      |
| `supabase/migrations/0009_role_aware_policies.sql` | Las quince políticas de tablas, reescritas                       |
| `supabase/migrations/0010_authorship.sql`          | `created_by` inmutable, en las tres tablas                       |
| `supabase/migrations/0011_photo_writes.sql`        | Las cuatro de Storage: leer se hereda, escribir se cierra        |
| `e2e/accounts.ts`                                  | `E2E_GUEST_ACCOUNTS`, con su `expected` exacto                   |
| `e2e/sharing.ts`                                   | Cliente invitado y azúcar sobre los tres RPC                     |
| `e2e/sharing-policies.spec.ts`                     | La matriz de permisos, por los dos lados                         |

---

### Task 1: Los cuatro roles y el rol efectivo

**Files:**

- Create: `supabase/migrations/0007_sharing_roles.sql`

**Interfaces:**

- Produces: `public.pet_role(p_pet_id uuid) returns text` — `owner`, `tutor`,
  `sitter`, `relative`, o `null` si quien pregunta no tiene acceso.
  `security definer`, `stable`, `set search_path = public`.
- Produces: `public.pet_owners.expires_at timestamptz` — nulo significa sin fin.
- Consumes: nada.

- [ ] **Step 1: Escribir la migración**

Cinco bloques, en este orden:

1. `alter table public.pet_owners add column expires_at timestamptz;`
2. Migrar los datos **antes** de apretar el `check`, porque `member` deja de
   ser válido. Por cada mascota, la fila con el `joined_at` más antiguo pasa a
   `owner`; todas las demás, a `tutor`. Empates de `joined_at` se rompen por
   `user_id` para que el resultado sea determinista — y si alguna mascota
   acabara con dos `owner` o con ninguno, la migración **lanza**, porque
   descubrirlo en producción es exactamente lo que la spec pide evitar.
3. `alter table public.pet_owners drop constraint`… y volver a crearlo con
   `check (role in ('owner', 'tutor', 'sitter', 'relative'))`. El nombre
   real de la restricción se consulta, no se adivina.
4. `pet_role(p_pet_id uuid)`, cuyo cuerpo es la regla de la §7 entera:

   ```sql
   select case
     when po.expires_at is null or po.expires_at > now() then po.role
     when po.role = 'relative' then null
     else 'relative'
   end
   from public.pet_owners po
   where po.pet_id = p_pet_id and po.user_id = auth.uid();
   ```

   Un acceso vencido **baja a familiar**; un familiar vencido no tiene a dónde
   bajar y pierde el acceso. Es una regla con un borde y no dos.

5. `revoke execute … from public;` y `grant execute … to authenticated;`

- [ ] **Step 2: No se toca ninguna política todavía**

`is_pet_owner` se queda en pie y las diecinueve políticas siguen
preguntándole. Después de esta migración **nadie puede más ni menos que
antes**: la segunda fila pasa de `owner`/`member` a `tutor`, y `is_pet_owner`
solo mira si la fila existe.

- [ ] **Step 3: Aplicar la migración y pasar la suite entera**

Run: `pnpm test:e2e`
Expected: igual que antes — 250 pasadas, 1 saltada. Es la prueba de que esta
tarea no cambió nada, que es justo lo que promete.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0007_sharing_roles.sql
git commit -m "feat(db): pet_owners lleva nivel y caducidad, y nadie cambia de permisos todavía"
```

---

### Task 2: Conceder, cambiar y retirar

**Files:**

- Create: `supabase/migrations/0008_sharing_grants.sql`
- Create: `e2e/sharing.ts`
- Create: `e2e/sharing-policies.spec.ts`

**Interfaces:**

- Produces: `grant_pet_access(p_pet_id uuid, p_user_id uuid, p_role text,
p_expires_at timestamptz)` — inserta o actualiza la fila.
- Produces: `revoke_pet_access(p_pet_id uuid, p_user_id uuid)`.
- Produces: política de lectura de `pet_owners` ampliada a «las filas de las
  mascotas a las que tengo acceso».
- Consumes: `pet_role()` de la tarea 1.

- [ ] **Step 1: Escribir la prueba que falla**

En `e2e/sharing-policies.spec.ts`, sin abrir página. Cuatro aserciones, y las
dos negativas son las que importan:

```ts
test("solo quien abrió la ficha reparte", async () => {
  // owner concede, el invitado lo ve
  // el invitado NO puede concederse a sí mismo nada
  // el invitado NO puede subirse el rol con un update directo
  // owner retira, y el invitado deja de ver la mascota
  // y la entrada que el invitado escribió SIGUE AHÍ (§9)
});
```

La última es la §9 de la spec —«las entradas que escribió se quedan, son lo
que le pasó al perro»— y se prueba aquí porque hoy se cumple por accidente:
`created_by` apunta a `auth.users`, no a `pet_owners`. El día que alguien
añada una clave ajena hacia la membresía, esa prueba es lo único que lo
cuenta.

- [ ] **Step 2: Ejecutarla y verla fallar**

Run: `npx playwright test e2e/sharing-policies.spec.ts`
Expected: FAIL — las funciones no existen.

- [ ] **Step 3: Escribir la migración**

Las dos funciones son `security definer` y **ambas empiezan comprobando
`pet_role(p_pet_id) = 'owner'`**, lanzando si no. Tres reglas más, cada una
cerrando un borde que la spec nombra:

- **Nadie se cambia a sí mismo**: `if p_user_id = auth.uid() then raise`.
  Cubre a la vez que un cuidador se suba y que quien abrió la ficha se retire
  y deje al perro sin nadie que reparta.
- **`owner` no se reparte**: `p_role` solo admite `tutor`, `sitter`,
  `relative`. Dárselo a alguien es transferir el perro, que es un no-objetivo
  de la spec.
- **Prorrogar, cambiar de rol y renombrar son la misma operación**, así que
  `grant_pet_access` hace `insert … on conflict (pet_id, user_id) do update`.
  No hay una segunda función para «editar».

La política de lectura de `pet_owners` pasa de `user_id = auth.uid()` a
`public.pet_role(pet_id) is not null`: quien tiene acceso ve con quién se
comparte. Es la §9.2 del perfil —saber no es privilegio, repartir sí— y sin
ella «Amigos de Loki» no tiene filas que enseñar. No hay recursión: `pet_role`
es `security definer` y no dispara la RLS de la propia tabla, el mismo truco
que `is_pet_owner`.

Sin `grant` de `insert`/`update`/`delete` sobre `pet_owners` a nadie.

- [ ] **Step 4: Ejecutar la prueba y verla pasar**

Run: `npx playwright test e2e/sharing-policies.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0008_sharing_grants.sql e2e/sharing.ts e2e/sharing-policies.spec.ts
git commit -m "feat(db): repartir el acceso es una función, no una política"
```

---

### Task 3: Las quince políticas, por nivel

**Depende del prerrequisito de las cuentas invitadas.**

**Files:**

- Create: `supabase/migrations/0009_role_aware_policies.sql`
- Modify: `e2e/sharing-policies.spec.ts`

- [ ] **Step 1: Escribir la matriz como pruebas que fallan**

Una prueba por celda que cambia, por los dos lados. La matriz es la §1 de la
spec y se transcribe aquí porque es lo que la migración tiene que decir:

| Tabla            | SELECT                     | INSERT                | UPDATE                                    | DELETE           |
| ---------------- | -------------------------- | --------------------- | ----------------------------------------- | ---------------- |
| `pets`           | cualquier rol              | —                     | `owner`, `tutor`                          | `owner`          |
| `pet_events`     | cualquier rol              | los tres que escriben | `owner`, `tutor`; `sitter` solo las suyas | igual que UPDATE |
| `pet_weights`    | cualquier rol              | `owner`, `tutor`      | `owner`, `tutor`                          | `owner`, `tutor` |
| `pet_treatments` | `owner`, `tutor`, `sitter` | `owner`, `tutor`      | `owner`, `tutor`                          | `owner`, `tutor` |

Dos celdas merecen su propia prueba por lo fácil que es escribirlas al revés:
**el familiar no lee `pet_treatments` en absoluto** —es la única tabla que se
le esconde entera, y es lo que permite que la fila del perro se lea igual para
todos— y **el cuidador edita y borra solo lo suyo**, vía `created_by =
auth.uid()`, que es la §10.

- [ ] **Step 2: Ejecutarlas y verlas fallar**

Expected: FAIL — hoy cualquier miembro puede todo.

- [ ] **Step 3: Escribir la migración**

Quince `alter policy … using (…)`, no `drop` + `create`: así no hay ventana en
que la tabla quede sin proteger, que es el razonamiento que `0002` ya dejó
escrito. Cada predicado compara contra `public.pet_role(…)`.

`is_pet_owner` queda sin llamantes. **Se deja en pie y se marca como obsoleta
en un comentario**: borrarla es una migración de una línea el día que se
confirme que nada externa la llama, y ese día no es éste.

- [ ] **Step 4: Ejecutar la matriz y la suite entera**

Run: `pnpm test:e2e`
Expected: la matriz en verde **y las 250 de siempre también** — el dueño de su
propia mascota es `owner` y no ha perdido nada.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(db): las políticas preguntan qué nivel, no si eres miembro"
```

---

### Task 4: La autoría no se escribe a mano

**Files:**

- Create: `supabase/migrations/0010_authorship.sql`
- Modify: `e2e/sharing-policies.spec.ts`

- [ ] **Step 1: Escribir las dos pruebas que fallan**

- Un `insert` que declara `created_by` de otra persona se guarda con el de
  quien escribe.
- Un tutor corrige la entrada de un cuidador y `created_by` **no se mueve**.

- [ ] **Step 2: Verlas fallar**

Expected: FAIL — hoy la columna tiene valor por defecto y nada más.

- [ ] **Step 3: Escribir la migración**

Una función `force_created_by()` y tres triggers `before insert or update`,
uno por tabla. En alta, `new.created_by := auth.uid()`; en edición,
`new.created_by := old.created_by`. Una función, tres triggers, ninguna
política nueva.

- [ ] **Step 4: Verlas pasar, y pasar la suite**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(db): quién apuntó una entrada deja de ser un dato que se pueda declarar"
```

---

### Task 5: La foto se lee compartida y se escribe por tutores

**Files:**

- Create: `supabase/migrations/0011_photo_writes.sql`
- Modify: `supabase/migrations/0005_pet_photos_bucket.sql` — **solo su
  cabecera**, que hoy afirma lo contrario de lo que hace
- Modify: `e2e/sharing-policies.spec.ts`

- [ ] **Step 1: Escribir las pruebas que fallan**

Un familiar **no** puede subir, reemplazar ni borrar la foto; **sí** puede
leerla. Un tutor puede las cuatro cosas.

- [ ] **Step 2: Verlas fallar**

Expected: FAIL — hoy las cuatro políticas solo preguntan si existes en
`pet_owners`, así que un familiar puede borrar la foto del perro.

- [ ] **Step 3: Escribir la migración y corregir el comentario**

Tres `alter policy` —insert, update, delete— a `pet_role(...) in ('owner',
'tutor')`. La de lectura se reescribe a `pet_role(...) is not null`, que es
ampliarla a lo mismo que ya vale para la fila del perro.

Y la cabecera de `0005` deja de prometer que compartir «gives them the photo
too without touching storage». Es verdad a medias y es de donde salió el
error, así que se reescribe diciendo qué mitad: leer se hereda, escribir no.
Es un comentario y no cambia comportamiento, que es la única razón por la que
se puede tocar una migración ya aplicada.

- [ ] **Step 4: Verlas pasar, y pasar la suite**

- [ ] **Step 5: Commit**

```bash
git commit -m "fix(db): un familiar deja de poder borrar la foto del perro"
```

---

### Task 6: Documentación y versión

**Files:**

- Modify: `README.md` (Arquitectura), `docs/supabase-setup.md`, `AGENTS.md`,
  `CHANGELOG.md`, `package.json`

- [ ] **Step 1: README y `docs/supabase-setup.md`**

La tabla de AGENTS.md lo exige: tocar `supabase/migrations/` obliga a
actualizar la Arquitectura del README, y `docs/supabase-setup.md` si cambia el
flujo de alta — y cambia, porque ahora hay cuentas invitadas que crear.

- [ ] **Step 2: AGENTS.md**

Dos frases que hoy son falsas: que el reparto futuro es «un `insert` en
`pet_owners`» —lo es el modelo de datos, no la superficie de políticas— y la
descripción de `pet_owners` como simple tabla de unión. Y una nueva, que es la
que va a hacer falta: **toda escritura sobre `pet_owners` pasa por una función
`security definer`**, con el porqué en una línea.

- [ ] **Step 3: La versión**

Una entrada de `CHANGELOG.md` y un bump en el mismo commit. No hay nada
visible, y aun así lleva versión: cambia lo que el servidor permite, y la
regla del repositorio no distingue. La entrada lo dice en esos términos, sin
prometer una pantalla que no existe.

Y **`pnpm format` antes de `node scripts/changelog.mjs`**, o el hook
prettifica el changelog después de que el test haya pasado y el módulo
generado queda desincronizado.

- [ ] **Step 4: Commit de release**

```bash
git commit -m "chore(release): v0.30.0"
```

---

## Lo que esta fase deja sin hacer, a propósito

- **Invitaciones**: tabla, código, caducidad del código, alias, canje. Fase 2.
  `grant_pet_access` toma un `user_id` porque en esta fase quien lo llama es
  una prueba; en la fase 2 lo llamará el canje del código, que es quien sabrá
  el `user_id`.
- **Alias.** Vive en la fila de la invitación y viaja a `pet_owners` al
  canjearse (§10 del perfil). La columna puede llegar aquí o allí; llega allí,
  porque sin invitaciones no hay quien la escriba.
- **Pantallas.** Ninguna. La app sigue sin enseñar ni repartir nada.
- **Que el acceso caducado se note en la interfaz.** La política ya lo aplica;
  que la pantalla lo explique es la fase 3.
- **La cola de pendientes que sobrevive al acceso.** `lib/pending.ts` reintenta
  siempre; con el reparto puesto, una subida rechazada por política tiene que
  leerse como `gone` y no como un fallo eterno. Es de la fase en que la app
  empiece a tener roles de verdad, y está escrito en la spec.
- **Qué pasa si se pierde la cuenta de quien abrió la ficha.** La spec no lo
  decide y esta fase lo empeora un poco: ahora hay exactamente un `owner` por
  mascota y `pet_owners` cae en cascada sobre `auth.users`. Merece decisión
  antes de la fase 2.
