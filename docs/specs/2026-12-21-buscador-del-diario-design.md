# El buscador del diario — diseño

Estado: acordado el 21-12-2026, en conversación con el tutor, y revisado el
mismo día al escribir el plan (`docs/plans/2026-12-21-buscador-del-diario.md`).
La revisión cambió la caché, las sugerencias, el rol de familiar, la ruta y el
orden de entrega; está recogida en «Revisión al planificar», al final, y las
secciones que tocó ya dicen lo nuevo.

## El porqué

El diario solo se recorre por fechas. Para encontrar algo por lo que se
escribió hay dos caminos y los dos son a ciegas: pasar meses de calendario
buscando un punto rojo, o las cinco últimas incidencias que lista Salud.

Lo que el tutor quiere encontrar, con sus palabras: la última vez que subieron
a cierto monte, las veces del año o la última vez que vomitó o tuvo diarrea,
el nombre de otro perro en la nota de un paseo, y el nombre de un pienso o una
comida «para comprobar cuándo probó cierta comida o cuándo fue la última vez
que comió pienso de alguna marca».

**El fin es encontrar un día.** La lista de resultados contesta por sí sola
«cuántas veces» y «cuándo fue la última»; cada fila es una puerta al día.

## Lo que hay hoy

- Ninguna búsqueda en el diario. La única de la app está en
  `app/treatments.tsx`: un campo y chips por tipo sobre la lista entera, ya
  descargada, sin distinguir acentos ni mayúsculas (`searchTreatments` y
  `fold`, en `lib/treatments.ts`).
- `/?day=AAAA-MM-DD` abre el diario en un día. Lo usa Salud desde sus
  incidencias.
- El texto de una entrada vive en `pet_events.note` (Markdown), en
  `details.what` (comida, medicación, incidencia) y, en los paseos, en
  `details.stools`: una lista de valores del 1 al 5 cuya palabra («Diarrea»)
  pone la app desde `lib/stools.ts`.
- Tamaño real el 21-12-2026: 584 entradas y 14.540 letras en unos 105 días de
  uso. Unas 2.000 filas y 50 KB de texto al año. 104 de 388 paseos llevan nota.

## Decisiones anteriores que toca

- **«Finding an entry by its words is a separate tool» (PRODUCT.md,
  10-09-2026).** Una lista de resultados a pantalla completa, no parte del
  calendario, porque meterla allí duplicaba esa feature y dejaba las marcas a
  medias. **Se respeta**: el calendario solo aloja la puerta.
- **Spec de enfermedades, respuesta 1 (16-10-2026).** El tutor aceptó que una
  incidencia se encuentra por el punto rojo hasta que exista la búsqueda por
  texto. Esto es esa búsqueda.
- **«Several per walk, only on walks, and nothing on the calendar»
  (11-09-2026).** Las kakas no marcan el calendario. Aquí sí se encuentran por
  su palabra, que es una lectura y no una marca.
- **«An empty state may never stand in for a failed read» (19-10-2026).**
  «No hay resultados» es una afirmación sobre el diario y no puede salir de una
  lectura que falló.
- **«A treatment is read in the diary, marked as medication, and never
  written there» (16-10-2026).** **Se respeta**: los tratamientos se
  encuentran aquí y se leen; su fila lleva al día, y se corrigen en Salud.
- **`0009_role_aware_policies.sql`.** Cualquier rol con acceso vigente lee
  `pet_events`, familiar incluido; `pet_treatments` no lo lee un familiar.

## Objetivos

- Encontrar una entrada del diario por cualquier trozo de lo que se escribió.
- Encontrar igual los tratamientos, que el día ya enseña en su sección.
- Que la lista diga cuántas veces y cuándo fue la última sin abrir nada.
- Llegar al día de un resultado con un toque.
- Filtrar por tipo de entrada, con o sin texto.

## No-objetivos

- **Buscar pesos o datos de la ficha.**
- **Sustituir el buscador de Tratamientos de Salud.** Aquel filtra por los
  tres tipos de tratamiento y se queda como está.
- **Buscar enfermedades.** Entrarán cuando existan, porque se leerán en el
  diario; no antes.
