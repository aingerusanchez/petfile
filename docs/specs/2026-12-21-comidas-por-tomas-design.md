# Las comidas, por tomas — diseño

Estado: acordado el 21-12-2026, en conversación con el tutor, y revisado ese
mismo día sobre tres maquetas. Plan: `docs/plans/2026-12-21-comidas-por-tomas.md`.

Empezó como un análisis: seguir apuntando comidas como hasta ahora o pasar a
una lista de checks. La conclusión es pasar a los checks, y este documento es
su diseño.

## El porqué

Con sus palabras, el tutor: «tanto mi pareja o yo nos hemos olvidado de añadir
la comida (desayuno o cena) varios días». Y lo que busca: «agilizar o facilitar
el proceso de registrar esas tomas en el diario, aunque sea a posteriori. Para
que cuando de verdad no haya comido alguna de las tomas, sea verídico y exija
una explicación», igual que busca una razón detrás de un día sin el objetivo
de paseo cumplido. «Lo que se premia es la confirmación de si ya ha comido, y
no el qué.»

## Cómo se han usado las comidas

Consulta del 21-12-2026 sobre la ficha real: 186 comidas en 102 días, de
septiembre a diciembre de 2026.

- **Dos tomas al día es la norma.** 71 días con dos comidas, 25 con una, 5 con
  tres y 1 con cuatro. Caen entre las 9 y las 11 (100) y entre las 21 y las 23
  (78); a mediodía casi nada.
- **Uno de cada cuatro días tiene una sola comida apuntada**, casi siempre sin
  la cena. Hoy no hay forma de saber si fue olvido o ayuno.
- **El texto registra qué y cuánto**: «200 ffj pollo + 60 pienso», «175 ffj +
  70 rcpm», «200 ffj fish + 70 sp salmón». Más de cuarenta variantes; la más
  repetida son 13 de 186. Solo 12 veces el texto es «desayuno» o «cena».
- **La ración cambió varias veces en cuatro meses**: la comida natural de 175
  a 200 g por toma, el pienso entre 55 y 75 g, y tres marcas de pienso.
- **21 notas**: extras (zanahoria, kéfir, palitos de conejo), pastillas dadas
  con la comida y el desglose de la ración.
- **Apuntan los dos tutores** (133 y 53) **y a menudo tarde**: la mitad en la
  primera media hora, una de cada diez más de siete horas después.
- Las terceras y cuartas comidas del día son extras: un kong, una zanahoria.

## Decisiones anteriores que toca

- **«Meals carry no mark, and the reason is a modelling statement: eating is
  assumed, so the absence of a meal is not data — it is an incident somebody
  has to log» (PRODUCT.md, 10-09-2026).** Se enmienda a sabiendas, en dos
  mitades:
  - _Comer deja de darse por hecho_: el diario pregunta por cada toma.
  - _La ausencia sigue sin ser un dato por sí sola_: una toma sin marcar no
    afirma nada. Que no comió lo sigue teniendo que decir alguien, y ahora
    tiene un sitio propio en vez de una incidencia.
  - Lo del calendario se queda: las comidas no llevan marca.
- **«What the app computes from gets columns» (10-09-2026).** La pauta y la
  marca de cada toma son cosas de las que la app calcula (qué tomas faltan),
  así que llevan columnas y no `details`.
- **«The exercise goal is not versioned, and that is accepted»
  (10-09-2026).** Aquí no se acepta: una pauta sin fecha reescribiría lo que
  se esperaba de los días pasados. La pauta lleva fecha de inicio.
- **«Every entry is a correction waiting to happen» (10-09-2026).** Tocar la
  fila abre su hoja. Se respeta y decide el gesto.
- **«One weight per day, and saving twice is a correction» (11-09-2026).** El
  mismo recurso para dos tutores: una marca por día y toma.
- **«A bad stool does not become an incident by itself» (11-09-2026).**
  Tampoco una toma sin comer: no crea incidencia ni marca en el calendario.
- **El día pinta los tratamientos fuera del registro porque no tienen hora**
  (`app/(tabs)/index.tsx`, «an hourless row inside it was always a guest»).
  Una toma pendiente tampoco la tiene y **sí va dentro del registro**, a la
  altura de su hora, porque el tutor la pidió en el cronograma. La
  diferencia: la toma tiene una hora aproximada que es suya; el tratamiento no
  tiene ninguna.
