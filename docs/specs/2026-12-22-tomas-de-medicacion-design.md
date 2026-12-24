# Las tomas de medicación — diseño

Estado: aprobado por el tutor el 22-12-2026, con dos reservas que solo el uso
puede resolver (ver «Por revisar con el uso»). Se entrega con las enfermedades
(`2026-10-16-illnesses-design.md`), en la misma rama y en una segunda versión.

## El porqué

El veterinario manda «Flora, 1 sobre al día, 7 días» y hoy eso solo se puede
leer. La pregunta de cada noche, «¿le has dado ya la pastilla?», se contesta
preguntando al otro tutor. El 16-10-2026 se aplazó para empezar por algo más
sencillo; el 22-12-2026 el tutor decidió que entra en el plan de las
enfermedades.

Además Medicación sale del botón flotante del diario
(`2026-12-21-medicacion-y-tratamientos-sin-duplicados-design.md`). Sin esta
lista, ni los tutores ni un cuidador tendrían dónde apuntar una dosis.

## Objetivos

- Ver en el día qué medicación toca y cuál se ha dado ya, sin preguntar.
- Apuntar una toma con un toque, con su hora real.
- Que un cuidador pueda marcar tomas sin poder tocar la pauta.
- Que los días con medicación se vean seguidos en el calendario: la racha de
  puntos ámbar que el tutor describió en octubre.

## No-objetivos

- Avisos, recordatorios o notificaciones.
- Calcular dosis, separaciones entre medicamentos o interacciones. «Separar
  la flora de la pastilla 4 h» sigue siendo prosa en la descripción.
- Pautas que no son diarias («un día sí y otro no», «cada semana»). Lo
  mensual ya vive en Tratamientos.
- Un estado «No dada». Si la escupe, es una incidencia.
- Decir quién dio la toma (PRODUCT.md, futurible del 21-12-2026).
- Apuntar una dosis suelta, sin pauta. Ver «Lo que se enmienda».

## Anti-objetivos

- **Que alguien dé una dosis dos veces por fiarse de la app.** Una toma dada no
  puede volver a verse pendiente por un toque sin querer, un cambio de horas o
  una pantalla atrasada.
- **Una hora falsa.** Las tres filas del 15-12-2025 llevaban la hora de
  apuntarlas y no la de darlas. Marcar tarde no puede guardar en silencio la
  hora de marcar.
- **Una regañina.** «Sin confirmar» informa; ni rojo ni cuenta atrás.
- **Obligar a rellenarla.** Una enfermedad sin pauta es un registro completo.

## Enfoques

En todos, la pauta es una tabla que cuelga de la enfermedad. Cambia dónde vive
la toma ya dada.

|              | A. Entrada de Medicación                                                                                                    | B. Tabla propia, como las comidas                                     | C. Una tabla para comidas y medicación |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------- |
| **Qué es**   | Marcar crea una fila de `pet_events` ligada a la pauta.                                                                     | Marcar crea una fila en una tabla de marcas nueva.                    | Se generaliza `pet_meal_marks`.        |
| **Sirve ya** | Anillo ámbar, buscador, hoja de corrección, permisos del cuidador.                                                          | Nada.                                                                 | El patrón de las comidas.              |
| **Cuesta**   | Tres columnas en `pet_events` y leer las tomas por su día de pauta. Un familiar ve las tomas dadas, como hoy ve Medicación. | Otra lectura del calendario y del buscador; otra hoja; más políticas. | Rehacer la `0016`, recién estrenada.   |

**Elegido: A**, por el tutor. Una dosis dada a una hora es un hecho, y el
diario es donde viven los hechos (`2026-10-26-compartir-la-ficha-design.md`,
§4). Las marcas de las comidas no son eventos porque una comida confirmada no
tiene hora; una toma de medicación sí.

## Lo que decidió el tutor

- **La toma guarda la hora real** a la que se dio.
- **La toma dada es una entrada de Medicación.**
- **Medicación sale del botón flotante para todos**, también para el cuidador.
- **Un familiar no ve la enfermedad ni su pauta.** Sí ve las tomas dadas.
- **Las enfermedades se pueden buscar** desde el buscador del diario.

## Cómo se ve

### En el día

```
REGISTRO DE HOY
09:12  Paseo de Ane · 45 min
  🍽    Desayuno                       ✓
10:05  Medicación                     ✓     ← dada, a su hora real
 💊    Flora · 1 sobre
 💊    Panicur · 1 pastilla           ○     ← prevista a las 16:00
```