- **Buscar por fecha** («noviembre», «el martes»). Para eso está el calendario.
- **Ordenar por relevancia.** El orden es el del tiempo.
- **Filtrar el calendario por tipo.** «One calendar, and health is an agenda»
  (11-09-2026) deja abierta esa lente; no es esta feature.
- **Editar desde los resultados.** Se corrige en el día, como siempre.

## Anti-objetivos

- **Un resultado que no se encuentra estando escrito.** «pic» tiene que
  encontrar «Picart» y «vomito» tiene que encontrar «vómito». Un buscador que
  falla una vez deja de usarse.
- **Una lista vacía que en realidad es una lectura fallida o a medias.**
- **Una segunda pantalla del día.** Los resultados enseñan lo justo para
  reconocer la entrada; lo demás está en su día.

## Enfoques

Cómo se consulta la base. El tutor eligió A.

|                                      | Cómo busca                                                                                 | Base de datos                                                  | Qué cuesta                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **A. En el móvil**                   | Se lee el diario de la ficha y se filtra con una función pura en `lib/`.                   | Sin migración y sin índice nuevo.                              | Descarga el diario al abrir el buscador: 0,15 MB hoy, medio MB más por año.                                    |
| **B. En el servidor, sin índice**    | Una función SQL con `ilike` sobre `note` y `details->>'what'`, sin acentos con `unaccent`. | Migración con la función y la extensión.                       | Una petición por búsqueda, nada sin cobertura, y las palabras de la app («diarrea», «paseo») repetidas en SQL. |
| **C. En el servidor, con trigramas** | Como B, con un índice GIN de `pg_trgm`.                                                    | Migración, extensión e índice sobre una expresión sin acentos. | Escrituras más caras y complejidad para un volumen que no existe.                                              |

Descartada la búsqueda de texto completo (`tsvector`): corta por palabras y no
encuentra «pic» dentro de «picart».

**Por qué A.** Las palabras del tipo y de las kakas las pone la app, así que
se buscan donde ya están. Filtra mientras se escribe y sigue funcionando sin
cobertura una vez leído. Es lo que ya hace el buscador de tratamientos.

**Cuándo pasar a B.** Cuando el diario de una ficha pase de unas 10.000 filas
(unos cinco años al ritmo actual) o la lectura tarde más de dos segundos en el
móvil. B se escribiría como función `security invoker`, por la lección de
`supabase/AGENTS.md`.

## Lo decidido

### Dónde se entra

Una fila «Buscar en el diario» en la hoja del calendario (la que baja al tocar
la fecha del diario), arriba, sobre el mes. Abre una pantalla completa. La
cabecera del diario no cambia. Elegido por el tutor frente a una lupa en la
cabecera: el calendario ya es donde se va a encontrar un día.

**La ruta es `/search`** (`app/search.tsx`), porque será el buscador general
de la app. Tocar la fila cierra la hoja y empuja `/search`. Tocar un resultado
hace `router.dismissTo("/(tabs)?day=AAAA-MM-DD")`: saca el buscador de la pila
y vuelve a la misma instancia de la pestaña del diario con el parámetro nuevo,
sin remontarla. `router.navigate` no sirve: en esta versión de expo-router
apila una pantalla nueva. **`/(tabs)` y no `/`** (cambiado al construirlo): a
`/` contestan dos archivos, la puerta (`app/index.tsx`) y el diario, y desde
`/search`, fuera de todo grupo, expo-router elige la puerta —comprobado con
`getStateFromPath` sobre el árbol de rutas de la app—; desde Salud, dentro de
`(tabs)`, elige el diario, por eso allí `/?day=` funciona.

### La pantalla

```
‹ Buscar
┌──────────────────────────────┐
│ 🔍 vomit                     │
└──────────────────────────────┘
[Todos] [Paseo] [Comida] [Medicación] [Incidencia] [Tratamiento]

2026 · 4
23 nov  ⚠ Ha vuelto a vomitar
          De nuevo líquido amarillo con…
22 nov  ⚠ Ha vomitado
          Era todo muy líquido, amarillo…
14 oct  ⚠ Ha vomitado
          …toda la cena junto la pastilla…
```