- **Spec de enfermedades, lista diaria de tomas de medicación (aplazada el
  16-10-2026).** Es el mismo mecanismo: tareas del día que marca cualquiera de
  los dos. Esta spec no lo construye ni se adelanta a él: cuando se diseñe,
  se decidirá si generaliza lo de aquí o lo copia.

## Objetivos

- Confirmar una toma con un toque, el mismo día o después.
- Que se distinga a la vista lo confirmado, lo que nadie ha confirmado y lo que
  no comió.
- Que «no ha comido» lleve siempre su explicación.
- Que la pauta se defina una vez por mascota y cambie cuando cambia el animal,
  sin tocar los días ya pasados.
- Que el nombre del pienso y de la comida sigan pudiéndose buscar.

## No-objetivos

- Avisos, recordatorios o notificaciones.
- Consejo nutricional, o relacionar la ración con el peso.
- Tomas con cantidades distintas entre sí. La cantidad diaria se reparte a
  partes iguales; lo demás va en la nota.
- Marcar el calendario.
- Reasignar las 186 comidas ya apuntadas a tomas.
- La lista de tomas de medicación.

## Anti-objetivos

- **Un ayuno falso.** Una toma que el diario da por no comida porque alguien
  se olvidó de marcarla es peor que no tener pauta.
- **Una regañina.** «Sin confirmar» informa; no lleva rojo ni ámbar ni cuenta
  atrás. Es la regla del nivel 0 del objetivo de paseo (20-10-2026).
- **Más trabajo que hoy** en el día corriente. Si confirmar cuesta más de un
  toque, se dejará de usar como se dejó de apuntar la cena.
- **Perder el «qué».** Si el nombre del pienso deja de quedar escrito, el
  buscador ya no contesta cuándo comió cada cosa.

## Enfoques

|                     | Seguir como hoy               | Como hoy, con atajo                              | Checks por toma con pauta                                                        |
| ------------------- | ----------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- |
| **Qué es**          | Texto libre por comida.       | Lo mismo, y el campo propone los últimos textos. | La pauta vive en el perfil; cada toma sale en el día y se confirma con un toque. |
| **Arregla**         | Nada.                         | Teclear la ración cada vez.                      | El olvido, y que una toma sin comer sea un dato.                                 |
| **No arregla**      | No distingue olvido de ayuno. | Tampoco.                                         | —                                                                                |
| **Se pierde**       | —                             | —                                                | El «qué» tecleado de cada comida.                                                |
| **Modelo de datos** | Nada.                         | Nada.                                            | Pauta con fecha de inicio y una marca única por día y toma.                      |
| **Tamaño**          | Cero.                         | Pequeño.                                         | Grande, del orden de los tratamientos.                                           |

**Elegido: los checks**, por el tutor. Lo que busca, que la ausencia sea
verídica, no lo da ninguna de las otras dos.

## Lo decidido

### La pauta, en el perfil

Una por mascota, en Perfil, junto al objetivo de paseo. El ejemplo del tutor,
que es el de Loki hoy:

- **Qué come:** Pienso · Mezcla · Comida → _Mezcla_.
- **Cantidad diaria:** pienso 140 g, comida 400 g.
- **Tomas:** 2, cada una con **una hora aproximada**: Desayuno hacia las
  10:00, Cena hacia las 22:00.

El tutor empezó pidiendo una franja por toma (de 9:00 a 11:00, de 21:30 a
23:00) y la cambió por una sola hora al ver la maqueta: es un campo en vez de
dos, y la pauta tiene que ser fácil de rellenar. La hora solo sirve para
ordenar la toma en el día.

Y, acordado después: **la composición va escrita en la pauta** (el nombre del
pienso y el de la comida), para que cada toma confirmada la lleve copiada.

La pauta cambia con el animal: el pienso de cachorro pasó a adulto a los doce
meses, después entró la comida natural con su transición, y las cantidades se
han ido ajustando al peso y a la actividad.