- **Una toma pendiente sale en el registro a la altura de su hora prevista**,
  con la píldora ámbar y sin escribir la hora: escrita, parecería la hora a la
  que se dio.
- **Dada, es una fila normal del diario** con su hora real y un check. Se toca
  entera y abre la hoja de siempre, con la hora, la nota y Borrar.
- **Una hora después de la prevista, y en días pasados, dice «Sin
  confirmar».** Es la regla de las comidas.
- A la misma hora, una toma pendiente va detrás de la comida. Las dadas son
  entradas y siguen el orden que ya tienen.
- Un día con tomas pendientes no enseña el estado vacío del registro.

### Marcar

- **Un toque en el círculo, si estás a menos de 2 horas de la prevista:**
  queda dada con la hora de ese momento.
- **En otro caso abre la hoja**, ya rellena, para confirmar la hora: la
  prevista, o la actual si la prevista aún no ha llegado.
- **El check de una toma dada no la desmarca.** Se borra desde su hoja, que
  pregunta antes. En las comidas basta otro toque; aquí un toque sin querer
  haría que alguien repitiera la dosis.
- **Si el otro ya la había marcado, se dice**: «Ya estaba apuntada a las
  10:05», y el día se vuelve a leer. En las comidas la app calla; aquí quien
  llega segundo puede haber dado otra dosis.
- Sin conexión, la marca falla y se dice. No hay cola.

### La toma de las 23:30 dada a las 00:20

Pertenece a la pauta de ayer y ocurrió hoy. Las dos cosas se guardan.

- **Si está dada se decide por el día de la pauta**, no por las entradas del
  día. Ayer no puede seguir diciendo «Sin confirmar».
- **Ayer la enseña dada**, a la altura de su hora prevista: «Dada a las 00:20
  del día siguiente». Hoy sale como entrada normal a las 00:20.
- **La regla de las 2 horas mira el reloj, no la página.** Pasada la
  medianoche, un toque en la página de ayer guarda la hora de ese momento, ya
  de hoy.
- **En la hoja, una hora escrita se lee en el día de la pauta o en el
  siguiente**, el que quede más cerca de la prevista y nunca en el futuro.
  Si es el siguiente, la hoja lo dice debajo de la hora. Sin esto, «00:20»
  guardaría casi 24 horas antes.

### La pauta, en la enfermedad

```
Vómitos y diarrea
Desde el 21 de diciembre

Posible infección parasitaria por giardias…

MEDICACIÓN
Flora · 1 sobre                        Editar
10:00 · hasta el 27 de diciembre
Panicur · 1 pastilla                   Editar
16:00 · sin fecha de fin
+ Añadir medicación

[Cerrar]  [Editar]
```

- **Tocar una enfermedad la abre en lectura**, con el Markdown dibujado y la
  pauta debajo. «Editar» lleva al formulario. El gesto de las nueve de la
  noche es leer.
- **Todo pasa en la misma hoja**, que cambia de contenido; nunca una hoja
  sobre otra.
- **Al guardar una enfermedad nueva, la hoja se queda en lectura**, con
  «Añadir medicación» a mano.
- **Cada medicación:** nombre, cantidad (texto libre, opcional), sus horas (de
  1 a 4), desde cuándo y cuántos días. Sin días, sigue hasta que alguien la
  termine: «hasta que se corte la diarrea».
- **Las horas se añaden y se quitan una a una**, sin el contador de la dieta:
  al pasar de dos tomas a una hay que poder decir cuál se quita.
- **«Terminar»** la quita desde hoy. Las tomas ya dadas se quedan en el diario.
- **Un cuidador lee la pauta y no ve «Editar», «Añadir medicación» ni
  «Terminar».** La base los rechazaría sin dar error, y la app diría
  «guardado» sin haber guardado.

## Decisiones del autor

No las tomó el tutor; están aquí para que las revise.

### Comportamiento

- **Cambiar la pauta vale también para los días pasados.** Las tomas dadas no
  se mueven, porque copian el nombre y la cantidad. Lo único que cambia es qué
  sale «Sin confirmar» en un día anterior. Guardar versiones, como en la
  dieta, es mucho aparato para algo que dura una semana.
- **Cambiar las horas no reabre una toma dada ni da por dada otra.** La marca
  apunta a la posición de la toma, y una posición no cambia de dueño: al
  guardar no se reordena, quitar una hora deja su hueco y añadir otra va
  al final, o a un hueco si ya no cabe. La app ordena solo al pintar.