- **Un campo y chips por tipo**, con la forma de `app/treatments.tsx`. «Todos»
  es un chip más.
- **Una fila por entrada, la más reciente arriba**, agrupadas por año. Cada
  cabecera de año lleva su recuento y queda fija al desplazar. Lista
  virtualizada (`SectionList`, como `app/weights.tsx`): el chip Paseo sin
  texto son 388 filas hoy y unas 1.400 al año.
- **La fecha, a la izquierda y una sola vez por día**, con el mes en pequeño
  sobre el número, como la búsqueda de Google Calendar que el tutor dio de
  referencia. Las demás filas del mismo día dejan la columna en blanco.
- **Cada fila enseña** el día, el glifo y el color del tipo (los de `KINDS`),
  el título (`details.what`, o la palabra del tipo si no hay) y el trozo de
  nota donde está la coincidencia.
- **Tocar una fila abre ese día en el diario** y cierra el buscador.

### Los tratamientos también

Decidido por el tutor el 21-12-2026, tras la revisión en frío. El día enseña
los tratamientos en su sección, así que para quien busca están en el diario; y
cuando Medicación salga del botón, un Nexgard nuevo solo existirá como
tratamiento. Sin esto, «nexgard» encontraría los antiguos y no los nuevos.

- **Se mira** en el nombre, en la nota y en la palabra del tipo
  (`treatmentLabel`): lo mismo que mira `searchTreatments`.
- **La fila no lleva hora**, porque `administered_on` es una fecha. Lleva el
  glifo del tipo en ámbar y el título de `describeTreatment`, como
  `TreatmentEntry` en el día.
- **Tocarla abre su día en el diario**, no la hoja de Salud: el fin es
  encontrar el día, y desde su sección se llega a Salud con un toque más.
- **Un solo chip, «Tratamiento»**, para los tres tipos. Distinguirlos es
  trabajo del buscador de Salud.

### Las tomas también

Decidido por el tutor el 22-12-2026, al usarlo: desde la v0.38.0 la comida de
la pauta se apunta marcando tomas, así que «food for joe» no encontraba nada
de lo que el diario enseña ese mismo día. Sirve para ver cuándo se cambió de
una dieta a otra.

- **Se buscan las tomas respondidas** (`pet_meal_marks`), que copiaron su
  nombre y su ración al marcarse. Una toma sin confirmar no afirma nada, y
  aquí tampoco: no sale.
- **Se mira** en el nombre («Cena»), la ración, la nota, la palabra «Comida» y
  el estado si no es un sí («No ha comido»). Una toma que no se comió lo dice
  en su título, para que no cuente como comida.
- **Van en el chip Comida**, con las comidas sueltas.
- **No llevan hora**, así que en su día van tras los tratamientos y antes de
  las entradas con hora, la última del día primero.
- Las lee cualquier rol con acceso (`0016`), familiar incluido, igual que en
  el día.

### Qué coincide

- **Por trozos, sin acentos ni mayúsculas.** `fold` sale de
  `lib/treatments.ts` a un sitio que compartan los dos buscadores.
- **Varias palabras: tienen que estar todas**, en cualquier orden y en
  cualquier campo de la misma entrada. «ffj pavo» encuentra «200 FfJ Pavo + 70
  pienso».
- **Dónde se mira**, por entrada: `details.what`, `note`, la palabra del tipo
  («Paseo», «Comida», «Medicación», «Incidencia») y, en un paseo, las palabras
  de sus kakas (`STOOL_SCALE[].label`). Así «diarrea» encuentra la incidencia
  y los paseos marcados con Diarrea.
- **Y el título de un paseo tal como lo enseña el diario**, con el nombre de
  quien lo empezó («Paseo con Mikel»), desde el 22-12-2026. «mikel» y «laura»
  dan los paseos de cada uno, con su recuento por año. Solo los paseos: las
  demás entradas no enseñan quién las apuntó.
- **Y las tomas respondidas** (ver «Las tomas también»).
- **Un chip sin texto es una búsqueda válida**: todas las entradas de ese tipo.
  Es la lista de incidencias completa que Salud no da.