El tutor quiere llevar la pauta también al alta de la mascota, opcional como
la actividad. **Esta entrega no lo incluye** (decisión del autor): la pauta
nace en el perfil y el alta la gana después.

### Las tomas, en el día

```
REGISTRO
09:12  🐾 Paseo · 45 min
  ✓    🍽 Desayuno                    ← confirmada
          200 g FfJ + 70 g SP salmón
14:30  🐾 Paseo · 1h 10m
  ○    🍽 Cena                        ← sin marcar
          200 g FfJ + 70 g SP salmón
```

- Cada toma de la pauta sale en el registro del día, a la altura de su hora.
- **La fila es como las demás del registro**: sin borde ni fondo propio, y se
  toca entera.
- **Dos zonas en la fila.** Tocar el círculo la confirma, y tocarlo otra vez
  la desmarca. Tocar la fila abre su hoja.
- **Lo que dice la fila.** Una toma confirmada no dice «Ha comido»: lo dice
  el check, y es el caso de casi todos los días. El tutor: «cuando todo está
  bajo normalidad, no hace falta dar explicaciones extra». Enseña el nombre y
  la ración. Solo lo que se sale de lo normal lleva palabras: «Ha comido
  poco», «No ha comido», y la nota si la hay. La nota va **debajo de la
  ración** desde la v0.40.2: antes ocupaba su sitio, y con los gramos
  corregibles tapaba justo lo que se había cambiado. Solo «No ha comido» va
  sin ración («No ha comido · ha vomitado»).
- **Las tomas no llevan hora.** Su sitio en el día lo da la hora de la pauta.
  El tutor: si las dos se marcan por la noche después de cenar, la hora
  guardada sería «ambigua y confusa». La hora es para lo que sí la tiene, como
  el kong de media tarde, que se apunta como comida libre.
- **Un día con pauta no enseña el estado vacío del registro**: sale un check
  por cada toma.
- **Sin pauta, el día sigue como hoy.** Quien no la ha rellenado apunta las
  comidas a mano desde el botón flotante, y un día sin nada se abre con el
  estado vacío de siempre. Confirmado por el tutor el 21-12-2026.
- **El día del cumpleaños, la tarta violeta está en el recuadro del
  registro.** Es la del calendario: el icono `Cake` en `accent-focus`. El
  tutor: «para que el día siga mostrando algo especial». Sin esto, el saludo
  que hoy vive en el estado vacío se perdería con la pauta.
- La proteína del día y cualquier otro detalle van en la nota.
- **«Comida» sigue en el botón flotante** para lo que no es una toma: el kong,
  la zanahoria, los palitos.

### La hoja de la toma

```
Desayuno
¿Ha comido?   [ Sí | Poco | No ]
Nota          No ha querido comer después de la vacuna
              [Cancelar]  [Guardar]
```

Elegida frente a deslizar la fila o una pulsación larga: son gestos ocultos, y
«no ha comido» se usa tan pocas veces que nadie recordaría el gesto.

- **Tres estados, en un grupo de botones.** «Ha comido», «Ha comido poco» y
  «No ha comido». Si la toma ya está marcada, la hoja se abre con su estado
  elegido.
- **Guardar va a la derecha**, al alcance del pulgar diestro, con Cancelar a
  su izquierda: es el orden que ya tiene la hoja de las demás entradas. Una
  preferencia para zurdos lo invertiría; no es parte de esta entrega.
- **El hueco de la nota invita**, con algo como «Hoy tocaba pollo 🍗».
- **«Ha comido poco» es un estado propio.** El tutor: sirve «para detectar
  fases de malestar físico o psicológico», no solo enfermedades
  gastrointestinales. Su caso real: poco antes del año Loki pasó de vaciar el
  bol en un minuto a dar dos bocados, y hubo que bajar el pienso.
