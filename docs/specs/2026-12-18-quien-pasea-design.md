# Quién pasea a Loki — diseño

**Estado:** construido en v0.34.0 (21-12-2026); plan en `docs/plans/2026-12-21-quien-pasea.md`. Primera de dos features
encadenadas; la segunda, el diálogo del paseo compartido, necesita este nombre
para decir quién abrió el paseo.

## Por qué

Con dos tutores en la misma ficha, el diario no dice quién sacó a Loki.
`pet_events.created_by` lo guarda desde `0006` y `0010` lo fija para que nadie
pueda declararlo ni moverlo, pero nada en `app/`, `components/` ni `lib/` lo
lee. Además de servir al diálogo, el nombre en la fila sirve como registro de
quién da más paseos.

## Qué se ve

- **Un paseo en marcha se titula «De paseo con Mikel»**; terminado, **«Paseo
  con Mikel»**. Para todos los que ven el diario, **incluido el propio Mikel**:
  el título dice quién pasea, no quién mira.
- **Quien registra el paseo es quien aparece.** Si salen los dos, el nombre es
  el de quien pulsó «Empezar paseo» o lo apuntó a mano. No se modela el paseo
  compartido.
- **Sin nombre, el título es «Paseo»**, como hoy: se sobreentiende «Paseo de
  Loki». Pasa con un paseo sin autor (`created_by` nulo, cuenta borrada), con
  una cuenta sin nombre en Google, y mientras los nombres no han llegado o no
  se han podido leer. **Nunca hay un texto de relleno** («Alguien de casa»).
- **Afecta también a los paseos anteriores a esta versión**: `created_by` ya
  estaba escrito, así que el diario entero gana el nombre.
- La descripción no cambia: «En marcha» en el paseo vivo, la duración en el
  terminado. El nombre accesible de la fila usa el mismo título.
- **Solo los paseos.** Comida, medicación e incidente siguen como están.

## De dónde sale el nombre

**Del perfil de Google, solo el nombre de pila** («Mikel Palazuelo» → «Mikel»),
leído por la base de datos y nunca abierto a otras cuentas.

Hoy la app no puede leerlo: `profiles` existe desde `0001` pero su política es
`profiles are self-readable` (`id = auth.uid()`). `pet_owners` sí es legible
por todo el que tiene acceso a la ficha (`0008`), pero no lleva nombres.

**Una migración, `0015_walk_author_names.sql`**, añade
`public.walk_author_names(p_pet_id uuid)`:

- Devuelve `(user_id, name)` para cada autor distinto de un **paseo** de esa
  ficha, y nada más: ni el nombre completo, ni la foto, ni el correo, ni los
  autores de otras clases de registro.
- **Solo si quien llama tiene acceso a la ficha** (`pet_role(p_pet_id) is not
null`). Si no, devuelve cero filas — la misma respuesta que una ficha sin
  paseos, así que no sirve para averiguar si una ficha existe (el oráculo que
  `0012` cerró).
- `security definer`, porque tiene que leer `profiles` y `auth.users` por
  encima de su RLS; `search_path` vacío y nombres cualificados.
- **El nombre es `profiles.display_name`, y si está vacío, el `full_name` o
  `name` de `auth.users.raw_user_meta_data`.** El segundo hace falta porque el
  relleno de `0001` creó perfiles **sin nombre** para las cuentas que ya
  existían al aplicarla.
- **Es de un autor, no de un miembro**: si a alguien se le retira el acceso,
  su perfil sigue existiendo y sus paseos conservan el nombre.

Se numera `0015` y no `0014` para que nadie la confunda con la que se retiró el
16-12-2026, que no tiene nada que ver con esta.

**La app lo pide una vez por ficha**, junto al día, y vuelve a pedirlo solo si
aparece un autor que no conoce. Si la lectura falla no hay error en pantalla:
los títulos se quedan en «Paseo», que es verdad, y ninguna lectura que alguien
pidió falla por un nombre.

## Enfoques considerados

- **Función por ficha** (elegido). Mínimo dato fuera de la base de datos, sin
  tocar políticas, y el alias futuro cabe en la misma función.
- **Copiar el nombre al apuntar el paseo.** Un trigger guardaría el nombre en
  la fila. Lo más literal de «el nombre que se guardó», pero es otro campo de
  autoría que proteger contra ediciones como `0010` protege `created_by`, y
  copia un dato personal en cada fila.
- **Ampliar la política de `profiles`.** Descartado por la spec del perfil del
  perro (§10, enmienda 4): expone nombre completo y foto, y un `using` mal
  escrito en esa tabla cruza cuentas.

El tutor eligió el primero con el mismo criterio que el formulario de alta:
pedir y exponer lo mínimo de cada persona.

## Consecuencia aceptada

El nombre se lee al mostrar, no se congela al escribir. Hoy eso no cambia nada
—`display_name` no se reescribe nunca—, pero **cuando llegue el alias** de las
invitaciones (spec del perfil del perro, §10), renombrar a alguien cambiará
también el título de sus paseos antiguos.

## Fuera de esta rama

- **El alias.** Se escribe en la hoja de invitar, que no existe; añadir hoy una
  columna que nada rellena sería prometer algo que no existe. Cuando llegue,
  `walk_author_names` devuelve el alias si lo hay y si no el nombre de Google,
  y la app no cambia.
- **Quién dio la comida** y el resto de clases de registro: futurible, en
  PRODUCT.md.

## Lo que necesita del tutor

**La migración se aplica a mano** (SQL Editor, `docs/supabase-setup.md`): ni
la app ni la suite e2e pueden aplicarla, y las pruebas e2e del nombre se saltan,
diciendo por qué, hasta que esté aplicada.

## Pruebas

- **Unidad**: el título de un paseo según autor, nombre y si está en marcha,
  incluidos los casos sin nombre.
- **e2e**: el título con nombre, en marcha y terminado; sin nombre, «Paseo»;
  un paseo del otro tutor lleva su nombre; y la función no devuelve nada a
  una cuenta sin acceso a la ficha.