- **«Todos» sin texto no lista nada.**

### Cómo se lee

- Al abrir la pantalla, si la caché de sesión no lo tiene, se lee el diario
  entero de la ficha activa:
  la fila entera (`select("*")`, como las demás lecturas de `pet_events`;
  lo que pesa es la nota), ordenado por `occurred_at`
  descendente, **en páginas de 1.000**. La API de Supabase de este proyecto
  corta en 1.000 filas por petición (comprobado por el tutor en el panel el
  21-12-2026); sin paginar, la búsqueda perdería las entradas más antiguas sin
  decirlo.
- El índice que ya existe, `pet_events_pet_occurred_idx (pet_id, occurred_at
desc)`, sirve esa lectura. No hay índice nuevo.
- **El orden es total: `occurred_at` descendente y luego `id`**, y las filas
  repetidas entre páginas se descartan por `id`. Sin desempate, dos entradas
  a la misma hora pueden saltar o repetirse entre páginas.
- Los tratamientos se leen con `treatmentsFor`, que ya trae el historial
  entero en una petición: son unas dieciséis filas al año.
- **Se busca sobre lo ya descargado, y eso está aceptado.** Lo que otro móvil
  escriba o borre mientras tanto no aparece hasta refrescar; quien quiera
  cerciorarse tira de la lista hacia abajo.
- **No se enseña ningún resultado hasta tener todas las páginas**: una lista a
  medias daría mal el recuento.

### La caché de sesión

- **La lectura se guarda en memoria hasta que se cierra la app**, por ficha,
  junto con el último texto y el último chip. Reabrir el buscador enseña la
  búsqueda donde se dejó, sin volver a leer. Hoy la búsqueda es local y lo
  que se ahorra es la lectura; si algún día pasa al servidor (enfoque B), lo
  que se guarde será la primera página de resultados.
- **Cualquier escritura de este móvil en lo que se busca la descarta**:
  entradas de `pet_events` (también los cierres de paseo que reenvía la cola)
  de tratamientos y de tomas. Lo recién
  escrito aquí tiene que aparecer siempre: es el anti-objetivo «un resultado
  que no se encuentra estando escrito».
- **Tirar de la lista hacia abajo la vuelve a leer.** Es la forma de traer lo
  que escribió otro móvil.
- **Cerrar sesión la descarta**, para que otra cuenta en el mismo móvil no
  vea la anterior.
- El campo solo recibe el foco al abrir si está vacío: con una búsqueda
  restaurada, el teclado taparía los resultados.

### Las búsquedas frecuentes

- **Se guardan en el móvil (`AsyncStorage`), por cuenta**, no por ficha.
  Otra cuenta que entre en el mismo móvil no ve las de la anterior.
- **Una búsqueda cuenta cuando se abre uno de sus resultados.** Es la señal de
  que sirvió, y evita guardar trozos a medio escribir («gor», «gorb»).
- **Con el campo vacío se sugieren las más usadas; al escribir, las que
  empiezan por lo escrito**, como un autocompletado. Tocar una la escribe en
  el campo.
- Se guarda el texto tal como se escribió y se compara sin acentos ni
  mayúsculas, así que «Gorbea» y «gorbea» suman en la misma.

### Fichas compartidas y RLS

- La lectura pasa por la política de lectura de `pet_events` (`0009`):
  `pet_role(pet_id) is not null`. Todo rol con acceso vigente busca en el
  diario; un acceso caducado no recibe filas. Ninguna política nueva.
- Solo se busca en la ficha activa.
- Los tratamientos pasan por su propia política: los leen dueño, tutor y
  cuidador. A un familiar la base le devuelve cero filas, sin error.
- **Para un familiar no hay chip «Tratamiento»** (decidido por el tutor al
  planificar): buscar en lo que no puede ver no tiene sentido, y el chip
  vacío diría «no hay» cuando lo que pasa es que no se le enseña. El rol sale
  de `myPetRole`, que se lee a la vez que el diario; si esa lectura falla, la
  pantalla enseña el error como con las otras dos.