- **«No ha comido» no se guarda sin nota.** En los otros dos es opcional.
- **Un campo de gramos por cada alimento de la dieta** (v0.40.1, 22-12-2026).
  Salen al contestar «Sí» o «Poco», ya con los de la dieta, así que el día
  normal no pide nada más. Son para el día que dejó parte, los días en que se
  cambian las cantidades y el día en que la comida no ha llegado o está mala.
  - **Un 0 es «de esto, nada»**: con un solo alimento servido la fila dice
    «Desayuno (solo pienso)». Los dos a 0 no se guardan: eso es «No».
  - **La app no propone otra cantidad.** La v0.40.0 ponía el doble del alimento
    que quedaba, tras un selector «Mezcla, Pienso, Comida». Se quitó el mismo
    día: cuánto hay que subir depende de las calorías, que la app no conoce, y
    un doble puesto por ella se podía guardar sin que nadie lo mirara. Sin él,
    los campos dicen lo mismo que el selector y caben en una fila a 320 dp.
  - **Se guarda en el texto de la ración**, «Solo pienso: 140 g Select
    Picart», y no en una columna: la marca ya copia ese texto, el buscador ya
    lo lee y un cambio de dieta no lo reescribe.
  - El círculo no desmarca de un toque unos gramos corregidos: abre la hoja,
    como con una nota.
- **«Posponer» no es un estado.** Una toma pospuesta sigue sin marcar; se
  confirma cuando se da.
- **La hoja no tiene más acciones que Cancelar y Guardar.** No hay «Quitar la
  marca» aparte: el tutor la vio redundante con desmarcar desde la lista.
- **«No ha comido» y no «Ayuno»**: cubre el ayuno decidido y el «no ha
  querido»; la nota dice cuál.

### Lo que dice una toma sin marcar

- **«Sin confirmar», y nada más.** No afirma que no comió.
- Se queda así en los días pasados y se puede resolver cuando sea.

### Dos tutores

- **Una sola marca por día y toma.** El segundo toque no crea otra fila.
- Si un móvil desfasado marca una toma que el otro ya marcó, gana la primera y
  esa pantalla se pone al día, sin error. Es la regla de la parada en cola
  (`replayStop`, en `lib/events.ts`): gana la que llegó antes.

### El historial

- Las comidas ya apuntadas se quedan como están.
- Los días anteriores a la primera pauta no esperan nada y no enseñan huecos.

## Decisiones del autor

No las tomó el tutor; están aquí para que las revise. La excepción es la
tabla propia para las marcas: se propuso tras la revisión en frío, en lugar de
filas de `pet_events`, y el tutor la confirmó el 21-12-2026.

### Modelo de datos

- **La pauta es una tabla nueva, `pet_meal_plans`**, con una fila por cambio:
  `pet_id`, `starts_on` (fecha), el tipo (`kibble`, `mixed`, `fresh`), y por
  componente su nombre y sus gramos diarios. `unique (pet_id, starts_on)`.
- **Sus tomas son filas hijas, `pet_meal_plan_slots`**: posición, nombre y
  hora aproximada como un `time` sin zona (es el reloj de casa). Por la regla del
  10-09-2026 no van en `jsonb`.
- **Pauta y tomas se guardan juntas o no se guardan**: una función SQL
  `security invoker`, para que las políticas sigan decidiendo.
- **La marca de una toma es una tabla propia, `pet_meal_marks`**: `pet_id`,
  `day` (fecha), `slot` (la posición), `status` (`eaten`, `partial`,
  `skipped`), el nombre de la toma y el texto de la ración copiados, `note`,
  y la autoría como en las demás. No guarda hora: cuándo se marcó ya lo dice
  `created_at`, y no se enseña. `unique (pet_id, day, slot)`.
- **Por qué no una fila de `pet_events`**, que fue la primera idea. Esa tabla
  es de cosas que pasaron a una hora, y `occurred_at` no admite nulos. Un «No
  ha comido» no pasó a ninguna hora, y las tomas no la llevan. Guardarlas ahí
  obligaba a inventar una hora de ancla, que además podía caer en el futuro
  (confirmar la cena por la mañana) o en otro día, y a poner excepciones en cuatro sitios que hoy comparten todas las entradas:
  la fila del día, `updateEvent`, `validateEvent` y `eventsForDay`. Es la
  misma razón por la que pesos y tratamientos tienen tabla propia, y la que
  dio la spec de enfermedades para la suya.
- **Lo que cuesta la tabla propia.** Cuatro políticas, calcadas de las de
  `pet_events` en `0009` (marcan dueño, tutor y cuidador; el cuidador solo
  corrige las suyas; leen todos los roles con acceso), el disparador de
  autoría de `0010`, una lectura más en el día y una fuente más en el
  buscador.