- **El primer día enseña todas sus tomas**, también las de antes de la
  consulta. Se quedan «Sin confirmar», que no afirma nada. Si molesta, la
  pauta puede empezar mañana.
- **Borrar una enfermedad pregunta antes** y borra su pauta. Las tomas dadas se
  quedan como Medicación suelta.
- **Terminar una pauta que empezó hoy, o que aún no ha empezado, la borra**,
  porque no llegó a tener ningún día anterior.
- **El buscador encuentra la enfermedad por su título, su descripción y los
  nombres de su pauta.** Las tomas dadas ya salen con el chip Medicación.

### Modelo de datos

Dos migraciones, una por versión, porque cada una se aplica a mano antes de su
build.

**`0018`, las enfermedades (v0.41.0).** `pet_illnesses`:

- `started_on date`, `title` (de 1 a 80 caracteres, no en blanco),
  `description` (hasta 2.000), y autoría y fechas como las demás.
- El límite de 500 de las notas se queda corto: el ejemplo del tutor mide 496
  caracteres, y es una sola receta.
- Lectura para dueño, tutor y cuidador; escritura para dueño y tutor. Es la
  matriz de `pet_treatments`.
- **`started_on <= current_date + 1` va en las políticas de inserción y de
  actualización**, no solo en el campo de fecha. Es la lección de la `0017`.
- `created_by` lo fija el disparador de la `0010`.

**`0019`, las tomas (v0.42.0).** `pet_illness_medicines`:

- `illness_id`, `pet_id`, `name` (hasta 40), `amount` (hasta 30, opcional),
  `times time[]` (hasta 4 posiciones, con al menos una hora; un nulo es el
  hueco de una hora quitada), `starts_on`, `ends_on` (nulo es «sin
  fecha de fin»; nunca antes de `starts_on`).
- **Las horas van en una columna y no en una tabla hija.** Así cada medicación
  se guarda en una sola escritura, sin función.
- La clave ajena a la enfermedad incluye `pet_id`: una pauta no puede colgar
  de la enfermedad de otra ficha. Misma matriz de permisos.

Y tres columnas en `pet_events`, todas nulas salvo en una toma:

- `medicine_id`, `dose_slot` (de 1 a 4) y `dose_day`. Si está la primera
  tienen que estar las otras dos, y solo con `kind = 'medication'`.
- **`unique (medicine_id, dose_day, dose_slot)`** es la regla para dos móviles
  a la vez.
- La clave ajena incluye `pet_id`, y al borrar la medicación deja a nulo solo
  `medicine_id`: el hecho se queda y pierde el enlace. Las otras dos
  sobreviven sin efecto, y por eso la regla de arriba va en un solo sentido.
  Pide Postgres 15 o posterior; el proyecto corre 17.6 (comprobado el
  22-12-2026).
- `dose_day` no puede alejarse más de un día de `occurred_at` en UTC.
- Las políticas de `pet_events` no cambian: ya dejan al cuidador insertar y
  corregir lo suyo.

### Orden de entrega

- **v0.41.0:** enfermedades en Salud, en el día, en el calendario y en el
  buscador. Medicación sigue en el botón.
- **v0.42.0:** la pauta y sus tomas, y Medicación sale del botón. Así no hay
  ninguna versión sin sitio para apuntar una dosis.

## Por revisar con el uso

El tutor aprobó el diseño con reservas sobre dos decisiones, que no quiere
corregir hasta probarlas con datos y días reales:

- **Que cambiar la pauta alcance a los días pasados.** Si molesta, la salida
  es dar historia a la pauta, como la dieta: cada cambio, una fila con su
  fecha. Las tomas dadas ya copian su nombre y su cantidad, así que ese cambio
  no las toca.
- **Que no haya dosis sueltas sin pauta**, que es lo que hoy hace Medicación en
  el botón. Si hacen falta, basta con devolver `medication` a la lista del
  botón: la clase, su hoja y sus filas siguen existiendo.

Por eso ninguna de las dos puertas se cierra al construir: Medicación sale de
la lista del botón y no de `KINDS`, y nada supone que toda fila de Medicación
tenga una pauta detrás.

## Lo que se enmienda

- **«Una toma suelta sigue siendo posible sin pauta detrás»**
  (`2026-10-26-compartir-la-ficha-design.md`, §4). Deja de serlo al salir
  Medicación del botón. El tutor dijo el 16-10-2026 que toda la medicación
  viene del veterinario. Si un día hace falta, la puerta es volver a ofrecer
  Medicación en el botón.