- **Medicación e Incidencia sí se le enseñan a un familiar**, porque hoy las
  lee en el día. El buscador encuentra lo mismo que el día enseña. Si un
  familiar no debe ver datos de salud, se corrige en RLS y en el día, en una
  tarea aparte, y el buscador lo hereda.
- Cuando entren las enfermedades habrá que repetir la pregunta con su tabla.

## Decisiones del autor

No las tomó el tutor; están aquí para que las revise.

- **En un mismo día, el tratamiento va antes que las entradas con hora**,
  como en el día, donde su sección está sobre el registro.
- **Las cinco lecturas tienen que salir bien** (diario, tratamientos, tomas,
  nombres y rol). La de los nombres falla en silencio en el diario, donde
  «Paseo» a secas es verdad; aquí «no hay resultados para mikel» no lo sería.
  Si falla cualquiera, la pantalla enseña el error de esa y no una lista sin
  su parte.
- **La paginación para en una página vacía**, avanzando por las filas
  recibidas y no por las pedidas. Así sigue siendo correcta si alguien cambia
  el tope de la API, que hoy vale 1.000.
- **La lectura trae también `duration_minutes`**, y la fila de un paseo enseña
  su duración como la enseña el día: es lo que distingue la subida al monte de
  la vuelta a la manzana.
- **Una fila dice por qué ha salido.** Si la coincidencia está en la nota, el
  fragmento. Si está en las kakas de un paseo, sus palabras («Diarrea ·
  Blanda»). Si está en el título o en el tipo, el arranque de la nota si la
  hay. Siempre una cosa de las tres, nunca la entrada entera.
- **Mientras se lee: el esqueleto de la lista**, con el campo y los chips ya
  utilizables, como en Tratamientos.
- **Lectura fallida: `ErrorNote` y un botón Reintentar debajo**, como en
  `app/treatments.tsx`; nunca el estado vacío.
- **Sin coincidencias:** una frase que repite lo buscado.
- **Antes de escribir:** las búsquedas frecuentes, si las hay, y una línea que
  dice dónde se busca. **Ni el campo ni esa línea ponen de ejemplo cosas
  desagradables** («vómito», «diarrea»), decidido por el tutor: eso solo
  tendría sentido en un buscador de salud. Ni entradas recientes.
- **El trozo de nota se enseña como texto llano**, sin las marcas de Markdown,
  centrado en la primera coincidencia y en dos líneas como mucho.
- **La coincidencia se resalta con un fondo, en el título y en el fragmento**
  (token `highlight`), como la búsqueda en página del navegador. Lo eligió el
  tutor en el móvil frente a `font-semibold`, que en los títulos no se ve
  porque ya van en semibold.
- **El chip de Medicación existe mientras el tipo exista en `KINDS`.** Su
  final lo decide el plan de enfermedades
  (`2026-12-21-medicacion-y-tratamientos-sin-duplicados-design.md`).
- ~~**Al tocar un resultado se pierde la búsqueda.**~~ Cambiado al planificar:
  la búsqueda se guarda en la sesión (ver «La caché de sesión»), porque «las
  veces del año» es abrir varios días seguidos.
- **El campo recibe el foco al abrir, si está vacío.**

## Lo que hay que respetar al construirlo

- **`?day=` solo se aplica cuando su valor cambia** (`app/(tabs)/index.tsx`,
  donde se compara con `appliedParam`), y nada lo limpia. Tocar un resultado,
  moverse con las flechas, buscar otra vez y tocar el mismo día no haría nada.
  El plan tiene que limpiar el parámetro una vez aplicado, como Salud limpia
  `?treatment=`.
- **Las palabras de cada tipo viven hoy en `KINDS`, una constante privada de
  la ruta** que además lleva iconos y colores. La búsqueda es pura y está en
  `lib/`, así que las palabras tienen que salir a `lib/`; iconos y colores se
  quedan. Paseo y Comida no tienen color propio: van en el tono de la columna,
  como en el día.
- La función de búsqueda y la que arma el fragmento son puras, viven en `lib/`
  y llevan tests: acentos, varias palabras, kakas, tipo, y una nota cuya
  coincidencia está al final.
