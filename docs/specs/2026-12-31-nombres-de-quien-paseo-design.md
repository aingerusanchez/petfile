# Los nombres de quien paseó — diseño

**Estado:** aprobado y construido (31-12-2026). Continúa
`2026-12-18-quien-pasea-design.md`, que daba por perdido el nombre al borrarse
una cuenta.

## Por qué

El historial de un perro dura más que las cuentas de quien lo paseó: una
expareja, alguien que ha muerto. Sus paseos ocurrieron, y saber con quién salió
el perro es parte de lo que el diario guarda.

## Qué se ve

- **Un paseo sigue diciendo «Paseo con Ane»** aunque Ane ya no tenga acceso a
  la ficha o su cuenta se haya borrado. También al buscar «ane».
- Quien perdió el acceso **ya conserva hoy el nombre**: su cuenta sigue
  existiendo, y `home-author.spec.ts` lo prueba. Lo nuevo es la cuenta borrada.
- El nombre es el de quien **apuntó** el paseo, como ahora, y solo el de pila.
- Una cuenta sin nombre sigue dando «Paseo». No hay pantalla nueva.

## Cómo

Una migración, `0022_past_walkers.sql`, y ningún cambio en el código de la app:

- **Tabla `private.past_walkers`**: ficha, id de la cuenta y nombre de pila. En
  el esquema que la API no publica (`0012`), sin permisos para nadie. Se borra
  con la ficha.
- **Un disparador antes de borrar una cuenta** copia ahí su nombre, una fila por
  cada perro que paseó.
- **`pet_events.created_by` deja de tener clave ajena**, para que el id
  sobreviva a la cuenta. Es lo que une el paseo con su nombre, y lo que
  distingue a dos personas que se llamen igual.
- **`walk_author_names` mira esa tabla en último lugar**: mientras la cuenta
  exista manda su perfil.
- **`force_created_by()` no deja vaciar nunca el autor en `pet_events`.** La
  excepción de `0020` lo permite cuando la cuenta ya no existe, y sin este
  cambio quien puede editar un paseo podría borrarle el nombre (medido). En
  pesos, tratamientos, dietas, tomas y enfermedades la `0020` sigue igual.

## Enfoques considerados

- **Tabla aparte** (elegido por el usuario el 31-12-2026).
- **`rol: null` en `pet_owners`.** La columna no admite nulos, la fila se borra
  con la cuenta, y es la tabla que decide quién ve al perro.
- **Copiar el nombre en cada paseo.** Obliga a cambiar el diario, el buscador y
  las protecciones, y confunde a dos personas con el mismo nombre.

## Consecuencias aceptadas

- **Las demás entradas del diario de esa cuenta** (comidas, medicación,
  incidentes) también conservan el id, porque comparten tabla con los paseos.
  No se enseña en ningún sitio ni lleva a un nombre.
- **Queda un nombre de pila de alguien sin cuenta.** Lo ve solo quien tiene
  acceso a la ficha. Olvidarlo es borrar su fila desde el SQL Editor. El
  botón llegará con la lista de personas con acceso (PET-22).
- **No es retroactivo**, y no hace falta: ninguna cuenta con entradas se había
  borrado al aplicar la `0020`. **No hay que borrar ninguna hasta aplicar la
  `0022`.**
- Volver a pegar la `0010` o la `0020` repone la función antigua; después va
  siempre la `0022`.

## Pruebas

- **Postgres local**: nombre con la cuenta viva, sin acceso y borrada; registro
  ilegible por la API; un extraño no recibe nada; el autor no se vacía a mano;
  la ficha se lleva su registro.
- **e2e**: ya cubierto, sin pruebas nuevas: retirado el acceso, el nombre sigue
  (`home-author.spec.ts`), y la API no publica `private`
  (`sharing-policies.spec.ts`). **Borrar una cuenta queda fuera**: la suite no
  tiene `service_role`.

## Fuera de aquí

**«Paseando junto a…»** (PET-82): un botón sencillo para añadir a un paseo, con su
avatar, a otra persona con acceso al perro; más adelante, quizá también
«amigos», tutores de otros perros que conocen al nuestro. Es otra función, con
pantalla y diseño propios. Enseñar avatares ajenos pide abrir un dato que hoy
no sale de `profiles`.