- **La marca copia el nombre de la toma y el texto de la ración**, para que
  un cambio de pauta no reescriba lo ya confirmado y el buscador lo encuentre.
- **El segundo toque se resuelve con la violación del índice** (`23505`), no
  con un upsert: el móvil que llega tarde recibe el conflicto, lo trata como
  «ya estaba marcada» y relee el día. `lib/failures.ts` no tiene hoy esa rama.
- **Políticas de la pauta:** la lee cualquier rol con acceso vigente (el
  diario la necesita para pintar las tomas) y la escriben dueño y tutor, como
  la ficha.
- **La migración es `0016_meal_plans.sql`.** El `0014` sigue vacío a
  propósito: `AGENTS.md` dice que no lo hay, por la que se escribió y se quitó
  el 16-12-2026, y reutilizar el número obligaba a matizar esa regla en tres
  documentos. `0016` es además el orden en que se escribió.

### La pauta en el tiempo

- **Una pauta empieza el día que se guarda, nunca hacia atrás.** No hay campo
  de fecha. Guardar dos veces el mismo día es corregir; guardar otro día es
  una pauta nueva desde ese día. Así el pasado no se reescribe nunca.
- **El día usa la pauta vigente ese día**: la de `starts_on` más reciente que
  no sea posterior.
- **Corregir la pauta el mismo día no pierde lo ya marcado.** Las marcas van
  por posición: la primera toma marcada sigue siendo la primera de la pauta
  corregida. Una marca cuya posición ya no existe (se pasó de tres tomas a
  dos) se sigue viendo en su día con el nombre que copió.
- **Se puede dejar sin pauta**: una pauta sin tomas desde hoy. Los días
  siguientes vuelven a no esperar nada.
- **El primer día de una pauta no reconcilia nada.** Si esa mañana ya había
  una comida libre apuntada, el desayuno sale sin marcar igual; el tutor lo
  confirma o lo deja.
- **La ración de una toma es la cantidad diaria entre el número de tomas**,
  redondeada al gramo, con el nombre de cada componente: «200 g FfJ + 70 g SP
  salmón».

### El día

- **La toma se ordena por la hora de su pauta.** En la columna de la hora va
  el círculo.
- **El círculo solo desmarca lo que no tiene nada que perder**: un «Ha comido»
  sin nota. Si la marca lleva nota u otro estado, el toque abre la hoja.
- **Una marca con nota u otro estado se quita en la hoja, desde el propio
  grupo de botones**: tocar el estado elegido lo suelta, y guardar sin ninguno
  deja la toma sin marcar. Así no hace falta una acción más. Es el caso raro:
  haber marcado «No ha comido» en la toma o el día que no era.
- **Guardar sigue la regla de la hoja actual**: apagado mientras no haya nada
  que guardar. Una nota escrita sin estado elegido, en una toma sin marcar,
  pide el estado.
- **En el grupo de botones los estados se abrevian**: «¿Ha comido?» y debajo
  «Sí», «Poco», «No». Tres rótulos largos no caben en una fila del móvil. La
  fila del diario dice el estado entero cuando lo dice.
- **Abierta desde una toma sin marcar, la hoja no trae ningún estado
  elegido.** El «sí» ya tiene su toque en la lista; quien abre la hoja viene
  a decir otra cosa.
- **Las tomas de hoy salen desde por la mañana**, también la cena, y se pueden
  confirmar antes de su hora.
- **Una toma sin marcar no dice nada hasta que se le pasa la hora.** El
  círculo vacío basta; «Pendiente» era otra explicación de lo normal. Una hora
  después de la suya, y en los días pasados, dice «Sin confirmar».
- **La tarta del cumpleaños abre el recuadro, con la frase que hoy dice el
  estado vacío**: la tarta y «Loki cumple 3 años», en la primera línea, encima
  de las tomas. La cabecera del día ya dice «Cumpleaños de Loki»; los años
  solo los dice esa frase (`home-empty`), y con ella no se pierden.