- La lectura por páginas lleva un test que falle si deja de paginar.
- La caché lleva un test que falle si una escritura de este móvil no la
  descarta, y las búsquedas frecuentes uno de cómo se cuentan y se ordenan.
- Todo lo de `AGENTS.md` y `components/AGENTS.md`: `Text` y colores de
  `components/ui`, `TOUCH_TARGET`, `pl-4 pr-4` en el campo, nada de
  `@supabase/supabase-js` fuera de `lib/`, versión y entrada en `CHANGELOG.md`.
- Los fallos nombran lo que falló («…para leer el diario»), como el resto.
- Se comprueba en el móvil, no solo en el navegador.

## Entrega y modelo de datos

- **Dos entregas en la misma rama, cada una con su versión.** Primero la
  lectura paginada y el arreglo del calendario (v0.38.2); después el buscador
  (v0.39.0): pantalla, búsqueda sobre entradas y tratamientos, caché,
  búsquedas frecuentes y la fila en la hoja del calendario.
- **No toca el modelo de datos.** Sin migración, sin índice, sin políticas.

## Lo que este documento no decide

- **El texto exacto** de la fila del calendario, del campo, de la línea de
  ayuda y de los estados. El plan propone unos y se confirman en la revisión
  de cada parte.
- **Un mínimo de caracteres para buscar.** Hoy no hace falta: la primera letra
  tarda menos de un segundo con unas 600 entradas (medido el 22-12-2026). Si la
  búsqueda se vuelve más cara, es lo primero que se prueba.

## Defecto latente encontrado de paso

**El calendario pide doce meses de entradas en una sola petición, sin orden y
sin paginar** (`eventsForMonths`, en `lib/events.ts`). Con el tope de 1.000
filas de la API, una ficha que pase de 1.000 entradas en la ventana pierde
marcas sin ningún error. Al ritmo actual, unas 170 filas al mes, eso llega
hacia marzo de 2027. **Verificado el 21-12-2026:** el tutor comprobó en el
panel de Supabase que el tope de la Data API es 1.000 filas.

**Va primero, en la misma rama y con su propia versión** (decidido por el
tutor al planificar). La lectura por páginas que necesita es la misma que usa
el buscador, así que se escribe una vez, la adopta el calendario y sale como
v0.38.2 antes de que empiece el buscador.

## Revisión al planificar (21-12-2026)

Lo que cambió respecto a lo acordado primero, y por qué:

- **Ruta `/search`**, porque será el buscador general, y vuelta al día con
  `router.dismissTo`.
- **Caché de sesión y búsquedas frecuentes**, donde antes no había ni una ni
  otras. Guardar es más barato que volver a buscar, y lo será más si la
  búsqueda pasa al servidor.
- **Sin chip «Tratamiento» para un familiar.** Medicación e Incidencia se le
  siguen enseñando, como en el día.
- **Se acepta buscar sobre datos ya descargados**: lo que otro móvil escriba
  o borre se trae refrescando.
- **Fecha al estilo de Google Calendar** y lista virtualizada con el año fijo.
- **Placeholder y ayuda sin ejemplos desagradables.**
- **Resaltado sí**, con dos formas a comparar en el móvil.
- **Orden: primero la paginación**, como versión propia.

## Revisión tras usarlo en el móvil (22-12-2026)

- **Lupa en la fila del calendario**, delante de «Buscar en el diario».
- **Placeholder:** «Busca por persona, perro o lugar…». Ninguna medicación de
  ejemplo, porque no todos los roles pueden verlas.
- **Ayuda:** «Busca entre las notas de paseos, comidas o medicaciones que se
  hayan apuntado.» En impersonal, porque también encuentra lo que apuntó otro.
- **Sin coincidencias:** «No hay resultados para «baloncesto».»
- **Una X al final del campo** borra el texto de un toque y deja el teclado
  abierto. El chip elegido se queda.
- **Se busca por quien pasea y en las tomas.**
- **Resaltado de fondo.**
- **Las sugerencias, en lista:** una por línea, sin caja, con una lupa y bajo
  «Lo que más buscas»; tres como mucho. En cajas, justo debajo de los filtros,
  parecían filtros. Mientras se escribe, las mismas filas sin título.