- **La spec de enfermedades**: la lista de tomas deja de estar aplazada, y
  «Closing the diary's `Medicación` door» se resuelve aquí.
- **PRODUCT.md**: las entradas del 11-09-2026 (episodios) y del 16-10-2026
  (tratamientos en el diario) se actualizan al implementar.

## A cargo de quien construye

- La forma exacta de la fila pendiente y de los formularios, dentro de lo que
  ya usan las comidas y los tratamientos.
- Los textos que no están aquí, con la voz de PRODUCT.md.

## Enmienda del 24-12-2026

Sale de escribir la primera pauta real, la de las giardias. «2 pastillas, 1/4
cada 8 h» son ocho tomas que empiezan a mitad de un día, y no había forma de
decirlo: ni un número de días ni «hasta que la termines» lo son.

### Lo que decidió el tutor

- **La medicación empieza el día de la enfermedad**, no hoy. Lo normal es
  apuntarlo todo al volver del veterinario. El campo se puede cambiar.
- **Cada medicación lleva una nota opcional**, de hasta 500 caracteres: «con la
  comida, al menos 4 h separada del desparasitante». Se lee en la hoja de la
  enfermedad y en el diario, bajo cada toma pendiente. No es la nota que se
  escribe al dar una toma, y el buscador no la encuentra.
- **Una pauta acaba por días o por tomas.** Con ocho tomas, el diario deja de
  pedirla al marcar la octava, aunque se haya saltado alguna.
- **«Terminar» sale a la vista** en la hoja de la enfermedad, junto a «Editar»,
  y puede acabar hoy.
- **Si hay varias horas, se elige con cuál empieza el primer día.** Las
  anteriores de ese día no aparecen. Sustituye a «el primer día enseña todas
  sus tomas», que sigue valiendo si no se elige nada.

### Decisiones del autor

- **«Terminar» deja la pauta en la última toma dada**, y la pregunta dice cuál
  es antes de confirmar. Lo que quedaba después sin marcar desaparece: es lo
  que hace falta al pasar a limpio una enfermedad de hace meses. Sin ninguna
  toma dada se queda como estaba: acaba ayer o, si no tuvo ningún día anterior,
  se borra.
- **Las tomas se cuentan por las dadas, no por las previstas.** Borrar una toma
  dada devuelve una a la cuenta y el diario vuelve a pedirla.
- **Una pauta tiene un solo final.** Terminar a mano una contada la convierte
  en una con último día. La base rechaza las dos cosas a la vez.
- **La toma con la que empieza o acaba se guarda por posición**, como la marca.
  Si esa hora se quita de la pauta, cuenta el día entero.

### Modelo de datos

**`0021`** añade a `pet_illness_medicines` `note`, `total_doses` (de 1 a 999),
`first_slot` y `last_slot` (de 1 a 4). Todas admiten nulo, y nulo es lo que una
pauta significaba hasta ahora. Las políticas no cambian: son de la fila entera.
La `0020` es de otra rama y ninguna de las dos depende de la otra.

## Segunda enmienda del 24-12-2026

Sale de probar la v0.43.0 en el móvil.

### Lo que decidió el tutor

- **El calendario distingue tres días de medicación**: aro vacío si no se ha
  dado ninguna toma, medio lleno si falta alguna y relleno si están todas. Solo
  hasta hoy. Es un aro por día, no uno por medicación.
- **Una enfermedad se marca con una cruz roja** el día que empieza. El punto
  rojo queda solo para las incidencias, y si coinciden se ven los dos.
- **Una toma dada ofrece «Terminar con esta toma»**, que la deja como la última
  de su pauta. Desde una toma pendiente no se ofrece nada: se abre la anterior y
  se termina con esa.
- **El aviso al terminar llama la atención**: icono y borde, con la pregunta
  alineada con el párrafo. La opción que cambia algo lleva el foco, salvo que no
  se pueda deshacer.
- **«Editar» y «Terminar» son botones de icono** en la fila de cada medicación.
  Con una tercera acción habrá que decidir cuáles pasan a un menú.
- **El selector Días | Tomas lleva iconos.**

### Decisiones del autor

- **«Terminar» deja de ser rojo.** El rojo es para lo que se destruye, y una
  pauta terminada se reabre con «Editar». Solo el caso en que la pauta se borra
  (sin ninguna toma dada y sin ningún día anterior a hoy) lo lleva, con «No se
  puede deshacer» y el foco en «No».