- **La línea sale en cualquier cumpleaños que se mire**, de hoy o pasado, haya
  pauta o no y haya entradas o no. Hoy el saludo desaparece al apuntar lo
  primero; una regla sola es más fácil de construir y de explicar que «solo
  con tomas». Como hoy, no sale el día del nacimiento.
- **La invitación al paseo se queda donde está**: «¿Un paseo por la playa o
  montaña para celebrarlo?» solo sale cuando el recuadro no tiene nada más,
  que con pauta es nunca.
- **La tarta es adorno y no se pulsa.** El lector de pantalla dice la frase y
  calla el icono, igual que con los emojis de la cabecera. La que vuelve a
  tirar el confeti es la del perfil. El color llega de `tokens.ts`, como en el
  calendario; el tamaño lo fija el plan y se comprueba en el teléfono.
- **«Aún no ha salido» no cambia**: es la cabecera del paseo, no el registro.
- **Sin color de alarma en ningún estado.** El rojo y el ámbar son del
  calendario, y las comidas no lo marcan. «Ha comido poco» y «No ha comido»
  se distinguen por sus palabras y su glifo.
- **Un conflicto desde la hoja no se traga lo escrito.** Si el otro móvil
  marcó la toma mientras esta hoja estaba abierta, la hoja se queda, dice que
  ya estaba marcada y enseña cómo; guardar entonces es corregir esa marca. El
  silencio vale para el toque en el círculo, que no lleva nada que perder.
- **Sin cobertura, marcar falla como cualquier otra entrada**, con su aviso.
  La cola del móvil sigue siendo solo para la parada del paseo (21-10-2026).
- **El calendario no sabe de las marcas.** Un día con tomas confirmadas y
  ninguna otra entrada se dibuja como «sin registros». Hoy una comida libre
  hace que el día cuente; con un perro que pasea a diario el caso es raro, y
  se acepta.

### El buscador

No existe todavía (`2026-12-21-buscador-del-diario-design.md`). Si se
construye antes, esta entrega le añade las marcas como una fuente más: se mira
en el nombre de la toma, el texto de la ración, la nota y las palabras del
estado («Ha comido poco», «No ha comido»). Es como se ve una fase de mal comer
mientras no haya otra cosa: la lista por año con su recuento.

## Lo que hay que respetar al construirlo

- La regla de la pauta vigente, el reparto de la ración, el orden de las tomas
  en el día y qué dice cada fila son funciones puras en `lib/`, con tests.
- Un test e2e con dos sesiones que marcan la misma toma: una sola fila.
- `e2e/sharing-policies.spec.ts` gana las dos tablas nuevas: un extraño no
  lee ni marca, un cuidador marca y no corrige lo ajeno.
- `lib/database.types.ts` se regenera, no se parchea.
- README (Arquitectura) y `docs/supabase-setup.md` se actualizan con la
  migración, por la tabla de `AGENTS.md`.
- PRODUCT.md: la entrada del 10-09-2026 sobre las comidas se reescribe con la
  enmienda de arriba.
- Todo lo demás de `AGENTS.md` y `components/AGENTS.md`, y comprobado en el
  móvil: la fila tiene dos zonas de toque y cada una mide `TOUCH_TARGET`.

## Entregas y modelo de datos

**Una entrega.** La pauta y las tomas salen juntas. Separadas, una pauta
guardada antes de que el diario supiera marcarlas dejaría una ristra de días
«Sin confirmar» al lado de comidas libres que nadie va a reasignar. Si el
trabajo se parte para revisarlo, va en la misma rama y se publica a la vez.

**Modelo de datos:** tres tablas nuevas (`pet_meal_plans`,
`pet_meal_plan_slots`, `pet_meal_marks`) con sus políticas, y una función para
guardar la pauta. `pet_events` no se toca y ninguna fila existente se
modifica.

## Dependencias

- **Buscador:** independiente. Si va antes, esta entrega le añade las marcas.
- **Enfermedades:** independiente.
- **Compartir fase 2, avisos según el tiempo, icono:** ninguna.

## Lo que este documento no decide

- El texto exacto de etiquetas, estados y avisos.
- El formulario de la pauta: su disposición y cuántas tomas admite.
- Los glifos de cada estado.
- Si un día de «Ha comido poco» repetido merece algún día una vista propia.