- **Un antiparasitario, una vacuna o una medicación sin pauta cuentan como
  dados.** Con una pauta pendiente el mismo día, el día queda a medias.
- **Una toma dada pasada la medianoche llena el día de su pauta**, no el del
  reloj: es donde el diario la enseña.

## Tercera enmienda del 24-12-2026: las preguntas salen a un diálogo

Sale de probar la v0.44.0 en el móvil.

### Lo que decidió el tutor

- **La pregunta de terminar o borrar una medicación salta en un diálogo**, no
  dentro de la hoja. Ahí estaba apretada, y sus botones competían con el que la
  abre y con los de las demás medicaciones.
- **El mismo diálogo sirve para todas las preguntas que salían dentro de una
  hoja**: terminar con una toma, borrar un registro, borrar una enfermedad y
  quitar la dieta.
- **Esas acciones suben encima de Cancelar y Guardar, a la izquierda**: lejos de
  Guardar, que es el botón de casi siempre, para no pulsarlas sin querer ni
  taparlas con el dedo.
- **«Terminar con esta toma» pasa a llamarse «Última toma».**
- **El icono de terminar es un octágono**, la señal de stop. El círculo con un
  cuadrado se leía como el STOP de un reproductor.
- **Los textos cortos que explican, avisan o dan un error se reparten entre sus
  líneas** (`text-wrap: balance`) como regla de la app.
- **La leyenda del calendario va en dos líneas**: los objetivos del día en una y
  la salud, con las incidencias, en la otra. En su móvil ya salía así, pero solo
  porque el ancho lo pedía.

### Decisiones del autor

- **El octágono lleva una raya, no el signo de pausa**: una pauta terminada no
  se reanuda sola, y la pausa lo prometería.
- **En el diálogo la respuesta con el foco es el botón relleno**: «Sí» si se
  puede deshacer, «No» si no se puede.
- **«Borrar» va siempre el primero por la izquierda**, así está en el mismo
  sitio haya o no «Última toma».
- **Un fallo se lee dentro del diálogo.** El aviso flotante queda debajo de él.
- **Borrar la ficha entera sigue en su hoja**: pide escribir el nombre y necesita
  el teclado.

## Cuarta enmienda del 24-12-2026: el color dice qué pasa al pulsar

Sale de revisar las capturas de la v0.45.0 y de leer las guías de Apple, Material,
Carbon, Primer, Equinor y NN/g.

### Lo que decidió el tutor

- **Una guía de botones para toda la app**, por lo que pasa al pulsar:

| Color           | Acción                                     | Dónde                                          |
| --------------- | ------------------------------------------ | ---------------------------------------------- |
| Violeta relleno | El paso principal                          | Uno por pantalla, a la derecha                 |
| Borde gris      | Salir sin hacer nada                       | A la izquierda                                 |
| Azul            | Abrir o editar: no cambia nada por sí solo | Enlaces e iconos                               |
| Ámbar           | Para algo y se puede deshacer              | Enlaces e iconos; pregunta antes               |
| Rojo            | Destruye y no se puede deshacer            | Con su palabra, encima del pie; pregunta antes |

- **En un diálogo, «Cancelar» va a la izquierda y la acción a la derecha,
  siempre.** «Terminar» va en violeta relleno. «Borrar» lleva solo el borde
  rojo, y entonces nada va relleno.
- **Los botones dicen lo que hacen**: «Cancelar», «Terminar», «Borrar» y
  «Quitar» en vez de «No» y «Sí».
- **Una medicación apuntada por error se borra desde «Editar»**, como todo lo
  demás. La fila se queda con el octágono y el lápiz.
- **Borrar un peso o un tratamiento también pregunta**, y su botón sube encima
  del pie. Quien pesa una vez al año pierde más con un toque sin querer.
- **Las flechas del calendario se ven con el teléfono en modo claro.**
- **Todo diálogo explica qué pasa al confirmar**, en una o dos frases, con el
  icono en la misma línea que el título. «No se puede deshacer» queda para lo que
  no se puede volver a escribir de memoria: una enfermedad y la ficha entera.
- **Quitar la foto también pregunta**, en rojo.
- **«Quitar» una hora es una X**, en azul o en gris a elegir.

### Decisiones del autor

- **La X va en gris**, como las demás de la app: no guarda nada, y en azul cada
  fila competiría con «Añadir otra hora».
- **El rojo relleno queda para borrar la ficha**, donde ya se ha escrito el
  nombre de la mascota.
- **Borrar una medicación deja en el diario las tomas dadas**, igual que al
  borrar su enfermedad.
