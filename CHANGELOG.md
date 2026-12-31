# Changelog

Lo que ha cambiado en cada versión, en el orden en que pasó.

<!-- Este párrafo se borra al desplegar el MVP: explica una regla que deja de
     existir en cuanto la versión llegue a v1.0.0. -->

Mientras el MVP no esté montado la versión se queda en `0.x`, para que llegar
a `1.0.0` signifique algo. Lo que falta ya no son pantallas: falta que la app
sirva a la casa entera —compartir la ficha con el segundo tutor— y falta
publicarla en una pista de prueba interna con una clave de firma de verdad.
Publicar es lo que la convierte en 1.0.0. `versionCode` se deriva de aquí
(`major * 10000 + minor * 100 + patch`), así que sube sola y de forma monótona
hasta el 1.0.0 — pero **bajar la versión a mano obliga a desinstalar**, porque
Android rechaza la instalación.

Las versiones 0.3.0 y 0.4.x se anotan **en retrospectiva**: ese trabajo entró a
`main` en un solo merge, antes de que este fichero existiera. De 0.5.0 en
adelante cada entrada corresponde a lo que se construyó bajo ese número.

## [v0.46.0] — 2026-12-31

### Añadido

- **Un paseo sigue diciendo quién lo dio aunque esa persona ya no tenga
  cuenta.** Al borrarse una cuenta, sus paseos se quedaban en «Paseo». Ahora la
  base de datos guarda antes su nombre de pila, y el diario y la búsqueda lo
  siguen encontrando. Retirar a alguien el acceso a la ficha ya conservaba el
  nombre, y sigue igual.

### Interno

- Hace falta aplicar `supabase/migrations/0022_past_walkers.sql`. **No recupera
  nombres ya perdidos**: hasta aplicarla no hay que borrar ninguna cuenta que
  haya paseado al perro. La app no cambia.
- Para olvidar a alguien se borra su fila de `private.past_walkers` desde
  Supabase. Todavía no hay botón.

## [v0.45.2] — 2026-12-24

### Corregido

- **Al cerrarse una cuenta, sus entradas se quedan y pierden la firma.** Estaba
  previsto así desde el principio, pero la protección que impide cambiar el
  autor de una entrada deshacía también ese caso, y la entrada seguía a nombre
  de una cuenta que ya no existe. No se veía en pantalla: un paseo sin nombre
  dice «Paseo» de las dos maneras. Donde estorbaba era al restaurar una copia de
  la base de datos, que se habría negado. Ninguna entrada llegó a quedar así.

### Interno

- Hace falta aplicar `supabase/migrations/0020_closed_account_authors.sql`.
  Solo cambia una función: ni tablas, ni tipos, ni la app.

## [v0.45.1] — 2026-12-24

### Cambiado

- **El icono de una enfermedad es la cruz del calendario**, también en el
  diario, en la búsqueda y en el botón de añadir de Salud. Era un termómetro, y
  la leyenda hablaba de una cruz que no salía en ningún otro sitio.

## [v0.45.0] — 2026-12-24

### Añadido

- **Una medicación apuntada por error se borra** desde «Editar». Solo se podía
  terminar, y se quedaba en la enfermedad. Las tomas dadas siguen en el diario.
- **Borrar un peso o un tratamiento y quitar la foto preguntan antes.** Bastaba
  un toque sin querer para perderlos.

### Cambiado

- **Las preguntas de confirmar saltan en un diálogo**, encima de la hoja. Salían
  dentro de ella, apretadas junto al botón que las abría. Cada una explica qué
  pasa al confirmar, y si algo falla se lee ahí mismo.
- **«Borrar» y «Última toma» van encima de Cancelar y Guardar, a la izquierda**,
  lejos de Guardar para no pulsarlos sin querer. «Última toma» se llamaba
  «Terminar con esta toma».
- **El color de un botón dice qué pasa al pulsarlo.** Violeta es el paso
  principal; azul abre o edita; ámbar para algo que se puede retomar; rojo
  borra. «Terminar» pasa a ámbar, con un octágono en vez del cuadrado, que
  parecía el STOP de un reproductor.
- **Quitar una hora de una medicación es una X gris**: no borra nada hasta
  guardar.
- **La leyenda del calendario va en dos líneas**: los objetivos en una y la
  salud en la otra.
- **Los textos cortos se reparten entre sus líneas**, sin una palabra suelta al
  final.

### Arreglado

- **Las flechas del calendario no se veían con el teléfono en modo claro.**
  Tomaban el color del teléfono y salían oscuras sobre el fondo oscuro de la
  app.

## [v0.44.0] — 2026-12-24

### Añadido

- **El calendario dice cuánta medicación se dio.** El aro ámbar sale vacío si
  no se ha dado ninguna toma, medio lleno si falta alguna y relleno si están
  todas. Antes solo decía que hubo alguna, y un día a medias parecía completo.
- **«Terminar con esta toma»**, al abrir la última toma dada en el diario. Para
  cuando se acaban las pastillas: el diario deja de pedir las siguientes, y
  también quita las que quedaron «sin confirmar» detrás.

### Cambiado

- **Una enfermedad se marca con una cruz roja.** Compartía el punto con las
  incidencias y no se sabía cuál de las dos era sin abrir el día. Si coinciden,
  se ven las dos.
- **El aviso al terminar una medicación se lee antes de contestar**, con icono y
  borde. Era una línea pequeña y gris. Si la medicación se va a borrar porque no
  se ha dado ninguna toma, lo dice en rojo y destaca «No».
- **«Terminar» y «Editar» son ahora iconos** en la fila de cada medicación, y
  «Terminar» deja de ser rojo: no destruye nada, se deshace editando.
- **El selector Días | Tomas lleva iconos.**

## [v0.43.0] — 2026-12-24

### Añadido

- **Una medicación acaba por días o por tomas.** «2 pastillas, 1/4 cada 8
  horas» son ocho tomas, y solo se podían escribir días o dejarla abierta. Con
  «Tomas», el diario deja de pedirla al marcar la última, aunque se haya
  saltado alguna, y la hoja dice cuántas van.
- **Se elige con qué toma empieza el primer día.** Si el tratamiento empieza a
  las 16:00, las de esa mañana ya no salen «sin confirmar».
- **Cada medicación lleva una nota**, para «con la comida, al menos 4 h
  separada del desparasitante». Se lee en la enfermedad y en el diario, bajo
  cada toma que falte por dar.

### Cambiado

- **«Terminar» está a la vista**, junto a «Editar»; antes había que entrar a
  editar para encontrarlo. Y puede acabar hoy: deja la medicación en la última
  toma dada, dice cuál es antes de confirmar, y lo que quedaba después sin
  marcar desaparece.

### Corregido

- **Una medicación nueva empieza el día de la enfermedad.** Proponía siempre
  hoy, y al pasar a limpio una enfermedad de enero sus tomas salían en
  diciembre.

### Interno

- Hace falta aplicar `supabase/migrations/0021_illness_medicine_ends.sql`. Sin
  ella no se puede guardar ninguna medicación.

## [v0.42.1] — 2026-12-22

### Corregido

- **Guardar guarda la fecha que se ve.** Escribir una fecha, cerrar el teclado
  con Atrás y pulsar Guardar dejaba la anterior sin decir nada: en Android ese
  gesto no quita el foco del campo, y la fecha solo llegaba al formulario al
  perderlo. Pasaba en todos los formularios con fecha; en el alta contestaba
  «¿Cuándo nació?» con la fecha delante. Ahora llega en cuanto está escrita
  entera.
- **En la hoja de una enfermedad, las tomas se titulan «Medicación».** Se
  llamaban «Pauta», y con una nota que ya empezaba por ese título se leía dos
  veces seguidas.

## [v0.42.0] — 2026-12-22

### Añadido

- **La pauta se apunta en la enfermedad.** «Un sobre al día, siete días» solo
  se podía leer, y «¿le has dado ya la pastilla?» se contestaba preguntando.
  Cada medicación lleva su nombre, la cantidad, de una a cuatro horas, desde
  qué día y cuántos días; sin número, sigue hasta que pulses «Terminar».
- **La escriben quien abrió la ficha y los tutores.** El cuidador la lee y
  marca las tomas. Un familiar no la ve, pero sí las tomas dadas.
- **El día enseña las tomas que tocan**, a la altura de su hora. A menos de
  dos horas, un toque en el círculo la da por dada en ese momento; si no, se
  abre una hoja para decir a qué hora fue. Pasada una hora sin marcar, dice
  «Sin confirmar».
- **La toma dada es una entrada de Medicación** con su hora real. El check no
  se quita con un toque, para que nadie repita la dosis: se borra desde su
  hoja, que pregunta antes.
- **La de las 23:30 dada a las 00:20** cuenta para el día que tocaba, que dice
  «dada a las 00:20 del día siguiente».
- **Si otro ya la había marcado, se dice**: «Ya estaba apuntada a las …». Sin
  conexión la marca falla y se avisa; no queda en cola.
- **El buscador encuentra una enfermedad** también por los nombres de sus
  medicinas.

### Cambiado

- **«Medicación» sale del botón flotante.** Se marca desde su pauta, para que
  la toma quede unida a lo que mandó el veterinario; ya no se puede apuntar
  una suelta. Las que ya estaban siguen ahí, y se corrigen igual.

### Interno

- Hace falta aplicar `supabase/migrations/0019_illness_doses.sql`. Sin ella
  Salud da un error y no deja escribir la pauta, el buscador no puede leer y
  el diario no enseña ninguna toma, sin avisar.

## [v0.41.0] — 2026-12-22

### Añadido

- **Las enfermedades se apuntan en Salud.** Lo que dice el veterinario no tenía
  dónde ir: un diagnóstico y sus tres medicinas acababan como cuatro entradas
  del diario, con horas en las que no había pasado nada. Ahora son una ficha
  con qué tiene, qué día empezó y lo que ha dicho el veterinario, con las
  listas y los titulares de las notas. No hay fecha de fin: el primer día nadie
  sabe cuánto va a durar.
- **Se abre para leer.** A la hora de dar la medicina lo que hace falta es la
  pauta entera, ya compuesta; corregirla o borrarla está en «Editar».
- **La escriben quien abrió la ficha y los tutores.** El cuidador la lee,
  porque es quien puede tener que dar la medicina. Un familiar no la ve.
- **El diario la enseña el día que empezó**, en una sección «Enfermedades» por
  encima de los tratamientos, con sus tres primeras líneas. Tocarla la abre en
  Salud.
- **El calendario marca ese día** con el mismo punto rojo que una incidencia, y
  la leyenda pasa a decir «Incidencia o enfermedad».
- **El buscador las encuentra** por lo que se escribió, y tiene su filtro
  «Enfermedad», que a un familiar no se le ofrece.

### Cambiado

- **Salud ya no lista las incidencias.** La sección «Enfermedades» enseñaba las
  del diario, y ahora enseña enfermedades. Las incidencias siguen donde se
  apuntaron: se encuentran por el punto rojo del calendario o, todas juntas,
  con el filtro «Incidencia» del buscador sin escribir nada.

### Interno

- Hace falta aplicar `supabase/migrations/0018_illnesses.sql`. Sin ella el
  diario no enseña la sección, pero Salud da un error y el buscador no puede
  leer.

## [v0.40.2] — 2026-12-22

### Corregido

- **La nota de una toma ya no tapa lo que comió.** Ocupaba el sitio de la
  ración, y no se perdía nada mientras la ración fue siempre la de la dieta;
  desde que los gramos se corrigen, escondía justo lo que habías cambiado.
  Ahora van las dos: la ración y, debajo, la nota. «No ha comido» sigue
  enseñando solo la nota.
- **Con el teclado abierto, las hojas suben un poco más** y dejan ver enteros
  los botones de abajo. En la de la toma, «Guardar» salía cortado.

## [v0.40.1] — 2026-12-22

### Cambiado

- **La hoja de la toma enseña los gramos de cada alimento, y se corrigen.**
  Sustituye al selector «Mezcla, Pienso, Comida» de la v0.40.0, que solo valía
  para el día en que faltaba uno de los dos. Al contestar «Sí» o «Poco» salen
  «Comida» y «Pienso» con los gramos de la dieta: si ese día dejó parte o
  habéis cambiado las cantidades, se corrigen ahí, y un 0 es «no hubo de esto»,
  que en el diario se sigue leyendo «Desayuno (solo pienso)». Con una dieta de
  un solo alimento sale un campo.
- **La app ya no propone el doble** cuando falta un alimento. Cuánto hay que
  subir el otro depende de sus calorías, que no conoce, y un doble puesto por
  ella se podía guardar sin mirarlo.
- **El círculo no borra unos gramos corregidos**: abre la hoja, como ya hacía
  con una nota.

### Corregido

- **«No se ha podido guardar» se salía del botón** en la hoja de la toma. Ahora
  dice «Sin guardar».

## [v0.40.0] — 2026-12-22

### Añadido

- **Con dieta mezcla, una toma puede decir que solo comió pienso o solo
  comida.** El día que la comida no ha llegado o está mala, la fila decía
  igualmente que había tomado las dos cosas, y la única forma de aclararlo era
  una nota. Al contestar «Sí» o «Poco», la hoja de la toma pregunta «¿Qué ha
  comido?», con «Mezcla» ya puesta: el día normal no pide nada más.
- **Propone el doble de gramos del alimento que queda**, para suplir al que
  falta: 140 g de pienso donde tocaban 70. Se pueden corregir, porque si lo que
  pasó es que dejó la comida en el cuenco, comió los 70 de siempre.
- **El diario lo dice junto al nombre**, «Desayuno (solo pienso)», y debajo pone
  solo lo que comió. El buscador ya no saca ese día al buscar el otro alimento,
  y «solo pienso» los encuentra todos.

## [v0.39.1] — 2026-12-22

### Corregido

- **Parar un paseo sin cobertura ya no pide que lo repitas.** La parada se
  guardaba con su hora y se subía sola, pero el aviso decía «No hay conexión
  para terminar el paseo. Inténtalo otra vez cuando vuelva», como si no hubiera
  servido. Ahora dice «Paseo terminado. Se subirá cuando vuelva la conexión». Y
  uno que no ha llegado al minuto dice que se borrará, que es lo que pasa con
  él.

## [v0.39.0] — 2026-12-22

### Añadido

- **Buscar en el diario.** Hasta ahora, para saber qué día fue la última
  diarrea o cuándo empezó un pienso había que ir hacia atrás día a día. En la
  hoja del calendario hay una fila nueva, «Buscar en el diario», que abre una
  pantalla de búsqueda; tocar un resultado lleva a su día.
- **Encuentra por lo que se escribió y por lo que se marcó:** las notas, lo que
  comió o se le dio, las kakas de los paseos, los tratamientos y la ración de
  las tomas marcadas, así que «food for joe» dice qué días la comió. No hacen
  falta tildes ni la palabra entera. Una toma que no se comió lo dice en su
  título; una sin marcar no sale, porque no afirma nada.
- **Y por quién lo sacó.** El nombre de una persona da sus paseos, con el
  recuento de cada año.
- **Un filtro por tipo**, que también lista un tipo entero sin escribir nada.
  A un familiar no se le ofrece Tratamiento: no los ve en la app, y «no hay
  resultados» no sería verdad.
- **Las búsquedas que más se repiten se ofrecen al abrirla.** Cuenta la que
  acaba abriendo un resultado. Se guardan solo en este móvil y cada cuenta ve
  las suyas.
- **Lo que otro móvil acaba de apuntar aparece al tirar de la lista hacia
  abajo.** El buscador lee el diario una vez por sesión para contestar
  mientras se escribe; lo que se apunta desde este móvil sí sale enseguida.

### Cambiado

- **La pregunta antes de parar el paseo de otra persona, en una sola fila:
  «Parar» a la izquierda y «Que siga» a la derecha.** Los botones iban uno
  encima del otro. La esquina de abajo a la derecha es donde descansa el
  pulgar, y aquí el toque sin querer que cuesta es parar un paseo que no es
  tuyo, porque no se deshace. Al empezar un paseo con otro abierto, el botón
  dice «Parar y salir».

## [v0.38.2] — 2026-12-21

### Corregido

- **El calendario ya no pierde marcas cuando la ficha pasa de 1.000 entradas
  en el último año.** Para pintar sus puntos el calendario pide de una vez los
  doce meses de entradas del diario, y la API de Supabase de este proyecto
  corta cualquier respuesta en 1.000 filas sin devolver ningún error: lo que
  pasa de ahí simplemente no llega. Con unas 170 entradas al mes, una ficha
  llegaría a ese tope hacia marzo de 2027, y desde entonces los días más
  antiguos de la ventana se verían vacíos aunque tuvieran paseos, comidas o
  notas, sin que nada avisara de que faltaban. Ahora la ventana se lee por
  páginas de 1.000, en un orden total (fecha y, para desempatar, el
  identificador), de modo que ninguna entrada se salta ni se repite entre
  páginas, y se sigue pidiendo hasta que una página llega vacía.

## [v0.38.1] — 2026-12-21

### Corregido

- **«Una dieta empieza hoy» lo dicen ahora las tablas, no solo la función que
  la guarda.** La app nunca ha podido fechar una dieta en el pasado, pero la
  regla vivía en un solo sitio: quien abrió la ficha, o un tutor, escribiendo
  a mano contra la API con su propia sesión podía guardar una dieta con fecha
  de hace un mes, cambiar una antigua o borrarla, y los días sin marcar desde
  entonces habrían pasado a esperar otra ración. Lo encontró la revisión que
  corre al subir a `main`. Nadie de fuera de esos dos roles podía hacerlo y
  las tomas ya marcadas guardan su propia ración, así que no se ha perdido
  nada; pero era justo lo que la fecha de inicio existe para impedir.

### Interno

- Hace falta aplicar `supabase/migrations/0017_meal_plan_start_window.sql`.
  Solo cambia políticas: ni tablas, ni tipos, ni la app.

## [v0.38.0] — 2026-12-21

### Cambiado

- **Cancelar a la izquierda y Guardar a la derecha, en toda la app.** Los
  tres formularios del perfil (la ficha, salud y actividad, la dieta) tenían
  el orden contrario al de las hojas: un Guardar ancho y, en la esquina de
  abajo a la derecha, Cancelar como enlace. Esa esquina es donde descansa el
  pulgar, y de los dos es Cancelar el toque sin querer que cuesta algo:
  Guardar está apagado hasta que algo cambia y lo guardado se vuelve a
  editar, mientras que cancelar tira el formulario entero. Ahora son dos
  botones iguales, a mitades, en el orden de las hojas.
- **Las secciones del perfil llevan su icono en la cabecera.** Salud y
  actividad y Alimentación se distinguen de un vistazo; los botones de editar
  conservan el lápiz, que dice la acción y no la sección.
- **Las tomas del resumen de Alimentación, una por línea.** Juntas en una
  fila aguantaban dos; cuatro con nombres de verdad no cabían.
- **«La dieta empieza hoy» se lee como un aviso.** Era la segunda mitad del
  texto de ayuda de la hora, partida donde se acababa el ancho. Ahora va
  aparte, con una marca de nota: guardar una dieta no cambia los días ya
  apuntados, que conservan la que tenían o ninguna.

### Corregido

- **Marcar dos tomas seguidas ya no pierde el segundo toque.** La lectura que
  seguía al primero borraba todos los toques que aún iban de camino, así que
  el círculo de la segunda toma volvía a salir vacío un instante, y un tercer
  toque en ese hueco la marcaba dos veces. Cada lectura retira ahora solo los
  toques que el servidor ya había contestado cuando salió.

## [v0.37.0] — 2026-12-21

### Nuevo

- **Las comidas, por tomas.** En Perfil hay un bloque nuevo, Alimentación,
  donde se define la dieta: qué come (pienso, comida o mezcla, cada uno con su icono),
  cuántos gramos al día y en cuántas tomas, cada una con su nombre y una hora
  aproximada. Con la dieta puesta, el día se abre con una fila por toma y su
  ración ya dividida, un alimento por línea, para que quien prepara el cuenco
  no tenga que hacer la cuenta ni preguntar. Un toque en el círculo de la
  derecha dice que ha comido, y otro lo deshace. Hasta ahora había que
  apuntar cada comida a mano, y a las once de la noche nadie sabía si el otro
  le había dado la cena sin preguntárselo.
- **«Ha comido poco» y «No ha comido» tienen su sitio.** Tocar la fila abre
  una hoja con las tres respuestas y una nota. «No ha comido» siempre pide
  contar qué ha pasado. Soltar la respuesta elegida y guardar quita la marca.
- **Una toma sin contestar no afirma nada.** Pasada una hora de la suya dice
  «(sin confirmar)» junto al nombre y su círculo pasa a ser una interrogación,
  no un «no ha comido»: que no comió lo tiene que decir alguien.
- **Dos móviles, una marca.** Si los dos tutores confirman la misma toma queda
  una sola; y si uno estaba escribiendo una nota mientras el otro marcaba, la
  hoja se lo dice y le deja corregirla sin perder lo escrito.
- **Sin dieta definida, todo sigue como estaba.** Las comidas se apuntan a mano desde
  el botón flotante y un día sin nada se abre vacío: nadie tiene que rellenar
  la alimentación para seguir usando el diario. Y las comidas siguen sin
  marca en el calendario.

### Cambiado

- **El cumpleaños abre el registro del día.** La tarta violeta del calendario
  y «Loki cumple 3 años» son ahora la primera línea del recuadro, haya o no
  entradas; antes solo salía en un día vacío, que con dieta ya no existe.

### Interno

- Hace falta aplicar `supabase/migrations/0016_meal_plans.sql`. Sin ella la
  app funciona igual que la v0.36.0: el diario no pinta tomas y el bloque de
  Alimentación dice que no ha podido leer la dieta.

## [v0.36.0] — 2026-12-21

### Cambiado

- **Terminar el paseo de otro también pregunta.** Con el paseo de Laura ya en
  pantalla, el botón dice «Terminar paseo», y un toque lo cortaba sin
  preguntar: bastaba un roce con Laura todavía en la calle. Ahora sale el
  mismo diálogo —«Laura está paseando a Loki desde las 14:08»— con
  «Terminarlo» o «Déjalo». Tus propios paseos se siguen parando con un toque.

### Corregido

- **Un cuidador ya no «termina» un paseo ajeno que en realidad sigue
  abierto.** La base de datos no le deja cerrarlo, pero tampoco daba error:
  la app lo quitaba de la pantalla, sumaba sus minutos y en la siguiente
  lectura volvía a aparecer en marcha. Ahora el diálogo le dice quién está
  paseando y que solo quien lo empezó o un tutor puede terminarlo.

## [v0.35.0] — 2026-12-21

### Añadido

- **Empezar un paseo cuando el otro tutor ya está fuera pregunta antes.** Un
  teléfono que se ha quedado abierto en la mesa podía seguir ofreciendo
  «Empezar paseo» diez minutos después de que el otro saliera con Loki, y
  pulsar abría un segundo paseo: los minutos contaban dos veces. Ahora la app
  relee el día al pulsar y, si hay un paseo abierto, dice quién lo está dando
  y desde cuándo —«Ane está paseando a Loki desde las 12:35»— con dos
  respuestas: **«Terminarlo y salgo yo»**, que lo apunta entero hasta ahora y
  empieza el tuyo, o **«Déjalo»**.

  - Un **cuidador** ve quién está paseando, pero no se le ofrece terminar un
    paseo que no empezó él: la base de datos se lo ignoraría sin avisar.
  - **Sin conexión**, el cierre se queda esperando como cualquier parada y el
    tuyo no empieza; el aviso lo dice.
  - Si los dos confirmáis **a la vez**, gana el primero y el segundo no ve
    ningún error.

### Corregido

- **Un paseo apuntado a mano solo con la hora de vuelta ya no sale «En
  marcha».** Se guardaba sin duración, igual que uno que está pasando, y la
  pantalla ofrecía pararlo. Los apuntados desde esta versión llevan una marca;
  los de antes pueden seguir leyéndose en marcha durante sus primeras 24 horas.

## [v0.34.0] — 2026-12-21

### Añadido

- **El diario dice quién da cada paseo.** Un paseo en marcha se titula «De
  paseo con Mikel» y, terminado, «Paseo con Mikel», para todos los que ven
  el diario, también para quien lo dio: con dos tutores en la misma ficha no
  había forma de saber quién había sacado a Loki, y leído a lo largo del mes
  es el registro de quién lo saca más. Sale el nombre de quien apuntó el
  paseo, aunque fuerais los dos. Vale también para los paseos de antes de
  esta versión, porque quién los apuntó ya estaba guardado.

  Solo se ve el **nombre de pila** de la cuenta de Google, y solo lo ve quien
  tiene acceso a la ficha. Si no hay nombre, el título sigue siendo «Paseo».
  Y si a alguien se le retira el acceso, sus paseos conservan su nombre.

  **Hace falta aplicar `0015_walk_author_names.sql`** en Supabase; sin ella
  los paseos siguen diciendo «Paseo» y no falla nada más.

## [v0.33.4] — 2026-12-21

### Arreglado

- **Un paseo que pasa de la medianoche ya no se pierde.** Si salías a las
  23:32 y volvías pasadas las doce, el diario dejaba de verlo en marcha: decía
  que el perro aún no había salido, ofrecía empezar otro paseo, y al abrir el
  del día anterior ponía su salida en el campo de la vuelta, así que
  corregirlo la movía. Ahora el paseo sigue en marcha hoy y en el día en que
  empezó, y al pararlo se guarda partido en la medianoche: el día de la salida
  se queda con los minutos hasta las doce, sus notas y sus kakas, y el día
  siguiente recibe un paseo desde las 00:00 con el resto.

## [v0.33.3] — 2026-12-18

### Arreglado

- **La primera vez que se abre la app, la ficha se pide tres veces y no
  cinco.** Sin una mascota elegida todavía, la app apuntaba la más antigua
  como elegida en cuanto la encontraba, y ese apunte —que no cambiaba nada en
  pantalla— hacía que el diario y la barra de abajo volvieran a pedir la misma
  ficha, con la primera petición del diario tirada a medio camino. Ahora la
  elección se guarda para el siguiente arranque sin repetir nada en este.

## [v0.33.2] — 2026-12-17

### Arreglado

- **Cuando tu acceso no deja empezar un paseo, la app lo dice.** Con acceso de
  familiar, o con un acceso de cuidador que ya ha terminado, pulsar «Paseo»
  decía «Algo ha ido mal por nuestro lado al empezar el paseo. Vuelve a
  intentarlo». No había ido nada mal: el servidor contestó que ese acceso no
  puede apuntar, y volver a intentarlo daba el mismo no cada vez. Ahora dice
  que el paseo no ha empezado por el acceso, y que quien abrió la ficha puede
  cambiarlo.

## [v0.33.1] — 2026-12-17

### Arreglado

- **La gráfica de peso ya no esconde la última pesada al entrar.** La gráfica
  centraba el tramo que la lista tiene en pantalla, y cuando ese tramo no
  cabía entero se perdían los dos extremos — el derecho es la pesada más
  reciente, que es la que uno abre la pantalla para leer. Ahora, si el tramo
  no cabe, se queda a la vista lo más reciente; y con la lista abajo del todo,
  el principio del historial.

## [v0.33.0] — 2026-12-17

### Cambiado

- **El confeti del «Día de campeonato» cae en azul y morado, no solo en
  morado.** Era del color del segundo tramo y contaba medio día: para doblar
  el objetivo hay que haberlo alcanzado antes, y alcanzarlo a secas no tira
  confeti desde la v0.15.0, así que el azul no se celebraba en ningún sitio.

- **Parte del confeti tiene forma de cosas de perro.** Algo menos de la mitad
  de las piezas son un hueso, una huella, una galleta con mordisco o una
  pelota; el resto sigue siendo papel, porque una lluvia solo de huesos deja
  de parecer confeti. También en el cumpleaños y al dar de alta una mascota.

## [v0.32.0] — 2026-12-17

### Nuevo

- **Al empezar un paseo, la app recuerda las bolsas y los premios.** Más de
  una vez estábamos tres calles más allá cuando alguien los echó de menos. Al
  pulsar «Paseo» sale un aviso con el nombre del perro —«¿Premios? ¿Bolsitas?
  Venga, que Loki ya está en la puerta.»— y se va solo a los cuatro segundos.

  Son tres frases y cambian cada media jornada, porque una sola deja de leerse
  en una semana. Solo sale en un paseo que empieza en ese momento: uno apuntado
  a mano después ya ha terminado y no hay nada que recordar.

### Cambiado

- **Un aviso que no tiene nada que pulsar ya no bloquea lo que tapa.** Los
  avisos flotan sobre el botón de añadir, y mientras duraban se tragaban el
  toque que iba para él. Ahora el toque pasa. Los que traen un botón propio
  siguen igual.

## [v0.31.2] — 2026-12-16

### Arreglado

- **Parar el paseo sin cobertura ya no deja al perro «de paseo».** La parada
  se guarda para subirla luego —eso no ha cambiado— pero la pantalla seguía
  leyendo la fila abierta del servidor, que todavía no sabe nada, y contaba
  como en curso un paseo que ya habías parado. Es la cara nueva de un arreglo
  viejo: desde la v0.31.1 el diario lee el servidor en vez de la nota del
  teléfono, y esa regla tenía que heredar la que ya existía.

## [v0.31.1] — 2026-12-16

### Arreglado

- **El diario ya sabe que el perro está fuera aunque lo sacara el otro
  teléfono.** Hasta ahora, si tu pareja empezaba el paseo desde su móvil, el
  tuyo mostraba la fila en el registro del día y a la vez decía «Loki aún no
  ha salido», con el botón ofreciendo empezar uno. La fila siempre fue un
  hecho compartido —se escribe en el servidor al pulsar—; lo que era privado
  era quién la leía.

  **Y pulsar ese botón abría un segundo paseo**, uno por teléfono, con los
  minutos contados dos veces contra el objetivo del día al cerrarse los dos.

  De esto sale, sin pedirlo, que **cualquiera de los dos puede parar el
  paseo**: el que vuelve a casa con el perro no tiene que esperar a que lo
  pare quien lo empezó.

- **La gráfica de peso ya no se come su primera etiqueta.** «6,5» se leía
  «5», y «dic 25» se leía «25», recortadas contra el canto de la tarjeta.

## [v0.31.0] — 2026-12-16

La pantalla completa de Peso deja de ser una lista de números y pasa a contar
una progresión.

### Nuevo

- **Cada pesada dice cuánto cambió y en cuánto tiempo.** Antes ponía «22,5 kg»
  y la fecha, y para saber si eso era mucho había que restar a mano la fila de
  arriba y las fechas. Ahora dice «+1,6 kg · 39 d», juntos, porque un cambio
  sin su intervalo no significa nada: cuatrocientos gramos en tres días y en
  tres meses son dos cosas distintas.

- **El día en que la tendencia giró queda señalado.** En el historial de Loki
  es el 2 de septiembre: la pesada que repitió 22,5 kg y reveló que había
  dejado de subir. Esa fila lo dice con palabras en lugar de con un número.

  **Se decide mirando hacia atrás**, y de ahí salen las dos cosas que lo hacen
  fiable: la pesada más reciente nunca lleva marca, porque no hay nada detrás
  que la confirme, y **una bajada pasajera no produce ninguna** — una semana
  mala de cachorro tiene la misma forma que un techo alcanzado, y lo único que
  los separa es lo que viene después.

- **La gráfica dice en qué etapa está, y sigue a la lista.** El tramo en que
  el peso se ha asentado se dibuja más grueso; el de crecimiento, igual que
  siempre. Y al desplazar la lista, la gráfica se mueve con ella y enciende el
  tramo que estás leyendo, para poder mirar una fila y saber qué punto es.

  **También se acerca a lo que estás mirando.** El eje vertical mide el tramo
  visible y no los dieciséis kilos que el perro creció desde cachorro, así que
  el kilo que lleva de adulto ocupa la gráfica entera en lugar de un roce
  plano arriba del todo.

  Nadie configura ese tramo: sale de las propias pesadas. Un cachorro no
  genera ninguno, así que ve la gráfica de siempre.

- **Las notas se leen, y una pesada antigua se puede corregir.** Hasta ahora
  solo podía anotarse la más reciente, desde la tarjeta de Salud, lo que la
  hacía inútil como recordatorio: justamente las pesadas que piden
  explicación —un cambio de pienso, una semana mala, unos días fuera de casa—
  son viejas. Ahora se pulsa la fila y se corrige.

- **Y avisa si hace mucho que nadie pesa.** El umbral no es un número fijo
  sino el ritmo de vuestra propia casa: tres meses sin pesar es raro donde se
  pesa cada mes y normal donde se pesa dos veces al año.

### Cambiado

- **El Aqua de esa pantalla cambia de significado.** Era «la última pesada» y
  pasa a ser «lo que estás mirando»; la última se distingue ahora por tamaño.
  Un color que dice dos cosas en la misma línea no dice ninguna.

## [v0.30.6] — 2026-11-09

### Cambiado

- **Las fechas de la lista de pesos se leen de un vistazo.** Ponía «22 de dic
  de 2025», y lo único que se hace en esa lista es recorrerla buscando en qué
  se diferencia una fila de la de arriba. Los dos «de» son iguales en todas
  las líneas y empujan fuera de sitio justo lo que no es igual. Ahora dice
  «2 nov», «20 oct», «30 dic 2025».

  El año se sigue poniendo solo cuando no es este, que ya era así: en una
  lista casi toda de este año, repetirlo en cada fila sería el ruido que esto
  quita, y las pesadas viejas se distinguen por ser más largas.

## [v0.30.5] — 2026-11-09

### Interno

- **La barra de objetivo barría la pista entera en cada parada, debajo de la
  animación de cerrar un paseo.** Cuando el día cruza un tramo del objetivo,
  el suelo nuevo de la barra entra barriendo de izquierda a derecha. Al parar
  un paseo no se cruza nada —ese suelo ya giró mientras el perro andaba—,
  pero el tramo del día bajaba y volvía a subir en dos fotogramas
  consecutivos por cómo se encadenan los datos, y la barra leía eso como un
  cruce.

  Nadie lo vio nunca, porque el barrido duraba menos que la animación del
  cierre y corría entero por debajo de ella. Medido al arreglarlo: **86
  fotogramas, 701 milisegundos, de un borde al otro**, en una parada
  cualquiera de un día que ya había cumplido el objetivo.

  Ahora no se arma. **No cambia nada de lo que ves** — eso es precisamente
  lo que lo hacía difícil de encontrar.

## [v0.30.4] — 2026-11-05

### Interno

- **Una foto que se quedó suelta ya no la alcanza cualquiera con cuenta.**
  Borrar una ficha se lleva su foto, y desde v0.30.2 la app puede retirarla de
  verdad en lugar de abandonarla en el almacén. Para que pudiera, hubo que
  permitir que una foto sin ficha detrás se pudiera encontrar — y eso se
  permitió a cualquier cuenta con sesión, que es más de lo que hacía falta:
  bastaba con las personas que estaban en esa casa.

  La nota de aquella versión decía que para llegar a una de esas fotos había
  que conocer de antes la ficha. Se midió, y era falso: el almacén llegaba a
  listar las fichas borradas, así que el que preguntara no necesitaba haber
  tenido nada que ver con ellas. Ahora, al borrar una ficha, se apunta quién
  estaba en esa casa en ese momento, y solo esas personas pueden recoger lo
  que quede. **No cambia nada de lo que ves**, y en esta cuenta tampoco cambió
  nada en la práctica: nunca hubo más cuentas que las vuestras y las de
  pruebas.

  Una foto que ya estuviera suelta **antes** de este cambio no se puede
  recoger: no hay a quién apuntar, porque esa casa dejó de existir cuando se
  borró la ficha. No había ninguna.

## [v0.30.3] — 2026-11-05

### Interno

- **Una pregunta que el servidor contestaba a cualquiera.** La versión anterior
  añadió una función que decide si una foto suelta pertenece a una ficha que ya
  no existe. Es lo que permite recoger esas fotos, y está bien. Lo que estaba
  mal es dónde vivía: en la zona del servidor que se publica automáticamente
  como API, así que cualquiera con una cuenta podía preguntarle por el
  identificador de una ficha cualquiera y deducir de la respuesta si esa ficha
  existe. No entrega el nombre, ni la foto, ni nada del diario —solo el sí o el
  no—, y para preguntar hay que tener ya el identificador, que son 122 bits de
  azar y no se adivinan. Nadie podía llegar a ella sin haber tenido antes esa
  ficha delante.

  **Eso vale para la pregunta, no para la foto abandonada.** Mientras una foto
  suelta no se recoge, cualquier cuenta con sesión la puede listar, descargar y
  retirar sin haber tenido nunca nada que ver con esa ficha: el bucket enseña
  el identificador de la ficha borrada, así que ahí tampoco hace falta
  adivinarlo. Está medido y escrito en la cabecera de la `0011`, que es donde
  se decidió abrir esa rama para poder recoger las fotos; esta versión no lo
  cambia ni lo empeora.

  Aun así era una pregunta que no hacía falta contestar desde
  fuera, así que ya no se contesta: la función se ha movido a una zona que la
  API no sirve, donde las reglas de acceso la siguen usando igual y nadie más
  la alcanza.

  Nada cambia en la app. La foto de un perro vivo estaba protegida antes y lo
  está igual ahora, y recoger las fotos abandonadas sigue funcionando como en
  la versión anterior.

  **Esta versión necesita que apliques `0012_private_orphan_check.sql`** en el
  editor de SQL de Supabase. Si alguna vez vuelves a pegar la `0011`, pega la
  `0012` después: la `0011` devuelve la función a su sitio antiguo, y la nota
  que lleva ahora en la cabecera lo advierte.

## [v0.30.2] — 2026-11-03

### Arreglado

- **Borrar una ficha dejaba su foto encerrada en el servidor para siempre.** La
  versión anterior puso el borrado en el orden correcto —primero la ficha, y la
  foto solo después, cuando ya consta que la ficha se fue—, y eso arregló que
  se destruyera la foto de un perro vivo. Pero tenía un precio que nadie veía:
  en cuanto la ficha desaparece, también desaparece el vínculo entre tú y ese
  perro, que es por donde el servidor comprueba quién puede tocar su foto. Sin
  ese vínculo ya no hay nadie —ni tú, ni la otra persona de la casa, ni nadie—
  capaz de retirar el fichero. Se quedaba ocupando sitio en una carpeta privada
  que ya nada podía ni abrir ni enseñar.

  No se notaba y no rompía nada: es espacio que se acumula, un fichero por cada
  perro que hayas borrado desde entonces. Ahora la foto se va con la ficha, de
  verdad.

  **Esta versión necesita que apliques `0011_orphaned_photos.sql`** en el editor
  de SQL de Supabase, como las anteriores. Hasta que lo hagas, la app sigue
  comportándose como la versión pasada.

  Si has borrado alguna ficha entre una versión y otra, su foto sigue ahí:
  `docs/supabase-setup.md` trae la consulta que las lista y lo que hay que hacer
  con ellas. Y dice también lo que _no_ hay que hacer —borrarlas con una
  sentencia SQL—, que parece lo evidente y es justo lo que las convierte en
  basura que ya no se puede encontrar.

## [v0.30.1] — 2026-11-03

### Arreglado

- **«Borrar la ficha» podía llevarse la foto del perro y dejar la ficha.** Si
  pulsabas el botón desde el móvil del segundo tutor, la app borraba primero
  la foto y pedía después el borrado de la ficha. Lo primero sí lo puede hacer
  un tutor; lo segundo no, desde que el acceso de la segunda persona de la
  casa dejó de ser el de copropietaria. Y un permiso denegado no da error: la
  base de datos simplemente no encuentra la fila, contesta que todo ha ido
  bien y no borra nada. Así que la pantalla decía «Borrada», se vaciaba, y el
  perro volvía a aparecer en la siguiente lectura — sin foto, porque esa sí se
  había ido, del todo y sin vuelta atrás.

  **No lo trajo la versión anterior**, aunque sea donde se cuentan los niveles
  de acceso: el fallo existe desde el momento en que tu pareja pasó a tutora,
  que fue un cambio ya aplicado en el servidor. Esta es la primera versión en
  la que no está.

  Ahora la ficha se borra primero y la foto solo después, cuando ya consta que
  la ficha se fue; y un borrado que la base de datos rechaza se cuenta como lo
  que es, con una frase que no te pide volver a intentarlo, porque la
  respuesta va a ser la misma: **«La ficha sigue aquí: solo quien la abrió
  puede borrarla.»**

  El botón se sigue viendo. Esconderlo a quien no puede usarlo es de la fase
  que trae las pantallas de compartir; lo de hoy es que diga la verdad.

## [v0.30.0] — 2026-11-03

**Esta versión no cambia ni una pantalla, y aun así lleva número.** Lo que
cambia es lo que el servidor deja hacer, que es la mitad de compartir la ficha
que no se ve: los niveles de acceso y la autoría. Dar y retirar acceso desde
la app —el código de invitación, la lista de quién tiene la ficha— viene
después, y hasta entonces aquí no hay nada nuevo que tocar.

### Cambiado

- **Tu pareja pasa de copropietaria a tutora.** El acceso de la segunda
  persona de la casa se dio metiendo una fila a mano en el panel de Supabase,
  y esa fila la dejaba exactamente igual que a ti: entre otras cosas, podía
  borrar la ficha del perro entera, y con ella todos los paseos, todos los
  pesos y todos los tratamientos. No era una decisión de nadie, era lo único
  que la base de datos sabía decir — o miembro, o nada.

  Ahora hay cuatro niveles. Un tutor hace todo lo que hacías tú salvo una
  cosa, borrar la ficha, que se queda en quien la abrió; un cuidador escribe
  el diario y lee la pauta de medicación; un familiar mira. Y un acceso puede
  tener fecha de fin: cuando pasa, el cuidador del fin de semana baja a
  familiar solo, sin que nadie se acuerde de retirarlo. El tuyo no caduca
  nunca, y eso la base de datos ya no te deja escribirlo de otra manera.

### Nuevo

- **Cada cosa apuntada en el diario guarda quién la apuntó, y eso ya no se
  puede cambiar.** El dato estaba ahí desde que existe el diario, pero solo
  como valor por defecto, que es lo que pasa cuando nadie dice otra cosa:
  quien pudiera escribir podía firmar con el nombre de otro, y quien pudiera
  corregir podía quitarle el nombre a quien lo escribió. Mientras la casa
  fuerais dos personas que se fían, daba igual. En cuanto se le puede dar
  acceso a quien cuida al perro un fin de semana, deja de dar igual: saber de
  quién es cada apunte es justo lo que hace que repartir acceso no dé miedo.

  Ahora el autor se mira al apuntar y se conserva al corregir, así que ni se
  declara ni se mueve. **No se enseña todavía en ningún sitio** — lo que entra
  hoy es el dato, guardado bien desde el primer día en que importa.

## [v0.29.1] — 2026-11-03

### Arreglado

- **Lo que estuvieras escribiendo en la ficha podía borrarse solo.** Al abrir
  Perfil, el móvil tarda una llamada en saber a qué perro está atendiendo:
  arranca sin respuesta y la tiene un momento después. Esa respuesta volvía a
  leer la ficha, y la lectura rehacía el formulario con lo que hay guardado,
  llevándose por delante lo tecleado hasta ese momento. Pasaba solo si
  empezabas a escribir en los dos primeros segundos, que es justo lo que hace
  quien abre la pantalla sabiendo a qué va.

  Releer sigue estando bien; rehacer el formulario alrededor no. Ahora solo se
  rehace cuando cambia el perro de verdad, que es cuando el formulario ya no
  es del mismo animal.

## [v0.29.0] — 2026-10-29

Lo que salió de usar v0.28.1 en el móvil durante la tarde. Casi todo son
cosas que el navegador no enseña.

### Nuevo

- **La cara que tocas vuela hasta el retrato.** Cambiar de perro mueve todos
  los valores de la página a la vez y más rápido de lo que se pueden leer, así
  que un toque contestado al instante se leía como un toque que no hizo nada.
  Ahora la cara pulsada se convierte en el retrato, a la vista, en 260 ms.

  **No se añade ni un milisegundo de espera**: los datos ya estaban ahí, lo
  único que faltaba era que el cambio se explicara. La alternativa —un
  esqueleto con una pausa simulada— contesta «¿ha cambiado algo?» con
  «espera», que es justo lo que esta pantalla no pide. Quien tenga activado
  «menos movimiento» no ve vuelo: ve el cambio como antes.

### Arreglado

- **Las fotos dejaban de estar en caché cada vez que cambiabas de perro.** La
  app volvía a firmar todas las fotos en cada recarga, y una URL firmada nueva
  es, para el teléfono, una imagen que no ha visto nunca: la descargaba otra
  vez y mientras tanto enseñaba la inicial. Se veía como un parpadeo foto →
  inicial → foto en la franja, en el retrato y en la pestaña. Pasaba en los
  dos sitios que firman, y los dos reutilizan ahora la firma que ya tienen
  mientras siga siendo válida. De paso, cada cambio de mascota se ahorra una
  llamada al servidor por cada cara.

- **El engranaje había quedado 9,8 dp por encima de las caras.** La franja
  creció al ganar su rótulo en v0.28.1 y el engranaje se seguía centrando
  contra el bloque entero. Medido en el teléfono: ahora los dos comparten
  exactamente la misma línea.

- **Una edad aproximada ya no se come la etapa.** «alrededor de un año ·
  Adoles…» se quedaba sin sitio. Ahora dice «Un año»: el número en letra ya
  decía que el mes es una suposición, y «alrededor de» lo repetía por trece
  caracteres. Y empieza en mayúscula, que es lo que faltaba al lado de las
  edades exactas, que empiezan por una cifra.

### Cambiado

- **El lápiz de editar pasa a gris.** Estaba en el color de acento y discutía
  con el engranaje sobre cuál de los dos es la acción de la pantalla. No se
  diferencian en importancia sino en sujeto: el lápiz actúa sobre el perro
  cuya ficha estás leyendo, el engranaje te lleva a los ajustes del teléfono.
  Ninguno de los dos es _la_ acción, así que ninguno se queda el color que lo
  afirmaría.

## [v0.28.1] — 2026-10-29

Cuatro cosas vistas usando v0.28.0 el mismo día que salió, tres de ellas en
el teléfono y una al leer la pantalla de alta.

### Arreglado

- **La foto tardaba en aparecer y dejaba un círculo vacío.** Una imagen que
  todavía se está descargando no dibuja nada, así que el hueco quedaba en
  blanco — que no es ninguna de las dos respuestas que un avatar da. Medido en
  un arranque en frío: unos 700 ms con la cara de la pestaña vacía mientras el
  nombre de al lado ya era correcto, porque el enlace firmado había llegado y
  sus bytes no. Ahora la inicial se queda debajo hasta que la foto llega.
  Afecta a los cuatro sitios donde hay un avatar.

- **La app daba por supuesto que tu compi es un perro.** «No hemos podido
  encontrar a tu perro» era la única frase que afirmaba la especie, y lo hacía
  en un mensaje de error, que es el peor sitio para suponer nada.

### Cambiado

- **La franja de arriba enseña solo a las _otras_ mascotas.** Con el perro
  activo dentro, su cara salía tres veces en la misma pantalla: en la franja
  con su aro, en el retrato justo debajo y en la pestaña. El retrato y la
  pestaña ya dicen de quién es la ficha, más grandes y desde cualquier sitio.
  Ahora la franja lleva un rótulo, «Otras mascotas», y las caras de los demás:
  una cara suelta sin nada que la nombre no se lee como un conmutador, y el
  rótulo convierte lo único raro —que el grupo cambie al tocar una cara— en lo
  que la palabra «otras» ya promete.

### Nuevo

- **El alta de una mascota tiene salida.** Desde que se llega a ella por
  «Añadir otra mascota» y no solo al empezar, se podía entrar sin querer y la
  única forma de salir era registrar un animal. Ahora hay una X arriba a la
  derecha, y solo cuando has entrado a propósito: en el primer alta no hay a
  dónde ir. Pregunta únicamente si has escrito algo — entrar por error es el
  caso para el que existe, y ese caso tiene el formulario vacío.

## [v0.28.0] — 2026-10-29

Perfil estaba construido para una casa con un perro y se le habían ido
colgando controles encima. Esta versión lo reordena para la casa que hay:
las fichas se ven, la edición se recoge detrás de un lápiz, y lo que era de
la app y no del animal se va a Ajustes.

### Nuevo

- **La casa se ve en caras.** Arriba de Perfil estaban la foto del perro y,
  justo debajo, una fila con _esa misma foto_ y un chevrón para cambiar de
  ficha: el mismo avatar dos veces en 200 dp de pantalla. Ahora hay una
  franja con la cara de cada animal de la casa, la que estás mirando
  marcada, y se cambia tocando la que quieras. Son caras de 40 dp con 12 de
  separación, en un área de toque de 48 — cuatro entran en una pantalla de
  320 dp y cinco en una de 390. **Cuando no caben, las que sobran se apilan**
  en un montón que abre la hoja de selección de siempre, así que la franja no
  crece con el número de perros ni esconde a ninguno.

- **La pestaña de Perfil lleva al perro.** En su sitio había una silueta
  genérica y la palabra «Perfil», que con dos animales no dice a cuál vas.
  Ahora lleva su cara en 24 dp, con un aro Aqua cuando es la pestaña activa,
  y su nombre debajo. Para quien usa el lector de pantalla, la pestaña se
  anuncia como «Loki, su ficha».

- **Tu cuenta, en Ajustes.** Al final de Ajustes aparece con qué cuenta de
  Google entraste. La app habla todo el rato del animal y en ninguna parte
  decía quién eres tú, que es justo lo que quieres comprobar antes de
  compartir una ficha o cuando el teléfono lo coge el otro tutor.

### Cambiado

- **Editar la ficha es un lápiz, no un botón.** «Editar datos de Loki» ocupaba
  una línea entera debajo de la raza y la edad, que no llenan el ancho de la
  pantalla. El lápiz se va al lado del nombre, donde sobraba sitio, y dice en
  voz alta cuál de las dos cosas hace según esté la ficha abierta o cerrada.
  **«Borrar esta ficha» no se mueve**: sigue detrás de la puerta de edición,
  que es donde debe estar lo que no tiene vuelta atrás.

- **El pie de Perfil deja de hablar en acento.** «Añadir otra mascota» y las
  demás salidas eran enlaces del color de la acción primaria, compitiendo por
  la mirada con lo único que la mayoría va a pulsar ahí. Ahora son filas de
  navegación, con la forma que ya tiene el resto de la app para «esto lleva a
  otro sitio».

- **«Cerrar sesión» se ha ido a Ajustes.** Estaba al pie de la ficha del
  perro, que es el último lugar donde buscarlo y un sitio incómodo donde
  encontrarlo por accidente.

### Arreglado

- **La foto dejaba de verse al volver a la app.** El enlace con el que se
  descarga está firmado y caduca a la hora, así que un teléfono que se queda
  con Petfile abierto en segundo plano toda la mañana volvía con el hueco de
  la foto vacío hasta recargar la pantalla. Ahora la firma se renueva al
  volver al primer plano, sin alargar la caducidad: el enlace sigue durando lo
  mismo, simplemente se pide otro cuando hace falta.

- **Un perro borrado desde el otro móvil dejaba la pantalla en blanco.** El
  teléfono guarda cuál es la ficha que estás mirando; si esa ficha ya no
  existe porque la borró el otro tutor, el identificador guardado no
  correspondía a nada y Perfil no sabía qué enseñar. Ahora se reconcilia con
  las que quedan.

## [v0.27.1] — 2026-10-28

Cuatro cosas que se vieron usando v0.27.0 el primer día, más una quinta que
llevaba ahí desde siempre y que solo aparece con un nombre largo.

### Arreglado

- **La edad dice «1 año» desde el primer cumpleaños.** Contaba en meses hasta
  los dos años, así que Loki sopló una vela y la ficha siguió diciendo «13
  meses». Ahora: meses por debajo del año, «1 año» el día justo, «1 año y N
  meses» hasta el segundo, y años enteros a partir de ahí. Una fecha de
  nacimiento aproximada deja de dar los meses pasado el año —sabe el mes pero
  no el día, que es exactamente la precisión que «1 año y 1 mes» aparenta
  tener— y dice «alrededor de un año».

- **Un nombre largo ya no se sale de su botón.** «Borrar la ficha de Wolfgang
  Amadeus Montenegro» cruzaba el contorno rojo y seguía fuera: en React Native
  una etiqueta no se encoge por defecto, y los puntos suspensivos solo
  aparecen en una caja que ya es estrecha. Afectaba a todos los botones de la
  app, con cualquier nombre de más de treinta caracteres. Ese botón además
  deja de llevar el nombre dentro: truncarlo a medias en el único control sin
  vuelta atrás sería peor que omitirlo, y la pregunta que sale después lo dice
  entero.

- **La app ya no da por hecho que el perro tenga dos tutores.** Seis frases
  contaban con una pareja detrás de la pantalla: «Todavía no le habéis pesado»,
  «todo lo que habéis registrado», «Qué le habéis dado», «A quién preguntáis»,
  «Cuando salgáis a pasear». Esta casa son dos tutores y por eso se
  escribieron así, pero no sabemos cómo se compone la siguiente, y una persona
  sola leyendo un plural que no la incluye es la app hablándole de otra gente.

  **El plural se queda donde habla del tutor y del perro**, que es verdad de
  cualquier casa: «¡Ya estáis dentro!» y «vuestro día a día» son los dos, no
  dos personas. Y donde se podía, el sujeto pasa a ser el perro: los avisos de
  hora futura del paseo dicen ahora «¿Todavía no ha vuelto?» y «¿Todavía no ha
  salido?», emparejando con el «¿Todavía no ha pasado?» que esa misma línea ya
  decía para el resto de entradas.

- **El peso que falta se pregunta en vez de reportarse.** «Todavía no le
  habéis pesado» informaba de un hueco y, de paso, de quién no lo había
  tapado. La tarjeta de Salud dice ahora **«¿Cuánto pesa Loki?»**, que es la
  pregunta que la app tiene de verdad: una sola respuesta, un número, y la
  acción flotante a mano para darla. La pantalla de pesos no recibe la misma
  frase porque no podría contestarla —es de solo lectura— y dice para qué
  sirve: «Aquí aparecerán los pesajes de Loki».

- **Un día sin paseos nombra al perro en vez de medir su cero.** Decía «0 min
  paseados», que a primera hora de la mañana era la frase entera que ofrecía
  la pantalla. Ahora dice «Loki aún no ha salido». El sujeto es el perro a
  propósito: informa de que el paseo no ha empezado, igual que el resto de la
  línea informa de lo que fue, en vez de preguntarle nada a quien lee.

- **El código dentro de una negrita dejaba sus acentos graves a la vista.** El
  renderizador de notas prueba la negrita antes que el código, así que un
  tramo en negrita se llevaba entero lo de dentro y lo imprimía en crudo. Solo
  se veía al anidar los dos marcadores, cosa que no había hecho ninguna nota
  ni ninguna entrada de este fichero hasta esta versión.

### Interno

- **`pnpm test` deja de recorrer los worktrees de `.claude/`.** La app de
  escritorio crea copias de este repo ahí dentro, y la suite las recorría
  además del propio árbol: 969 pruebas en vez de 589, con nueve suites en rojo
  que eran de otra rama. La ruta solo aparece al pie de cada error, así que la
  primera lectura era que lo recién escrito había roto medio repositorio.

## [v0.27.0] — 2026-10-27

### Nuevo

- **La app atiende a más de un perro.** Arriba de Perfil hay una fila con la
  foto, el nombre y un chevrón; al pulsarla se abre una hoja con las fichas de
  la casa y se marca la que estás mirando. **La fila no existe mientras haya
  una sola mascota**, que es el caso de hoy: lo que no se puede cambiar no
  merece un control.

  Lo que sí está siempre es **«Añadir otra mascota»**, al pie de Perfil. Tenía
  que estarlo: si se ocultara con una sola ficha, no habría forma de llegar
  nunca a la segunda.

- **Diario, Salud, pesos y tratamientos leen de la mascota activa.** Seis
  pantallas preguntaban cada una por su cuenta «¿cuál es el perro?» y todas
  contestaban lo mismo —la ficha más antigua— porque no había otra. Ahora la
  pregunta la contesta un sitio, y la elección **vive en el dispositivo**,
  igual que los formatos de hora: la casa son dos tutores con un móvil cada
  uno, y a qué perro está mirando cada cual es asunto de quien sostiene el
  teléfono.

- **Cambiar de perro no cambia de día.** Si estabas mirando el martes pasado,
  sigues en el martes pasado con el otro animal. Son dos ejes distintos y
  mezclarlos obligaría a volver a navegar en cada cambio.

### Arreglado

Los cuatro de abajo **no los ha sufrido nadie**, y conviene decir por qué: no
se podía tener una segunda mascota, así que ninguno era alcanzable. Son los
que habrían aparecido el primer día que hubiera dos, en silencio y sin un
mensaje de error, que es la peor forma de aparecer.

- **Una dosis se movía de perro.** Corregir la hora de un tratamiento buscaba
  la fila solo por su identificador, sin comprobar de quién era, y borrarla
  borraba la del otro animal.

- **Un peso se escribía encima del de otro animal**, y borrarlo borraba el
  suyo, por la misma razón.

- **El paseo en curso se guardaba en una sola ranura.** Empezar un paseo con
  un perro y abrir la ficha del otro mostraba el cronómetro corriendo sobre el
  que estaba en casa. Ahora el almacenamiento guarda un paseo por mascota, y
  el botón espera a saber cuál es el suyo antes de decidir qué dice.

- **La regla de obsolescencia podía borrar la nota de la mascota equivocada.**
  Cerrar o corregir un paseo arrastraba una conclusión que no decía de qué
  animal era, y la ceremonia de cierre se repetía sobre la barra del otro.

Y tres más que sí son de esta versión:

- **Borrar la mascota activa deja la superviviente activa**, en vez de dejar
  apuntado un identificador que ya no existe.

- **Un error de hace un rato no tapa a la mascota nueva.** Al cambiar de
  ficha, el aviso de que algo había fallado se quedaba en pantalla sobre unos
  datos que sí habían cargado.

- **Las dos X de cerrar una hoja vuelven a medir 48 dp.** El margen negativo
  que las alinea con el borde del panel no las desplaza: los 10,5 dp que las
  empujan fuera de la caja de contenido quedan recortados, y un píxel
  recortado no recibe toque. Medido en el teléfono: 37,5 × 48 dp antes,
  48 × 48 después. Eran los dos únicos sitios con ese patrón — la hoja del
  conmutador, que entra en esta versión, y la ayuda de formato de las notas,
  que lo arrastraba desde que existe.

## [v0.26.0] — 2026-10-24

### Arreglado

- **El calendario se queda en el mes al que vas.** Abrirlo, pulsar ‹ y ver
  cómo la rejilla vuelve sola al mes de hoy unos segundos después. Lo sufría
  quien estaba buscando algo —«¿qué día cojeaba?»— y lo perdía sin un aviso.
  El disparador real era volver a la app: relee el día y el calendario se iba
  mientras lo estabas mirando.

- **Los errores se leen.** Nueve mensajes repartidos por ocho pantallas
  estaban escritos enteros en rojo, que sobre el fondo de la app mide
  **5,01:1** — con lo que las frases que explican por qué falta algo eran el
  texto con menos contraste que hay, y son justo las que te encuentras al
  salir de casa y perder el wifi. Ahora el rojo lo lleva una marca al lado y
  la frase va en el color normal, a **17,21:1**. Es lo que el diario ya hacía
  desde la v0.22.0 y el resto de la app no.

- **Reintentar dice qué está intentando.** Mostraba una ruleta muda; ahora
  pone «Reconectando…» mientras espera, que offline son unos siete segundos.
  De los tres estados del botón, el de espera era el único sin palabra.

## [v0.25.0] — 2026-10-24

### Nuevo

- **La barra dice ahora en cuántos trozos fue el día, no solo cuánto.** Las
  palabras de encima ya contaban los paseos —«1h 25m en 3 paseos»— y la barra
  de debajo no los distinguía: un día de un paseo largo y otro de tres cortos
  se dibujaban igual. Un corte fino marca dónde acabó cada uno. El último no
  lleva: su final es el filo del relleno, que ya se ve.

  **No es una marca nueva, es la que ya había.** La barra dibujaba un tick
  mientras un paseo corría, en el punto donde acababan los minutos grabados —
  que es, exactamente, la frontera entre ese paseo y el anterior. Dibujaba una
  sola y solo durante un rato; ahora están todas y siempre. La app tiene un
  mecanismo menos, no uno más.

  **Los cortes de una vuelta cumplida se quedan.** Van pintados sobre el
  fondo y no dentro del relleno, porque el relleno se vacía al cruzar el
  objetivo y se habría llevado con él los paseos que lo llenaron — tres
  paseos y una sola marca, en una casa donde cruzar las 2h es el día normal.
  Así, cuando el día va por la segunda vuelta, los paseos de la primera
  siguen marcados.

  Una consecuencia que conviene saber: con dos vueltas en una pista, el
  cuarto paseo del día puede acabar **a la izquierda** del primero. No hay un
  orden de izquierda a derecha que leer; cada corte dice dónde acabó un
  paseo, no en qué puesto fue.

## [v0.24.0] — 2026-10-23

### Cambiado

- **La barra se mueve igual cambie el paseo como cambie.** Tenía cuatro
  tiempos medidos para un paseo que termina en el momento, y **saltaba** en
  las tres formas de cambiar los minutos que ya existían: añadir uno que no
  se pudo apuntar por la mañana, borrar un duplicado —que en esta casa pasa,
  porque son dos tutores y a veces lo apuntan los dos— y corregir una
  duración. El mismo dato cambiaba de la misma manera y la barra lo contaba
  de dos maneras distintas según por dónde hubiera entrado.

  **Lo que decide el movimiento es el signo del cambio, no la acción.** Si el
  total sube, la barra hace lo mismo que al terminar un paseo: el perro
  anduvo, y lo que estaba mal era el registro y no el día. Si baja, el
  relleno viaja de vuelta y nada más — sin el hinchado ni el destello.
  **Quitar un paseo es quitar algo que nunca ocurrió**, y darle la misma
  función que a conseguir el objetivo sería celebrar la contabilidad. Es la
  misma distinción por la que el confeti no salta al rellenar un martes
  olvidado.

  Un paseo que llega porque lo escribió **el otro móvil** no anima: llega
  dentro de una relectura, la pantalla entera cambia de golpe, y señalar un
  trozo sería llamar acontecimiento a algo que nadie de este lado ha hecho.

- **El «No» que cancela un borrado ya se puede pulsar.** Medido en el
  teléfono: ese botón ocupaba **16,6 dp de ancho** contra los 59 del
  «Sí, bórralo» de al lado, separados por diecisiete. La opción destructiva
  era tres veces y media más grande que la segura, y un pulgar que se fuera a
  la derecha del «No» se encontraba el borrado. Ahora los dos miden 48 dp, que
  es el suelo. El arreglo va en `Button` y no en esa pantalla: el suelo se
  aplicaba solo al alto, así que cualquier botón de etiqueta corta valía lo
  que midiera su palabra — el calendario ya lo había enseñado con su «Hoy» y
  se arregló allí en vez de aquí, que es por lo que volvió.

- **La marca de «no sincronizado» se va con una transición de 200 ms** en vez
  de desaparecer entre dos fotogramas. Aparecer sigue siendo instantáneo, y a
  propósito: la marca entra junto al aviso de error y al temblor del botón, y
  ahí ya hay tres cosas diciendo lo mismo. Irse es el final de algo, y un
  elemento que se esfuma de golpe se lee como un fallo de dibujo antes que
  como «ya está».

## [v0.23.0] — 2026-10-23

### Nuevo

- **Parar el paseo sin cobertura ya no cuesta veinte minutos de más.** Hasta
  ahora, pulsar parar en el portal sin señal fallaba y había que volver a
  pulsar al llegar a casa — **y era esa segunda pulsación la que se
  guardaba**, así que el ascensor, las escaleras y lo que se tardara en
  acordarse entraban en el paseo como si el perro los hubiera andado. El
  teléfono se queda ahora con la intención: el paseo se da por terminado a la
  hora en que se pulsó, el día lo cuenta desde ese momento, y la subida se
  hace sola en cuanto hay red. **La hora no se recalcula nunca al subir**, así
  que una parada que sube desde el ascensor y otra que sube desde la calle
  escriben exactamente el mismo paseo.
- **Una fila que aún no ha subido lo dice**, con una nube ámbar delante de su
  título y la palabra «no sincronizado» en lo que se lee en voz alta. Dice su
  duración como cualquier otra fila: el tutor paró el paseo, y una fila que
  siguiera diciendo «En marcha» mentiría sobre algo que hizo. Lo único que
  queda pendiente es la subida, y eso es lo que la marca señala. No hay un
  estado envejecido ni un botón de reintentar: el problema es que no ha
  subido, no desde cuándo.
- **Sube sola al volver a la app, al cambiar de día, al tirar hacia abajo y al
  pulsar Reintentar** — los cuatro son el mismo momento, una lectura del día
  que ha salido bien, que es la única pista honesta de que la red ha vuelto.
  La app no sabe si hay conexión; solo descubre que algo ha funcionado.
- **Lo que no se puede cumplir se dice, no se descarta en silencio.** Si el
  otro móvil borró ese paseo mientras tanto, la parada guardada no podrá
  escribirse nunca: se retira y se avisa. Y si el otro móvil cerró el mismo
  paseo primero, gana el suyo — el nuestro no lo pisa veinte minutos después.

### Cambiado

- **El alcance es la parada y solo la parada**, y conviene saberlo: empezar un
  paseo sin cobertura sigue fallando como antes. Guardar un arranque exigiría
  que el paseo tuviera una identidad inventada por el teléfono y que luego
  hubiera que reconciliarla con la del servidor, que es otro problema y más
  grande. Parar es la mitad que se puede resolver con lo que ya existe,
  porque la fila ya está creada: la intención guardada es «cierra esta fila a
  esta hora» y se reproduce tal cual.
- **Los tratamientos también se releen al volver a la app.** La v0.22.0
  arregló esto para las entradas del día y los dejó fuera, así que una vacuna
  apuntada desde el otro móvil seguía sin aparecer hasta cambiar de pestaña.
  Mismo fallo, otra clase de fila.

## [v0.22.2] — 2026-10-22

### Arreglado

- **Volver a la app ya no puede tapar una escritura sin confirmar.** v0.22.1
  dijo que «cuando las dos cosas caen juntas gana la pedida», y era verdad
  solo si caen en el mismo instante. Si se **solapan** —que es el caso real,
  porque una lectura tarda entre uno y doce segundos en rendirse— la que
  mandaba era la que nadie había pedido. Medido: se pulsa empezar paseo en el
  portal, el servidor acepta el paseo, la lectura que tiene que confirmarlo
  va en camino, y el teléfono sale del bolsillo en ese momento. La relectura
  al volver cancelaba esa lectura y ocupaba su sitio sin heredar nada, así
  que al fallar se quedaba con el diario de antes: **ni la fila del paseo, ni
  mensaje, ni Reintentar, y el botón bloqueado en «En marcha…»** para un
  paseo que entonces no hay forma de parar. Es exactamente el fallo que la
  regla existía para impedir, entrando por la puerta de al lado.
  **Lo que faltaba era que la petición sobreviva a la lectura que la
  servía.** Una lectura cancelada no ha contestado, así que lo que se le
  pidió sigue pendiente: ahora la relectura silenciosa hereda los términos de
  la que canceló —y una petición nueva los sustituye, porque es la verdad del
  momento—. El mismo solape se llevaba el error del gesto y el de un cambio
  de día; los tres contestan ya.
  Si estás en la v0.22.0 o la v0.22.1, esto es lo que puede pasarte al sacar
  el móvil justo después de empezar o parar un paseo sin cobertura.

## [v0.22.1] — 2026-10-22

### Arreglado

- **Una relectura que nadie pidió ya no se lleva el diario.** En v0.22.0,
  volver a la app sin cobertura cambiaba un diario perfectamente legible por
  el mensaje de «no se ha podido cargar» y su Reintentar: la relectura al
  volver fallaba y se lo contaba a quien no había preguntado nada. Es el
  mismo fallo que costó cuatro rondas en v0.15.0 —«una acción fallida no es
  una navegación fallida»— llegando por un camino peor, porque allí el tutor
  había pulsado algo y aquí solo había abierto el teléfono. **Lo que ya
  estaba cargado sigue siendo verdad**: unas filas que eran correctas hace un
  minuto no dejan de ser lo mejor que hay porque una lectura que nadie pidió
  vuelva con las manos vacías. Si estás en la v0.22.0, eso es lo que verás al
  abrir la app sin red; con esta no.
  **El gesto no cambia y no debe cambiar.** Quien tira hacia abajo está
  preguntando y está mirando: ahí un error es una respuesta. Lo mismo las
  flechas de día y el Reintentar. La distinción no es «falló una acción» sino
  **si alguien pidió esa lectura**, que es la única pregunta que se puede
  hacer cuando no hay acción ninguna detrás — y cuando las dos cosas caen
  juntas gana la pedida, para que volver a la app no tape una recarga que
  tenía una escritura que confirmar.

## [v0.22.0] — 2026-10-22

### Arreglado

- **Volver a la app relee el día.** Dos tutores, dos teléfonos, un diario: uno
  apuntaba la comida y el otro abría su móvil —que llevaba la app en segundo
  plano— y veía el día **sin esa comida**, sin nada que le dijera que estaba
  mirando algo viejo. Lo contó quien lo sufrió: «hemos detectado diarios no
  sincronizados algunos días porque la app ya estaba abierta en segundo plano».
  El manejador de `AppState` solo releía cuando la fecha había cambiado, y el
  comentario que lo justificaba decía que hacerlo siempre «volvería a leer el
  día para nada». Esa frase es cierta en una app de un solo usuario y falsa en
  cuanto son dos: volver del segundo plano es precisamente el momento en que el
  otro teléfono ha podido escribir. No cambió el código, cambió que la ficha la
  llevan dos personas — y ya había una incoherencia que lo delataba, porque los
  tratamientos sí se releían al volver al foco y las entradas del día no.
  **Lo que no cambia: la pantalla no se mueve de día sola.** Quien dejó la app
  leyendo el martes vuelve al martes, y nunca se arrastra al tutor fuera del día
  donde tiene un paseo abierto: esto es una relectura, no una navegación.
  **Silenciosa a propósito** —las filas se quedan en pantalla mientras se lee—,
  porque un esqueleto cada vez que la app vuelve al frente sería peor que el
  fallo. Una lectura que falle se comporta como cualquier otra: el registro
  tiene su mensaje y su Reintentar.

### Nuevo

- **Tirar del diario hacia abajo lo vuelve a leer.** El gesto que todo el mundo
  conoce, para cuando el otro tutor dice «ya lo he apuntado» y se quiere ver ya,
  sin cambiar de día ni cerrar la app. Relee todo lo que la pantalla lee —la
  ficha, el día y los tratamientos—, que es exactamente lo que hace Reintentar,
  y el indicador se queda hasta que el día contesta.
  **No sustituye a la relectura al volver, y por eso llegan juntos:** no se
  puede tirar hacia abajo de lo que no sabes que está viejo. Un diario
  desactualizado se ve igual que uno al día —no hay hueco, no hay marca, nada
  que haga sospechar—, así que el gesto sirve para cuando ya sospechas y la
  relectura existe para los días en que no. **Solo lo lleva el diario**, que es
  donde está el problema medido; Salud y la ficha no.
  **El gesto no está medido en el teléfono.** Es el control nativo de la
  plataforma y la suite lo prueba en el navegador, donde react-native-web lo
  dibuja pero no lo ejecuta: lo que allí se comprueba es que está puesto en el
  diario y en ninguna otra pantalla.

## [v0.21.0] — 2026-10-22

### Cambiado

- **El cruce de nivel ya se ve: 700 ms, entrando y saliendo suave.** El pulso
  que lleva el fondo nuevo de lado a lado de la barra duraba 620 ms y
  **frenaba al final**, elegido para repetir el gesto que la barra acaba de
  terminar —un relleno que ha viajado toda la mañana y llega—. La intención
  era buena y apuntaba a la mitad equivocada del gesto: frenar sin acelerar
  gasta la velocidad donde todavía no ha pasado nada. Esa curva cruzaba media
  barra en unos 130 ms y nueve décimas en unos 330, así que el viaje entero
  caía en el primer tercio, antes de que el ojo llegara, y lo demás eran los
  últimos píxeles arrastrándose: medido en el navegador, a mitad de su propio
  tiempo ya iba por el **95 %**. El tutor miró un cruce de verdad y otro al
  volver de segundo plano y leyó los dos igual: «lo percibo como muy rápido,
  no hay una transición apreciable». Ahora entra suave, cruza el centro de la
  barra —que es la parte que se mira— a toda velocidad, y se posa.
  **Los dos números son un criterio y no se han medido en el móvil**, igual
  que los 620 anteriores, que estaban mal por un factor que desde un navegador
  no se ve.
  **Se pidieron 800 ms y el cierre los bajó a 700**, y eso sí está medido. El
  pulso tiene que terminar antes de que el cierre deje de tapar la barra: el
  cierre pinta sus propias vueltas sobre la barra entera durante 760 ms, los
  dos relojes arrancan en el mismo fotograma, y un pulso más largo sigue
  corriendo cuando la tapa se levanta. Lo que enseñan esos fotogramas no es un
  detalle: el pulso pinta **por encima** de los rellenos y la vuelta de debajo
  todavía no se ha sustituido, así que la barra se queda de un solo color, sin
  la banda y con la pista vacía asomando en el borde. Medido con 800 ms: unos
  40 ms, y dos pruebas del **cierre** se pusieron en rojo por ello. Y hay otra
  mitad que nadie sabía: **en casi todas las paradas se arranca un pulso**,
  porque el nivel del día baja a cero durante un solo fotograma entre que el
  paseo deja de estar en marcha y el cierre fija su total. Con 620 ms eso
  corría entero bajo la tapa y no se veía nunca. Con 700 quedan 60 ms de
  margen, y una prueba unitaria impide acercarse más. **El arreglo de verdad
  no es un pulso más corto**: es no arrancar ninguno mientras un cierre tapa
  la barra, que liberaría la duración y se llevaría por delante ese cruce
  fantasma.

- **Los avisos de fallo se desvanecen solos a los ocho segundos.** Hasta ahora
  se quedaban hasta que alguien los cerraba a mano. Lo pidió el tutor el día
  que llegó el recuento —"puede que este tipo de errores tenga sentido que
  sean persistentes para que el usuario los pueda leer"— y lo retiró al día
  siguiente, después de vivir con ello: «lo que parece faltar es el
  desvanecimiento tras un tiempo». Un muro rojo que solo se quita tocándolo es
  una segunda tarea para quien acaba de ver fallar la primera. Ocho segundos
  es el doble de lo que dura una confirmación: da para leer la frase y ver el
  recuento al lado, y se va solo. **Decide la severidad, no quien lo escribe**,
  así que un fallo nuevo no puede nacer con cuatro segundos por descuido.
  **Repetir el fallo vuelve a poner el reloj a cero**, porque la segunda
  pulsación necesita el tiempo de lectura entero y no el resto del de la
  primera. El recuento —«×2» al lado del mensaje, sin apilar un segundo
  aviso— no cambia en nada. El aviso de fallo ahora dibuja su barra de cuenta
  atrás y ya no lleva aspa; se sigue anunciando como urgente a los lectores de
  pantalla, que antes dependía de que fuera persistente.

## [v0.20.0] — 2026-10-22

### Cambiado

- **La barra sigue al paseo en marcha.** Hasta ahora el fondo de la barra era
  el nivel que habían alcanzado los minutos **guardados**, así que el momento
  en que el día llega a su objetivo no se veía: la barra pasa del 99 % al
  100 % de la primera vuelta, que es imperceptible, y todo lo demás esperaba
  a que se pulsara parar. El momento grande caía en el papeleo y no en el
  logro. Ahora el fondo cuenta los minutos del día **con el paseo en marcha
  dentro**: al llegar a las dos horas la barra se tiñe de Aqua, con un pulso
  que la rellena de izquierda a derecha, mientras el perro sigue andando.
  **El rótulo va con ella**, porque la barra y las palabras son dos
  descripciones del mismo día enseñadas a la vez y la v0.15.0 se fue entera
  en conseguir que no pudieran contradecirse.
  **Lo que esto deroga, a sabiendas:** el fondo era la prueba de que algo no
  se había guardado —una barra dando su segunda vuelta en gris—, y un paseo
  olvidado en marcha va a parecer, en la barra, un día terminado. Lo decidió
  el tutor habiendo oído el argumento en contra: «vamos a dejar de jugar a la
  defensiva con los paseos no guardados». El paseo en marcha se sigue viendo
  en la fila del registro, que pone **En marcha**, y en el cuadrado de parada
  del control.
  **La banda sobre la vuelta completada desaparece** con la regla que la
  necesitaba: ya no hay ninguna vuelta que el fondo no admita, así que la
  vuelta que se abre empieza sin nada guardado, el tramo vivo es lo único que
  se pinta sobre el fondo nuevo y no hay muesca que marcar.
- **Cruzar un nivel es un pulso que rellena la barra, y es el único
  mecanismo.** Los 150 ms de desfase entre el fondo y el relleno que entraron
  en la v0.18.0 se van: existían para que las dos sustituciones no cayeran en
  el mismo fotograma, y el pulso ya las ordena —el fondo nuevo llega viajando
  sobre la imagen que la barra tenía, y la vuelta de debajo se sustituye
  entera cuando ha llegado—. Mantener el desfase además sería una segunda
  respuesta a la misma pregunta, y encima invisible: lo que desfasaba queda
  tapado por el pulso hasta el último fotograma. **620 ms, frenando al
  final**, porque repite el gesto que la barra acaba de terminar: un relleno
  que ha viajado toda la mañana de izquierda a derecha y ha llegado. Va lejos
  de los 400 ms del temblor de un fallo, para que un cruce no se lea como una
  negativa, y por debajo de los 760 ms del cierre, que lo tapa en el único
  caso en que coinciden. **Con "quitar animaciones" la barra se sustituye
  entera en un fotograma**, donde el desfase no estaba condicionado porque no
  tenía movimiento que quitar. **Y solo hacia arriba:** un nivel perdido —un
  paseo borrado, el objetivo subido— se sustituye al instante, porque no hay
  nada que anunciar.
- **Al cierre del paseo le queda convertir la banda viva, y ya no gira ningún
  fondo.** Como el cruce ya ha ocurrido cuando se pulsa parar, el relleno del
  cierre arranca en el suelo de la vuelta en la que la barra ya está: si
  arrancara en los minutos guardados, empezaría pintando la vuelta de abajo
  encima de una barra que giró hace rato, que es justo el paso atrás que esta
  animación existe para quitar. Sigue siendo el mismo gesto de 760 ms sobre
  el tramo que el paseo añadió. **Un cierre que deja el día justo en el nivel
  de arriba no dibuja nada** —la barra ya estaba violeta entera—, y aun así
  sostiene el total del día para que no caiga mientras llega la recarga.
- **El confeti no se mueve: sigue saltando al guardar.** No por coherencia
  perdida, sino porque la coherencia aquí se mide en otra cosa: **durante el
  paseo el móvil está bloqueado en el bolsillo**. Se saca para apuntar una
  nota o una kaka, y entonces ver avanzar la barra sirve; un confeti
  disparado con el móvil en el bolsillo es un confeti que nadie ve, y la
  mayoría de las veces que se consiguiera se perdería, que es lo contrario de
  para qué existe. El principio que lo ordena, y que vale para lo que venga:
  **una descripción sigue al dato; una celebración sigue al espectador.**
  **Efecto secundario aceptado:** en un día de campeonato el rótulo aparece
  durante el paseo y el confeti llega al parar, así que el texto anuncia la
  fiesta antes de que ocurra —y al parar el tutor está mirando la pantalla,
  que es la condición que hace que el confeti valga algo.

## [v0.19.0] — 2026-10-22

### Cambiado

- **La medida del día dice los paseos, no el techo.** Ponía
  **"1h 8m de 4h paseados"** y ahora pone **"1h 8m en 3 paseos"**: lo que el
  día ha hecho, y en cuántos paseos. El denominador enunciaba un límite, y la
  regla del tutor para esta parte de la pantalla es que va de **lo que has
  hecho, no de lo que falta** —«no debería haber un límite máximo, no queremos
  hacer que el usuario sea vago y conformista»—. Hay un segundo motivo que no
  hizo falta que dijera: **esas 4h tampoco eran su objetivo**. Tenía puestas
  2h, la barra llega al doble, así que el único número de la pantalla del día
  que parecía una meta era uno que nadie había escrito. **Lo que esto
  disuelve:** el denominador tenía que ser el nivel de arriba y no el objetivo
  escrito, o "2h de 2h" quedaría bajo una barra pintada a medias; sin
  denominador no queda nada en la frase que pueda contradecir al relleno. **Un
  perro sin objetivo lee ahora la misma frase que los demás**, donde antes
  tenía una rama propia. **Sin paseos no hay cláusula ninguna** —"0 min
  paseados", nunca "en 0 paseos" ni "sin paseos todavía", que vuelven a meter
  la expectativa por la puerta de atrás—; con uno va en singular; con un paseo
  en marcha y con un día que no se pudo leer, igual que antes.
- **La cuenta es tan cierta como los minutos, y sale de las mismas filas.**
  Cuenta exactamente los paseos que suman esos minutos, así que un paseo sin
  duración —en marcha, abandonado, o uno que nadie cronometró— no está en
  ninguna de las dos mitades. Y **viaja con el cierre**: al parar un paseo la
  barra sostiene el total que el servidor acaba de aceptar, porque la recarga
  puede tardar o no llegar, y la cuenta se sostiene con él. Sin eso, el tercer
  paseo del día se habría anunciado como el segundo durante toda la espera.
- **El objetivo ya no está escrito en ninguna parte de la pantalla del día**,
  solo en Perfil. Queda la barra, que sigue mostrando el avance contra él, y
  el rótulo, que sigue diciendo cuándo se cruza un nivel: está la forma y no
  está el número. Es el precio, asumido a sabiendas —un techo enunciado al
  lado del esfuerzo es un límite con el que conformarse—, y está anotado en
  PRODUCT.md porque allí había una frase que decía justo lo contrario.

## [v0.18.0] — 2026-10-22

### Cambiado

- **El botón del paseo dice cuál de las dos cosas está escribiendo.** Ponía
  "Guardando…" tanto al empezar como al parar. En el vídeo del paseo esa
  palabra estuvo en pantalla **más de nueve segundos** —el paseo se paró en
  el ascensor del portal, sin cobertura, y la escritura se quedó colgada—,
  así que no es una palabra que se vislumbra: es una palabra que se mira. Y
  mientras se miraba no decía nada de lo que estaba pasando. Ahora al empezar
  pone **"En marcha…"** y al parar **"A casa…"**, que entronca con el par que
  la app ya usa, _"¡Vamos, Loki!"_ / _"¡Loki ya está contigo!"_. Medido con
  el tamaño de letra al 145%: "En marcha…" ocupa lo mismo que lo que
  sustituye y "A casa…" es **más corto**, así que al parar la medida de al
  lado pierde menos final del que perdía. **La pega, asumida:** "En marcha…"
  afirma el estado del perro mientras lo que ocurre es una escritura que
  puede fallar; si falla, el botón dijo "En marcha" y vuelve a "Paseo".
- **Los dos niveles del objetivo tienen nombre en vez de número.**
  "Objetivo conseguido" y "Objetivo conseguido x2" eran la forma con la que
  salió la función, y el tutor marcó la segunda como provisional: era
  **básica y redundante**. Pasan a ser **"Día cumplido"** y **"Día de
  campeonato"** —la segunda es la frase del propio tutor al explicar qué
  significa el nivel de arriba, y "cumplido" dice que el día hizo lo que
  tenía que hacer sin el tono de formulario del texto anterior—. Son las
  palabras que se leen en **tres sitios** y que ahora coinciden en los tres:
  la leyenda del calendario, el rótulo bajo la barra del día y el nombre
  hablado de una celda ("10, día de campeonato"). **Y desaparece la versión
  hablada aparte.** El nivel de arriba tenía una frase solo para el lector de
  pantalla —"doble objetivo diario conseguido"— por un único motivo: que
  TalkBack lee "x2" como "equis dos". Con un nombre en palabras ese motivo no
  existe, así que lo que se ve y lo que se oye vuelven a ser la misma frase,
  y se va con ella la segunda copia de un nombre que vive en tres sitios.

### Arreglado

- **Cruzar el objetivo ya no es un cambio de escena.** Al llegar al objetivo
  pasaban **dos cosas en el mismo fotograma**: el fondo de la barra ganaba
  color (la pista vacía a Aqua) y el relleno cambiaba de tono (Mist a
  violeta). Comprobado en un paseo de verdad: cada una por separado se lee
  bien, y juntas la barra deja de leerse como una barra que cambia y pasa a
  leerse como **otra barra**. Ahora las dos se ordenan en el tiempo: el fondo
  gira primero y el relleno le sigue **150 ms después**. Mismos dos colores,
  mismo estado final, leído como una consecuencia en vez de como un corte.
  **No hay nada que viaje ni que se funda**, que es como habla esta barra: un
  color aquí es una clase sobre una capa y lo que cambia es qué capa tapa el
  píxel, nunca el valor que lleva dentro. **No toca el cierre del paseo** —el
  cierre pinta sus propias vueltas sobre toda la barra durante 760 ms y el
  tutor lo describió como «genial, incluso cuando salta de tier»—; alcanza a
  los cruces que el cierre no tapa. **Y el fondo sigue reflejando solo lo
  guardado**: el retraso va por el lado seguro, con el relleno llevando
  durante 150 ms el nivel que el día acaba de **dejar**, nunca al que va.
  **Descartado y medido, para que no se vuelva a proponer:** desplazar los
  colores un escalón (fondo Mist y barra Aqua en el primer nivel) mide
  **1,14:1**, la peor pareja de la paleta —comparten claridad y familia de
  tono, así que no hay distancia cromática que lo rescate—, y un día que
  alcanza justo el objetivo quedaría entero en Mist: 119 y 120 minutos se
  verían igual y desaparecería justo el momento que la barra existe para
  anunciar.

## [v0.17.0] — 2026-10-21

### Arreglado

- **El mismo error ya no se apila dos veces.** Una foto del móvil sin
  cobertura: dos avisos idénticos, uno encima de otro, tapando el diario del
  que hablaban, y la misma frase una tercera vez en el registro. **Que el
  aviso se quede hasta que lo cierres no cambia**: un error que merece leerse
  merece seguir ahí. Lo que se va es el montón. Un aviso cuyo **tipo y texto**
  coinciden con uno que ya está en pantalla no añade otro: el que hay se queda
  donde está y le aparece un **"×2"**, y si era de los que se van solos
  vuelve a empezar su cuenta atrás. Es lo más discreto que todavía contesta a
  la segunda pulsación —el botón ya ha dado su sacudida y la frase no ha
  cambiado—, y no vuelve a entrar en pantalla ni se mueve al final de la pila:
  lo primero se leería como un mensaje nuevo y lo segundo sacaría el botón de
  cerrar de debajo del dedo.
- **Cada fallo dice de qué va.** En esa misma foto el registro y el aviso
  decían exactamente lo mismo —"Parece que no hay conexión. Inténtalo otra vez
  cuando vuelva."— para dos cosas distintas: **el día no se pudo leer**, que
  es un estado con su propio Reintentar, y **el paseo no se pudo empezar**,
  que es algo que pasó una vez. Nada en pantalla permitía distinguirlas. La
  app ya sabía desde dónde se la llamaba y solo lo usaba para el registro
  técnico de la consola. Ahora la frase lo dice: "No hay conexión para empezar
  el paseo", "...para leer el día", "Algo ha ido mal por nuestro lado al
  guardar el peso". Donde no se puede nombrar con honestidad —elegir o
  recortar una foto no toca la red— la frase se queda genérica a propósito.
- **Y el error del registro se lee.** Las tres líneas iban enteras en rojo de
  error: medido sobre el fondo del diario, **5,01:1** —pasa el mínimo por los
  pelos y no llega al nivel exigente— frente a los **17,21:1** del texto
  normal. Era el texto con menos contraste de la pantalla, y es un párrafo que
  se encuentra cada vez que sales de casa y el móvil se suelta del wifi. El
  aviso flotante llevaba años haciéndolo bien: **icono rojo, texto normal**.
  Ahora el registro tiene esa misma forma. **El color no cambia** —el rojo
  significa "la app ha fallado", y quedarse sin conexión lo es—; cambia el
  peso. El icono, además, es lo que deja de confiar el aviso solo al color.

## [v0.16.0] — 2026-10-21

### Cambiado

- **El control del paseo dice que está guardando, con todas las letras.**
  Mientras se escribía el paseo solo cambiaba el icono por una ruleta y la
  palabra se quedaba en "Paseo", para que el control no cambiase de ancho y el
  bloque no se moviera. Está mal por una regla que esta misma app aplica en
  todas partes: **un icono nunca es una razón**. Una ruleta sin palabra dice
  que algo pasa, no qué pasa, y el momento en que hace falta saberlo es justo
  ese —el móvil agarrado a una raya de wifi en el portal, el paseo tardando
  segundos en guardarse y la mano a punto de volver a pulsar—. Ahora pone
  **"Guardando…"** mientras escribe y vuelve a "Paseo" en cuanto el servidor
  contesta. **Lo que cuesta, medido y aceptado a sabiendas:** con el tamaño de
  letra al 130% el control ya llega al margen derecho —por eso su separación
  interior es estrecha—, así que desde ahí la medida de al lado ("1h 20m de 2h
  paseados") empieza a perder el final en puntos suspensivos, y al 200% pierde
  bastante. A tamaños grandes hay que decidir qué tiene que seguir leyéndose y
  qué es prescindible, y lo recortado sigue entero por el otro camino: el
  lector de pantalla lee la medida completa, puntos suspensivos o no, y el
  nombre del botón sigue siendo "Empezar paseo" / "Terminar paseo".

### Arreglado

- **Reintentar acusa la pulsación.** Dejaba el error en pantalla y no hacía
  nada visible hasta que la lectura contestaba: sin cobertura eso son unos
  **siete segundos** pulsando un botón que no contesta, que es exactamente
  como se pulsa tres veces seguidas. El botón de esta app sabe hacer el ciclo
  entero desde hace versiones —ruleta, bloqueo contra la segunda pulsación,
  resultado y vuelta al reposo— y este no entraba nunca, porque el ciclo lo
  enciende una promesa y la recarga no devolvía ninguna. Ahora devuelve una
  que se resuelve cuando el día ha contestado. Si la segunda lectura también
  falla, el botón termina en **"Sigue sin cargar"** y vuelve a "Reintentar":
  el motivo lo cuenta la frase que hay justo encima, y esa frase la reescribe
  la misma lectura, así que es la de ahora y no la de antes.
- **Y la pantalla de error conserva su mensaje mientras reintenta.** Al pulsar
  se borraba el error antes de empezar a leer, con lo que la pantalla entera
  se cambiaba por la ruleta de carga: el botón desaparecía antes de poder
  decir que estaba trabajando y se llevaba por delante la frase que explicaba
  qué había pasado. El mensaje se queda hasta que una lectura lo sustituye.

## [v0.15.0] — 2026-10-21

### Nuevo

- **El objetivo diario tiene dos niveles, y la barra pinta el que se alcanzó.**
  Un objetivo se vuelve difícil cuando cambia el que mide, no solo cuando está
  mal puesto: en septiembre la salida al café de las once contaba como paseo y
  desde que no cuenta faltan los veinte o treinta minutos de ir y volver que
  hacían la diferencia. Así que
  la pregunta no era si 3 h eran muchas, sino cuánto vale un día normal medido
  como se mide ahora. **El primer nivel es el objetivo que hay puesto; el
  segundo es el doble**, y no se configura: sale del mismo número, no hay un
  campo nuevo que rellenar, y es lo que hace que las dos vueltas de la barra
  midan lo mismo. Un día por debajo del primero es un día por debajo de lo
  habitual —una tormenta, una cojera, un día de reposo— y eso no es una
  regañina: el porqué lo cuenta el propio día, con su vacuna, su medicación o
  su incidencia al lado. El primero es lo que había que hacer. El segundo es un
  día excepcional: la montaña, o una ciudad entera a pie.
- **El suelo de la barra es el nivel alcanzado y el relleno es el camino al
  siguiente.** Por debajo del objetivo, la pista vacía con el relleno en gris
  —la barra exactamente como era—; al llegar al objetivo **toda la barra** pasa
  a Aqua y el violeta empieza a rellenar encima; pasado el doble la barra
  entera es violeta y ya no queda nada que rellenar. La medida cuenta contra el
  techo: con un objetivo de 2 h pone "3h de 4h". Se probó antes la lectura
  literal —el gris llena la primera vuelta y el Aqua la va pintando encima— y
  se rompe en el día más común que hay: un día que llega al objetivo y se queda
  ahí saldría **entero en gris**, y el Aqua es justo lo que significa
  "conseguido" en la barra y en el calendario. Lo que se paga a cambio, y se
  aceptó sabiéndolo: el Aqua deja de ser el momento de llegar y pasa a ser
  cualquier día corriente. Lo raro es el violeta, que es donde estaba la
  sorpresa desde el principio.
- **El confeti se muda entero al nivel de arriba, y cae en violeta.** **El
  primer día que cumplas el objetivo después de instalar esto no va a caer
  confeti donde antes caía**, y durante un día eso se va a leer como que algo
  se ha roto. No lo está: es el cambio. El sentido de los dos niveles es que
  llegar al objetivo pase a ser lo de todos los días, y lo de todos los días no
  se celebra —dieciocho fiestas al mes no son una fiesta—. Cumplir el objetivo
  conserva lo que ya tenía: la barra entera en Aqua, el rótulo debajo y la
  marca del calendario. La fiesta se guarda para el día que lo dobla. Cae **una
  sola vez** aunque el paseo cruce los dos niveles de una vez, y cae del color
  del nivel que celebra en vez de la mezcla de siempre, porque ese nivel ya
  tiene color propio en la barra y en el calendario. El cumpleaños conserva la
  mezcla: un cumpleaños no es un nivel.
- **Un día que dobla el objetivo se marca en el calendario**, con la misma
  barrita de 16 dp que ya marcaba el objetivo cumplido y en el mismo violeta
  que lleva la barra ese día: una marca que vale por un registro lleva su color
  en las dos pantallas, o es una segunda cosa que aprenderse. La leyenda gana
  su cuarta entrada, "Objetivo conseguido x2". La colisión con el cumpleaños se
  comprobó en vez de suponerse: la tarta es una marca de agua al 60% centrada
  en el número y su base termina unos 3 dp por encima de la tira, así que son
  dos formas distintas en dos sitios distintos —32 dp tenues detrás del número
  contra una pastilla sólida de 16 × 4 dp debajo— el día del año en que coinciden.
- **El lector de pantalla dice "doble objetivo diario conseguido".** En la
  pantalla pone "Objetivo conseguido x2", que es corto y se entiende de un
  vistazo; en voz alta TalkBack leía "equis dos", que no se entiende de
  ninguna. Se cambia lo que se oye y se deja lo que se ve, en el rótulo de la
  barra y en la leyenda del calendario.
- **Mientras un paseo corre, el relleno da la vuelta y el suelo no.** Un paseo
  que cruza el objetivo completa su vuelta en el tono del paseo en curso y
  empieza otra banda desde el borde izquierdo, encima de la que acaba de
  terminar — pero el suelo se queda en el nivel que marcan los minutos
  **guardados** y espera a que pares. La asimetría es el mensaje y no un
  apaño: **una barra dando vueltas en gris es la señal de que algo no se ha
  guardado**, así que un paseo que se quedó abierto por olvido no puede
  disfrazarse de día terminado. Solo parar de verdad cambia el suelo.

### Cambiado

- **Parar un paseo ya no encoge la barra antes de cerrarla.** En el vídeo del
  paseo: la barra pintada hasta x=403 mientras el paseo corría, **x=207 durante
  unos 400 ms** y de vuelta a x=405 ya en el tono de lo guardado — en el
  navegador, los mismos 625,77 px cayendo a 308. El hueco era un desajuste de
  tiempos: al parar, el tramo en curso desaparecía de inmediato y los minutos
  cerrados no llegaban hasta que contestaba el servidor, así que durante esos
  400 ms la barra contaba la verdad de hacía un minuto. **Ahora el tramo que ya
  está pintado se queda y un relleno lo convierte de izquierda a derecha**,
  desde la marca de la unión hasta donde acabó el paseo, en el tono que la
  barra va a conservar. El fotograma del que se quejaba el vídeo deja de
  existir en vez de taparse con una animación. **La marca de la unión viaja con
  el borde del relleno** durante esos 760 ms, porque durante la conversión esa
  frontera se está moviendo de verdad: es el relleno. **El engorde de 4 a 7 dp
  y el destello se van**, los dos: existían para iluminar un tramo que se
  ensanchaba, y una conversión que avanza en un sentido ya es su propio
  énfasis. Si el paseo cruza un nivel, el gesto es uno solo y cambia de color
  al pasar en vez de ser dos animaciones seguidas. **Lo que no tiene nada que decir no se
  anima**: un paseo descartado no añadió nada, y un día que ya estaba por
  encima del techo no tiene tramo que enseñar —el día ya está dicho—. Con las
  animaciones del sistema quitadas la barra se pinta directamente en su estado
  final, que es lo que hay que hacer: volver al comportamiento de antes
  devolvería los 400 ms de hueco justo a quien ha pedido menos movimiento.
- **El objetivo diario es de media hora como mínimo, o no hay objetivo.** Media
  hora es el suelo de a quién sirve esta app: es lo que puede hacer un perro
  con las patas mal o uno muy mayor, y por debajo de eso nadie lleva un diario
  de paseos. Y con dos niveles un objetivo bajo es una puerta trasera al de
  arriba: 15 minutos pondrían el techo en 30, alcanzado antes de comer todos
  los días, y el confeti que acaba de mudarse ahí para que fuera raro volvería
  a ser cosa diaria. **No hay excepción para lo que ya estaba guardado**: un
  objetivo por debajo del suelo falla la validación como cualquier otro error,
  y el perfil lo dice con el campo que hay que corregir en la misma pantalla.
  Una regla que tolera en silencio sus propias infracciones viejas es una regla
  con la que no se puede contar. No tener objetivo sigue siendo una respuesta
  válida, y la que corresponde al día de descanso.

### Arreglado

- **Una acción que falla ya no se lleva el diario por delante.** Medido con el
  móvil en modo avión: pulsar el control del paseo sacaba el aviso y sacudía el
  botón, que es lo correcto — y **unos siete segundos después** la pantalla
  entera se convertía en "Parece que no hay conexión". Los siete segundos son
  la librería de datos reintentando la lectura tres veces, al segundo, a los
  dos y a los cuatro. Es el caso más probable que hay: el móvil se queda sin el
  WiFi de casa en cuanto sales por la puerta, o al subir las escaleras de
  vuelta, que es justo cuando se pulsa ese botón. **Lo
  que ya estaba cargado sigue siendo verdad**, así que se queda en pantalla y
  el fallo lo cuenta el aviso. Lo que no se puede leer lo dice ahora la parte
  que no se pudo leer, con su propio Reintentar, en vez de tapar el día entero.
- **Un reintento que vuelve a fallar sigue siendo un error, no un día vacío.**
  Pulsar Reintentar sin conexión dejaba en pantalla "Ese día no se apuntó
  nada", que es una afirmación sobre el día del perro: dice que nadie lo paseó.
  Una app que existe para llevar el diario de un perro no puede decir eso
  porque le haya fallado una lectura — un error siempre es mejor que una
  respuesta equivocada dicha con seguridad.
- **Si la acción salió bien y la recarga no lo puede confirmar, se dice.**
  Empezar un paseo con la escritura aceptada y la recarga cortada dejaba el
  paseo corriendo en el servidor, el diario con cero entradas y el botón
  bloqueado en "Terminar paseo" sin aviso ninguno: no había forma de pararlo.
  La regla, que es la que se les escapó a los tres arreglos anteriores: **si
  falló la acción, el diario se queda; si la acción salió bien y la recarga no
  la pudo confirmar, sale el error.**
- **La medida del objetivo ya no dice un número que no sabe.** Una lectura que
  falla llega como cero filas y un error, y la parte del registro mira el error
  antes que las filas desde el primero de estos arreglos. La línea de encima
  no: contaba las filas y punto, así que un día que no se pudo leer salía como
  **"0 min de 2h paseados"**, en letra más grande y más arriba en la pantalla
  que la frase por la que se escribió esa regla. Medido con el fallo más
  probable que hay: parar un paseo con la escritura aceptada y la lectura
  cortada dejaba la barra pintada en 65 de 120 y "Objetivo conseguido" debajo
  —que es lo que de verdad se había guardado— y justo encima esa línea diciendo
  que el perro no había paseado nada. Quien lo lee no tiene forma de saber cuál
  de las dos mitades es la buena, y la que se lee todos los días es el número:
  lo más probable es volver a apuntar el paseo a mano y duplicarlo en el único
  sitio que existe para tener razón sobre un animal. **Ahora "no se sabe" es un
  estado distinto de cero**: la medida pone "Sin datos del día" —y en voz alta
  lo dice entero—, el relleno no se pinta y no se dice "Objetivo conseguido",
  mientras el control y la cuenta del paseo en curso se quedan donde estaban.
  Si acaba de guardarse un cierre, esos minutos sí se saben y son los que se
  leen. Las filas que sí llegaron siguen mandando sobre el error, que es lo que
  hace que una acción fallida conserve el diario. Y de paso se va el desfase
  del cierre normal: la barra y las palabras leen un solo número, así que el
  rótulo ya no puede aparecer unas décimas antes que la cifra que lo justifica.
- **Las horas del registro son tabulares, así que los títulos comparten
  borde.** La columna se ajusta a su contenido y la justificación original era
  que todas las horas de 24 h tienen cinco caracteres — cierto del número de
  caracteres y falso del ancho: los dígitos de Outfit son proporcionales, y
  "09:40", sin ningún 1 estrecho, resultó ser la más ancha de tres medidas en
  el móvil y empujaba su título **2,5 dp** a la derecha. Al 170% de tamaño de
  letra eso son unos 15 dp. Con las cifras tabulares cada dígito ocupa lo
  mismo, así que todas las horas ocupan lo mismo.

### Lo que sigue fuera

Dos cosas conocidas y dejadas así a propósito. **Reintentar no dice nada
mientras lo intenta**: el error se queda en pantalla hasta que la lectura
contesta. Y **tras un paseo que empezó bien y cuya recarga falló, el control
conserva su ruedecita** junto al Reintentar que sí se ve: soltarlo ofrecería un
"parar" que no puede parar nada, porque parar necesita la fila que nunca llegó.
Un botón que miente es peor que un botón que espera.

Todo lo visual de esta versión se decidió sobre una mesa de diseño y **está
pendiente de verse en el móvil**: los dos violetas uno contra otro, la barrita
del nivel de arriba sobre fondo Aqua, el cierre cruzando un nivel y la leyenda
del calendario con su cuarta entrada a tamaño de letra grande.

## [v0.14.0] — 2026-10-19

### Nuevo

- **Mientras un paseo corre, una banda clara cruza la barra del objetivo entera
  cada 2,4 s.** La barra no podía decir que había un paseo en marcha sin que
  quien la mira leyera el número: el punto pulsa junto a la medida, pero la
  barra, que es lo que se mira de reojo, estaba quieta. La banda cruza **toda
  la pista y no el tramo del paseo**, y por una medición: contra un objetivo de
  3 h el tramo mide 3,6 dp a los dos minutos y nada que se le haga se ve en
  3,6 dp —el mismo agujero de la marca de la unión—. Se abre también por el
  otro extremo: un paseo que empieza a un minuto del objetivo tampoco tiene
  adónde crecer. **Siempre es el tono opuesto al suelo que cruza**: clara sobre
  la pista oscura y sobre el gris, oscura sobre el Aqua cuando el objetivo ya
  estaba cumplido antes de empezar. Un acento nuevo no hacía falta; hacía falta
  una banda que fuera siempre un aclarado o un oscurecido de lo que hay debajo.
  El coste, aceptado: una banda que recorre una barra de progreso es el idioma
  habitual del progreso _indeterminado_, y esta barra sabe exactamente dónde
  está. La marca de la unión y la medida siguen diciendo dónde; la banda solo
  dice que sigue en marcha. 2,4 s y no 2,8 para que no se acompase con el
  latido del punto.
- **Parar un paseo ahora se ve: cuatro tiempos en unos 760 ms.** El momento más
  importante del día del perro —el paseo entrando en el registro— era lo menos
  visible que hacía la app: el tramo cambiaba a un gris algo más claro y la
  marca desaparecía, y no había forma de distinguirlo de un parpadeo. Ahora la
  pista se engorda de 4 a 7 dp y vuelve, un destello cruza el tramo que se
  acaba de añadir y solo ese, y el tramo aterriza en el tono que va a
  conservar. **Solo cuando el servidor ha dicho que sí**, y por debajo del
  segundo para que se lea como la respuesta al botón. El énfasis sale del
  grosor porque el ancho no puede cambiar: el tramo ya estaba dibujado con su
  largo.
- **El cierre anima en el tono que la barra va a conservar, no como adorno.**
  El primer diseño iluminaba el tramo en Aqua y lo dejaba volver al gris, y eso
  gasta el acento en algo que no es una conclusión y contradice la regla que
  esta barra ya tenía: gris mientras se lee, Aqua como conclusión. Quedó en
  tres casos. **Si el paseo no llega al objetivo**, del gris del paseo en curso
  al gris de lo guardado y ni un paso más. **Si llega**, **toda la barra** pasa
  a Aqua y no solo el tramo nuevo, porque eso es lo que ya hacía el relleno
  guardado al cumplirse, y cae el confeti que ya existía en el mismo momento.
  **Si el objetivo ya estaba cumplido antes del paseo**, solo el engorde y en
  Aqua: "esto es lo que se acaba de guardar" no tiene un _esto_ al que apuntar
  en una barra llena, porque los minutos de más se salen por el borde, pero
  alguien ha pulsado un botón y se le debe una respuesta. Un paseo demasiado
  corto para conservarse se descarta y no llega aquí, y un día sin objetivo no
  tiene barra que animar. Con la animación del sistema quitada, nada de esto se
  monta. Qué caso toca lo decide `closeMotion` en `lib/goalbar.ts`, con
  pruebas: un caso equivocado no lanza nada, pinta la barra como cumplida
  cuando no lo está. **La marca de la unión no es uno de los tiempos:** se
  había decidido que se difuminara con el cierre, pero solo se dibuja mientras
  hay un paseo en marcha y se va en el primer cuadro, sin desvanecerse.
- **Si empezar o parar un paseo falla, el botón que se pulsó se sacude.** 4 dp
  hacia los lados, tres vaivenes, 400 ms, con la amplitud cayendo hasta
  quedarse en nada, así que el botón acaba donde estaba. El toast ya decía que
  algo había ido mal; el temblor dice **qué botón** y lo dice donde está el
  pulgar. Son 4 dp porque el paseo sigue en marcha y lo siguiente que se hará
  es pulsar parar otra vez: es la doceava parte de un objetivo táctil de 48 dp,
  así que el reintento durante el temblor sigue cayendo encima. Los 400 ms y
  los tres vaivenes son un criterio y no una medida: **no se han probado en un
  móvil todavía**, y tampoco si 760 ms se lee como una respuesta o como una
  espera.

### Arreglado

- **La marca de la unión salía en el primer paseo del día, donde no hay unión.**
  Sin nada guardado no hay nada que separar del paseo, y la marca quedaba 1 dp
  fuera de la pista, en el borde izquierdo, leyéndose como un resto. Ahora solo
  sale con un paseo en marcha, con objetivo, con minutos guardados y sin el
  objetivo cumplido. Es el único caso que se quita: la marca sigue diciendo
  cuánto está ya guardado, que es lo único que la banda no dice.

## [v0.13.0] — 2026-10-17

### Nuevo

- **Una nota puede llevar una lista numerada.** El renderizador de notas
  conocía tres formas —un título, una lista con guiones y un párrafo— y un
  `1. Primero` se pintaba como una frase corrida: los números se leían en medio
  de la línea y nada separaba un paso del siguiente. La pauta de un veterinario
  es tan probable que venga numerada como con guiones, y la enfermedad que
  viene después va a guardar esa pauta en un campo de Markdown, así que la
  cuarta forma entra ahora, simétrica a la de guiones. En el texto sirve lo
  mismo que ya servía: una línea en blanco separa bloques y una línea que
  continúa el paso anterior se pega a él.
- **Los números que se ven son los de la posición, no los que se tecleó.** Una
  lista escrita 1, 1, 1 —que es lo que Markdown permite y lo que se teclea con
  prisa en el móvil— o 1, 3, 4 después de borrar un paso se lee 1, 2, 3. Se
  decidió así a propósito: dibujar el número tecleado dejaría en pantalla una
  pauta que dice "1. 3. 4." a quien le está dando la medicina al perro, y
  nadie lo notaría hasta ese momento. Quien lo vea y piense que es un olvido
  tiene aquí la razón.
- **La ayuda del formato enseña la lista numerada**, con el mismo ejemplo y su
  resultado lado a lado que ya tienen los demás.
- **Una lista empieza con uno o dos dígitos, y un año sigue siendo un año.**
  Sin ese tope, un párrafo que empieza por `2026. Un año raro` se leía como una
  lista de un solo elemento — y como el número se dibuja por posición, el 2026
  desaparecía de la pantalla y en su sitio quedaba un `1.`. Noventa y nueve
  pasos son más de los que ha tenido ninguna pauta; un número de cuatro cifras
  seguido de un punto es una fecha mucho más a menudo que una lista.

- **Una nota dice cuánto lleva escrito, y tiene un tope de 500 caracteres.**
  Hasta ahora ninguna decía nada: la de la hoja del día paraba en 200 sin
  avisar y las otras tres no paraban nunca, así que se podía pegar la carta
  entera de una clínica y la app la guardaba sin que nadie viera lo lejos que
  estaba de lo que ahí se escribe. La nota más larga que hay apuntada ronda los
  200 caracteres, así que 500 sobra para lo que se escribe y es un techo de
  verdad para lo que no. Un contador que nunca se puede alcanzar es decoración;
  este sí.
- **El contador sale debajo del campo, a la derecha, y solo cuando ya queda poco.**
  `412/500`, desde el 80% del límite. Fuera del campo porque esa esquina por
  dentro ya la ocupa la ayuda del formato, y dos cosas en una esquina son una
  de más. Tarde y no siempre, porque un `0/500` debajo de cada nota de la app
  sería ruido permanente para la nota de cada cien que se acerca al tope; a 400
  quedan cien caracteres, un par de frases para terminar lo que se estaba
  diciendo. En gris hasta que el campo se llena y en ámbar desde entonces.
- **Al llegar al límite el campo deja de aceptar, no avisa y sigue aceptando.**
  Un límite que avisa es una sugerencia. Un texto pegado que no cabe se corta
  en el sitio donde se pegó, no al final de la nota, así que lo que ya había
  escrito nunca es lo que se pierde.
- **Lo llevan los cuatro campos de texto libre de varias líneas que son
  notas:** la nota de la hoja del día (paseo, comida, medicación, enfermedad),
  la del peso, la del tratamiento y el horario de la clínica. La dirección es de
  varias líneas pero no es una nota, y no lo lleva.

### Arreglado

- **La barra del objetivo no se veía dónde acababa lo ya apuntado.** Mientras un
  paseo está en marcha la barra son dos tramos pegados: los minutos guardados en
  gris claro y los del paseo en curso en un gris algo más oscuro, y entre los
  dos hay **1,71:1**. En un paseo de verdad no se distinguía dónde terminaba uno
  y empezaba el otro, que es el mismo fallo que ya costó una barra: un trazo de
  1,64:1 "no se leía como una medida de nada". Contra un objetivo de 3 h el tramo
  del paseo mide 3,6 dp a los dos minutos, así que ningún retoque del tramo
  —color, altura, textura— se puede ver en 3,6 dp.
- **Ahora hay una marca en la unión: un trazo vertical blanco de 2 dp de ancho y
  12 de alto, centrado donde acaban los minutos guardados** y asomando 4 dp por
  encima y por debajo de la barra. Se ve igual con el tramo de 3,6 dp que con
  el de 38. Solo sale mientras hay un paseo en marcha y solo si el animal tiene
  objetivo, o sea, solo cuando hay una barra con dos tramos que separar.
- **No es un color nuevo, y no se pudo.** Esta barra habla en dos tonos —gris
  mientras se lee, Aqua como conclusión—, el violeta está reservado a tres
  sitios y cualquier otro escalón de la paleta cae en la misma franja de
  1,16 a 1,71:1 que ya falló aquí y obligó a las fichas a distinguirse por el
  peso y no por el relleno.
- **No es un círculo, aunque fue lo primero que se propuso.** El deslizador de
  la app es una pista fina, un relleno Aqua y un círculo de 20 dp al final del
  relleno, que es la forma de "arrástrame", y esta barra no se arrastra. Un
  trazo de 2 dp no es un asa: sobre una pista se lee como un punto de
  referencia, que es lo que es.
- **No se mueve.** El punto antes de la medida ya late para decir que el paseo
  sigue; la marca responde a otra pregunta —cuánto de esto está ya guardado— y
  si latiera dijera "en vivo" dos veces. Una cosa se mueve y la otra se queda.
- **Con el objetivo ya cumplido antes de empezar no sale.** La barra está llena
  y en Aqua y no hay tramo en curso, así que una marca en su extremo derecho
  separaría lo guardado de nada y se leería como el tope de la barra.

### Cambiado

- **La nota de la hoja del día admitía 200 caracteres y ahora admite 500.**
  Aquel tope se puso con la hoja, sin contador, y caía justo donde terminan las
  notas más largas que hay apuntadas: la pared estaba donde se llega al escribir
  un párrafo de verdad, y nadie veía que estaba ahí.
- **Una nota escrita antes del límite se abre entera y se guarda como estaba.**
  No se toca nada de lo que hay en la base de datos. Una nota de 650 caracteres
  se muestra con `650/500` en ámbar, se puede acortar o corregir, no se puede
  alargar, y al guardar vuelve entera. Pasarle `maxLength` al campo no basta
  para prometer eso: en un campo controlado la plataforma puede recortar la nota
  al escribirla en la vista mientras el estado conserva el texto completo, y lo
  que se guardase ya no sería lo que se vio. Por eso el tope de la plataforma
  solo se aplica mientras el texto cabe, y pasado eso lo hace la app.

### Lo que sigue fuera

Las listas anidadas, los enlaces y las tablas. Cada uno es un analizador y no
una rama más, y nada en esta app ha pedido todavía ninguno.

## [v0.12.0] — 2026-10-16

### Nuevo

- **Un tratamiento apuntado en Salud sale en el diario del día en que se
  puso.** Se volvía del veterinario con la pastilla, se apuntaban el peso y el
  "Milbemax 125mg" en Salud, y ni el diario ni el calendario sabían nada: el
  mismo hecho se tecleaba otra vez como Medicación, y dos filas para un dato
  quedaban a un descuido de contradecirse en cuanto alguien corrigiera la dosis
  en una sola. Ahora cada día tiene una sección **TRATAMIENTOS** con los que se
  pusieron en él. Es una lectura de la misma fila, así que no hay segunda copia
  que pueda quedarse vieja: corregir la dosis en Salud la corrige en el diario.
- **Está encima del registro, no dentro de él, y por eso.** Un día con menos
  actividad de la habitual solo se entiende junto a la vacuna que dejó al
  perro adormilado si las dos cosas se ven a la vez. **Un tratamiento no es una
  entrada del día: es contexto para leerlo**, así que va entre la medida del
  día (el objetivo) y su corriente (el registro), y no pegado detrás de ella.
  El registro se lee hacia delante y todo lo que lleva tiene hora; una fila sin
  hora dentro de él siempre fue una invitada. La sección solo existe en un día
  que tiene tratamientos —ausente, no vacía—, y si no se pudieron leer no sale
  nada: el registro sigue como siempre, y su propio Reintentar vuelve a leerlo
  todo.
- **No tienen hora, y no se inventa una.** `administered_on` es un día, no un
  instante: nadie apuntó a qué hora fue, y ponerla delante sería mentir en una
  app cuya promesa es que el registro es cierto. La columna de la izquierda
  lleva solo el icono del tipo —el mismo de Salud, en el ámbar del anillo que
  ese día lleva en el calendario— y la fila **ocupa tres líneas: el nombre, el
  tipo y la próxima fecha**, cada una en la suya ("Milbemax 125mg" /
  "Desparasitación (Int.)" / "Próxima 12 ene 2027"). En una sola línea se partía
  donde caía el ancho del móvil y dejaba "2027" solo en la segunda, y quitar el
  tipo para arreglarlo era perder información que va a hacer falta cuando haya
  más clases de tratamiento. El año va entero cuando cae en otro, porque dos
  cifras al lado de un día del mes se leen como otro día. Sin nombre, el tipo
  hace de título; sin próxima, no hay tercera línea. **Es de solo lectura aquí,
  y un chevron lo dice:** tocarla lleva a Salud, abierta sobre la hoja de ese
  tratamiento y no sobre la pestaña, que es donde se corrige o se borra. El
  parámetro se suelta en cuanto se usa, así que ir y volver no la reabre.
- **El calendario marca el día de un tratamiento con el anillo de medicación.**
  Para una casilla un tratamiento es el mismo hecho que una Medicación —algo
  médico pasó ese día—, así que se suma a esa marca en vez de estrenar otra:
  una marca, un significado. Se comprobó contra la regla de la frecuencia antes
  de aceptarlo: un antiparasitario mensual son doce días de ámbar al año, que
  es puntuación y no fondo. La vacuna sigue con su jeringa de fondo **y lleva
  además el anillo**, que es como el calendario ya trabaja: el fondo dice qué
  es el día y la marca de la esquina dice qué se apuntó en él, igual que la
  tarta de cumpleaños. Los tratamientos solo
  marcan dentro del año que el calendario lee, porque fuera de él no sabe qué
  se paseó y dibujaría ese día como "objetivo sin conseguir"; y no marcan nada
  hasta que ese año de entradas llega, por lo mismo.

### Cambiado

- **Los tratamientos se leen una vez, no al abrir el calendario.** Hasta ahora
  la lista solo se pedía al abrirlo, para pintar las vacunas; el diario la
  necesita siempre, así que se lee al entrar en la pestaña y cada vez que se
  vuelve a ella —que es como se entera de lo corregido en Salud— y alimenta a
  la vez la sección del día, las marcas y las vacunas. Una sola lectura no puede
  contradecirse a sí misma. Sigue sin haber tabla nueva ni migración.
- **Reintentar vuelve a leerlo todo**, tratamientos incluidos. Recuperada la
  conexión, el botón de la pantalla trae de nuevo la mascota, el registro, el
  calendario y los tratamientos, sin dejar ninguno atrás.
- **El registro del día no espera a los tratamientos para pintarse.** Son dos
  peticiones a la vez, y poner la segunda por delante dejaba un día cuyas
  entradas habían llegado en un suspiro esperando hasta doce segundos —y, peor,
  escondía detrás de esa espera el aviso de que el registro no se había podido
  leer, con su Reintentar—. Las entradas salen en cuanto llegan, la sección de
  tratamientos aparece cuando puede, y un día sin entradas dice "Ese día no se
  apuntó nada" como siempre: es cierto, no se apuntó nada en el diario, y el
  tratamiento se ve encima como lo que es, otra cosa.

## [v0.11.0] — 2026-10-16

### Cambiado

- **La duración de un paseo ya no se teclea, y los botones -15 / +15 se
  van.** La duración podía escribir en una hora, y de ese acoplamiento salieron
  los dos defectos graves del cronómetro: uno destruía el inicio real de un
  paseo en marcha y el otro lo iba retrasando a cada pulsación. En tres semanas
  de uso real nadie tocó los botones; el camino rápido resultó ser teclear las
  dos horas. El campo **sigue ahí y se lee solo**: se calcula a partir de DESDE
  y HASTA, con el aspecto de un valor y no de un control apagado. Un paseo que
  ya estaba guardado con una duración y una sola hora —el que cruzó la
  medianoche— se abre y se guarda igual que antes.
- **Un paseo en marcha no deja cambiar sus horas.** Con la hoja abierta sobre
  el paseo que este móvil tiene en curso, DESDE, HASTA y la duración quedan
  bloqueados —y se ven bloqueados los tres, que la duración se quedara con el
  tono normal hacía que el único campo que nunca se teclea pareciera el más
  editable—, y los relojes de al lado también: un campo bloqueado cuyo reloj
  se abre es peor que no bloquearlo. La nota y la kaka siguen libres, que es
  para lo que se toca la fila a mitad de paseo. El precio, aceptado: si se
  pulsó Empezar cinco minutos tarde, no se corrige hasta parar el paseo.
- **"En marcha" lleva el acento**, como la hora y el icono que tiene al lado.
  Las palabras no cambian.
- **El botón del paseo se lee como un botón.** Con la letra al 130 % era texto
  en Aqua junto a texto en blanco, y nada decía que se pudiera pulsar. Ahora es
  una píldora: **con borde cuando no hay paseo, rellena mientras lo hay**, la
  misma regla que ya aplican el día seleccionado, la pestaña activa y el tramo
  elegido de un selector —lo elegido es lo relleno—. El borde está siempre, de
  modo que al rellenarse no cambia de tamaño. **El triángulo y el cuadrado son
  macizos**: el cuadrado hueco se leía como una casilla de verificación sobre
  fondo oscuro, y un control de reproducción se reconoce por la forma llena. En
  la píldora rellena el cuadrado es del color del fondo, como un agujero
  hecho en ella.
- **Un punto que late sustituye a la barra que respiraba.** Contra un objetivo
  de 3 h en una barra de 327 dp, el tramo del paseo en marcha mide 3,6 dp a los
  dos minutos y 38 a los veintiuno: ahí no cabe una animación, y justo en los
  primeros minutos es cuando más se quiere saber si el paseo se ha anotado.
  Un punto Aqua de 8 dp delante de "De paseo" mide lo mismo dure lo que dure el
  paseo. El tramo de la barra se queda, quieto, porque dice cuánto se está
  acumulando. Con "quitar animaciones" el punto se queda a opacidad completa:
  el caso estático tiene que verse más, no menos. Para un lector de pantalla es
  decoración, porque "De paseo" ya lo dice. **Late sin apagarse y suelta una
  onda**: fotografiado en el móvil, el punto se pillaba en lo más bajo del
  latido y se leía gris, porque con el 30 % de opacidad el Aqua mide 2,04:1
  contra el fondo; ahora baja solo hasta el 55 % (4,09:1). Del punto sale un
  anillo que se abre y se desvanece, en el mismo ciclo, y no mueve nada: crece
  por transformación dentro de un hueco fijo de 8 dp. Con "quitar animaciones"
  no hay anillo y el punto queda a opacidad completa.

### Arreglado

- **Parar un paseo justo después de anotarlo podía borrarlo.** Al parar dentro
  del primer minuto, la app decide si el paseo es un toque por error mirando la
  fila tal como llegó la última vez, y entre guardar la nota y recargar el día
  —casi siempre menos de un segundo— esa fila aún no tenía la nota. Ahora
  guardar la hoja sobre el paseo en marcha lo cuenta como escrito, y se cierra
  con un minuto en vez de desaparecer.
- **Un DESDE vaciado dejaba una duración que no se podía quitar.** Con el campo
  de duración ya sin teclado, vaciar el inicio y escribir otra hora de vuelta
  dejaba detrás una duración medida desde un inicio que ya no estaba en el
  formulario. Ahora la duración se va con el inicio de donde se leyó; con un
  DESDE y sin HASTA se queda, porque ahí la duración es el dato.
- **El reloj no recalculaba la duración.** Cambiar una hora con la esfera en
  vez de con el teclado la escribía directamente en el campo, así que un paseo
  guardado de 10:00 a 10:45 al que se le movía la vuelta a las 11:00 seguía
  diciendo "45 min" mientras se guardaban 60. Con la duración ya sin teclado
  ese número equivocado se veía y no se podía corregir.
- **Un campo de solo lectura no decía que lo fuera.** La duración se anunciaba
  como un campo normal que se niega a recibir texto; ahora dice "solo lectura"
  en su nombre accesible, que es el único sitio donde cabe decirlo en los dos
  sistemas.
- **Un paseo que cruzó la medianoche podía perder su duración.** Escribir en
  HASTA la hora de vuelta real —las 00:10 de un paseo que empezó a las 23:40—
  vaciaba el campo, y volver a dejar HASTA en blanco lo dejaba vacío: al
  guardar, el paseo se quedaba sin los treinta minutos que sí estaban
  grabados. Una hora de vuelta anterior a la de salida es un dígito mal
  tecleado a medio escribir, no un error: la última lectura buena se queda.
- **Empezar un paseo no daba señal de estar trabajando.** El botón ya no
  desaparecía durante la escritura, pero se quedaba quieto y apagado: con una
  sola raya de wifi en el portal son varios segundos de un botón que parece
  muerto, y un control presente pero inerte es lo que hace que alguien lo pulse
  otra vez, que es justo cómo se empieza dos veces el mismo paseo. Ahora el
  icono se cambia por un indicador de actividad mientras dura la escritura, en
  su misma caja, y la etiqueta sigue siendo "Paseo": el bloque no se mueve.

## [v0.10.0] — 2026-10-15

### Nuevo

- **Los paseos se pueden cronometrar.** El bloque del objetivo gana un botón:
  al salir de casa se pulsa y el paseo queda abierto con su hora de inicio
  real, al volver se pulsa otra vez y la fila recibe su duración. Hasta ahora
  la única forma de no perder esa hora era crear el paseo en la calle con una
  hora de vuelta provisional y corregirla al llegar. **No hay esquema nuevo:**
  un paseo en marcha es una fila con inicio y sin duración, y el móvil solo
  recuerda su identificador, de modo que el inicio sigue viviendo donde está el
  dato.
- **El paseo en marcha se puede anotar sin esperar.** Aparece en el registro
  como una fila más —"En marcha"—, así que la kaka de mitad de paseo se apunta
  donde se apunta siempre. Una pulsación y otra dentro del mismo minuto es un
  toque por error, y lo honrado es no dejar nada: la fila se va con ella —
  **salvo que lleve algo escrito**. Si en ese minuto se ha anotado una nota o
  una kaka, borrarla se llevaría por delante algo que alguien tecleó, así que
  el paseo se cierra con un minuto, que es lo más corto que admite la ficha.

### Arreglado

- **Un paseo que cruza medianoche no se podía guardar.** La hoja exigía la
  hora de vuelta sin condiciones y la leía contra el día en pantalla, así que
  un paseo de 23:40 a 00:10 se rechazaba a sí mismo: bastaba abrirlo, cambiar
  cualquier cosa y pulsar Guardar para oír que el inicio tenía que ir antes de
  la vuelta. Ahora **un paseo necesita dos horas, o una hora y una duración**.
- **Una hora de vuelta mal escrita se descartaba en silencio.** Al relajar la
  regla anterior, un HASTA que no se entendía quedaba como "sin hora de vuelta"
  y el paseo se guardaba sin el único dato que se había tecleado. Solo un HASTA
  _vacío_ puede sustituirlo el DESDE; uno escrito y ilegible se rechaza en su
  campo. Y un inicio en el futuro, que ahora es lo que se guarda cuando no hay
  vuelta, recibe la misma comprobación que ya tenía la vuelta: "¿Todavía no
  habéis salido?".
- **Borrar la duración borraba la hora de salida.** Mientras la vuelta era
  siempre el ancla, vaciar la duración vaciaba el DESDE que se había calculado
  a partir de ella, y eso era lo correcto. Con la vuelta vacía —un paseo en
  marcha, uno que cruzó medianoche— el ancla es justo la otra, así que lo que
  se borraba era el inicio real y lo que quedaba en pie era la hora derivada:
  Guardar archivaba el paseo bajo una hora que nadie había tecleado. Ahora se
  vacía el campo derivado y nunca el ancla.

### Cambiado

- **El bloque del objetivo aparece aunque no haya objetivo.** La actividad
  diaria es un campo opcional, y quien no lo había rellenado no veía el bloque
  —ni, por tanto, habría tenido dónde empezar un paseo—. Sin objetivo se lee
  "30 min paseados", sin el día: el bloque también sale en días pasados y la
  cabecera ya dice cuál es. No hay barra; el esqueleto de carga lo respeta.
- **"Objetivo conseguido" pasa de al lado de la medida a debajo de la barra.**
  El hueco de la derecha ya es del botón, y una etiqueta que a veces está al
  lado y a veces debajo serían dos diseños para una misma frase. Ahora tiene un
  solo sitio, todos los días.

## [v0.9.0] — 2026-09-13

### Cambiado

- **La paleta tenía dos acentos y en realidad era uno.** Ice Blue Glacial y
  Aqua Glaciar median **1,34:1 entre sí y 23° de tono**: un color con dos
  nombres, y por eso "primario" y "secundario" no se leían nunca como dos
  decisiones. **Ice Blue Glacial se retira.**
- **Aqua Glaciar pasa a ser el único color de cada día**: enlaces, títulos de
  sección, barra de objetivo cumplido, pestaña activa y todos los estados
  seleccionados —un chip, un día, un segmento, un número en la esfera del
  reloj—. Un color, un nombre: el token es `accent` a secas, porque
  `accent-primary` y `accent-secondary` dejaban de nombrar dos cosas en cuanto
  valían lo mismo.
- **Y entra Aurora Boreal (#A78BFA), que se gasta en tres sitios y en ninguno
  más**: el botón principal, el botón flotante y el cumpleaños. **La
  exclusividad es la función entera**: no gana por ser más brillante —mide
  menos que Aqua contra el fondo, 6,92:1 frente a 11,08:1— sino por ser lo
  único en la pantalla que lo lleva. Un cuarto sitio valdría la mitad; un
  décimo lo convertiría en un color de marca, que es en lo que Ice Blue Glacial
  se había convertido sin que nadie lo decidiera.
- **Se probaron tres repartos de la pareja en el móvil antes de elegir.** Los
  dos descartados ponían el tono nuevo en los títulos y la barra de objetivo, o
  en todos los estados seleccionados; en los dos dejaba de ser puntuación y
  pasaba a ser la textura de fondo de la app. **El contraste no fue la puerta**
  —todos los candidatos pasaban de sobra en las dos superficies—, lo fue la
  frecuencia: cuántos días al mes lleva un color cada cosa.
- **La tarta del calendario estrena color y casi cuesta la fecha.** Opaca,
  Aurora Boreal deja el número del día a **2,48:1** sobre sus trazos: por
  debajo del mínimo, y medido en el móvil contra la ficha real la casilla se
  leía como una tarta que además tiene una fecha dentro. Al **60%** la tarta
  queda en 3,11:1 —el doble de presente que el Steel Frost que llevaba— y el
  número vuelve a 4,99:1. El cumpleaños se queda el color escaso; la fecha se
  queda la casilla.

## [v0.8.0] — 2026-09-12

### Nuevo

- **La pestaña de Salud deja de ser un título.** Una sola pantalla con
  secciones y sin sub-navegación: dos tutores y un perro producen un puñado de
  filas al año, y partir eso en pestañas sería inventarse una jerarquía para
  esconder un vacío. El orden responde a la pregunta con la que se abre la
  pestaña — **¿hay algo pendiente?** — antes que a ninguna otra.
- **Lo que toca, primero, y casi todo el año no es nada.** Las próximas fechas
  ordenadas por cercanía, en rojo solo cuando ya vencieron: "dentro de nueve
  días" no es un fallo, es un recordatorio. Un vacío aquí es una buena noticia
  y se dice con palabras, no dejando un hueco.
- **El peso, con su línea.** El último valor grande, cuánto ha cambiado desde
  la medición anterior, y una línea **espaciada por fecha y no por posición**:
  puntos equidistantes dibujarían igual una rutina semanal y un salto de seis
  meses, que es justo lo que una curva de crecimiento no puede hacer.
- **Un peso por día.** Volver a pesarle porque el primer número parecía raro es
  una corrección, no dos datos: guardar sobre el mismo día reemplaza en vez de
  duplicar, y el botón lo dice ("Corregir el peso de hoy").
- **Los tratamientos proponen su próxima fecha y guardan la que confirmes.**
  Un año para la vacuna, tres meses para la desparasitación, un mes para el
  antiparasitario — y la propuesta sigue al tipo hasta que alguien la cambia,
  momento en el que deja de moverse: lo que dijo el veterinario es el dato.
  "Sin fecha" también es una respuesta; un tratamiento de una sola vez no está
  pendiente, está hecho.
- **"Desparasitación (Int.)" y "Antiparasitario (Ext.)", con su apellido.** A
  secas nombran la misma idea dos veces para quien no ha tenido la explicación
  del veterinario delante: la pipeta del cuello y la pastilla de los gusanos se
  leen como sinónimos. Y el campo del nombre propone ejemplos por tipo —
  "Seresto, Frontline… (pulgas, garrapatas)" —, que es la mitad de la
  explicación que de verdad se reconoce: la de la caja del armario. Cada tipo
  lleva además su icono, y nombran para qué sirven y no a qué se parecen: una
  jeringuilla, un gusano para lo que vive dentro y una garrapata para lo que
  vive fuera.
- **Las vacunas sugieren de una lista; las desparasitaciones se escriben.** En
  las vacunas el nombre _es_ la pauta, así que el texto libre la parte en
  tantas como formas haya de escribirla — "Rabia", "rabia ", "Vacuna
  antirrábica" — y cada trozo se queda con un cacho del historial sin recordar
  nada a nadie. Polivalente · Rabia · Bivalente · Tos de las perreras ·
  Leishmaniosis — en el mismo combo que usan las razas, porque ninguna lista de
  vacunas está completa y rechazar lo que no está en ella sería rechazar la
  verdad. Lo que evita que el texto libre deshaga la pauta es **guardar la
  grafía de la lista**: "rabia" y "Rabia " se guardan como "Rabia", y lo que de
  verdad está fuera se guarda tal cual. **Las valencias son una sola entrada**:
  penta, hexa y octovalente son el mismo refuerzo anual, y separarlas rompería
  justo la pauta que la lista existe para mantener unida.
- **La curva de peso dice cuánto y desde cuándo.** Salió sin un solo número
  encima, y una línea que solo dice "hacia arriba" responde a una pregunta que
  nadie hizo: de una curva de crecimiento se leen _cuánto_ subió y _en cuánto
  tiempo_. Los extremos del rango a la izquierda, el primer y el último mes
  debajo, y un punto por pesaje — que es lo único que distingue siete medidas
  de una curva dibujada a mano. Sin ejes ni rejilla: el marco de un gráfico
  cuesta más sitio del que devuelve a este tamaño.
- **Las notas admiten Markdown.** Negrita, listas y párrafos en las notas de
  paseo, de peso y de tratamiento — que es donde acaba "**Cojea** de la pata
  derecha" o la lista de síntomas de una visita. Quien escriba una frase normal
  recibe su frase tal cual, que es todo el trato de escribir Markdown a mano.
  **No hay editor**: el campo es un textarea de tres líneas, sin barra de
  herramientas ni vista previa. El renderizador es el que ya tenía el
  changelog, extraído el día que una nota lo necesitó.
- **Y cada lado lleva su icono: un fonendoscopio y una sirena.** El par tiene
  que leerse como un contraste —atención de siempre contra urgencia— y no como
  dos iconos médicos; una luz de emergencia es lo único en una pantalla oscura
  que no hay que descifrar. Le costó el fonendoscopio a la línea de la persona,
  que era el mismo icono diciendo "a quién preguntáis" seis líneas más abajo:
  una persona con nombre es un `User`. Y la pestaña se llama **Veterinaria**,
  que es la clínica; el veterinario o la veterinaria con nombre es el campo de
  dentro. De paso, "Urgencias guardado" pasa a "Urgencias guardadas": la app
  estaba hablando de un femenino plural en masculino singular.
- **El horario de la clínica se escribe en varias líneas.** "L-V 10:30-14:00,
  15:00-19:30, S 10:00-13:00" es una línea que hay que descifrar cada vez que
  se lee; lo mismo hacia abajo se ojea. El campo pasa a ser un textarea con
  Markdown y su misma ayuda —un guion por día es una lista—, y el icono del
  reloj se alinea con la primera línea en vez de quedarse flotando a la altura
  del miércoles. **Aquí un salto de línea sí es un salto de línea**: en una
  nota escrita en el móvil los saltos son accidentes del ancho de la pantalla y
  se unen, que es lo que hace el propio Markdown; en un horario no hay ni uno
  accidental.
- **El selector de las dos clínicas invierte el lado activo.** Empezó como dos
  fichas con borde, que mantenían las dos etiquetas en pantalla pero lo decían
  como dos botones grandes —el acontecimiento principal de la tarjeta— cuando
  son un ajuste con dos lados. Ahora es una pista unida en la que el lado vivo
  se rellena de Ice Blue Glacial con el texto oscuro. **Un selector sutil no
  existe en esta paleta**: Elevated Frost sobre Fjord Slate mide 1,16:1, el
  mismo escalón imperceptible que obligó a las fichas a cambiar de grosor en
  vez de de fondo, así que invertir es lo único que de verdad se lee. Y no es
  una idea nueva: el día elegido del calendario y el número elegido del reloj
  ya son un relleno del acento con el texto en oscuro.
- **Las dos clínicas en una tarjeta, con un selector.** Salud es larga —lo que
  toca, el peso y su línea, el historial, las enfermedades— y dos clínicas al
  pie eran dos bloques más que recorrer; son la misma pregunta hecha dos veces.
  **Y "Copiar de la veterinaria"** en el hueco de urgencias, porque una clínica
  con 24h contesta a las dos y teclear los mismos cuatro campos otra vez es la
  tarea que acaba con la segunda ficha vacía.
- **El marcador estaba invisible para la app.** Android 11 oculta lo que no se
  declara en `<queries>`, el manifiesto que genera Expo solo declara `https`, y
  `Linking.openURL("tel:…")` no podía resolver ninguna actividad: la promesa se
  rechazaba y el toque en el teléfono de la clínica no hacía absolutamente
  nada. Sin fallo, sin log, sin marcador. Un plugin de configuración declara el
  esquema, y lo que no se pueda abrir ahora lo dice en vez de callarse.
- **Las dos clínicas, siempre en pantalla.** Veterinario y Urgencias, con el
  teléfono pulsable para llamar y la dirección para abrir el mapa. Vacías
  preguntan en los términos de la casa — "la clínica de siempre, la que conoce
  a Loki" — porque nombrar al perro es lo que convierte un campo en una
  pregunta que alguien puede contestar, y se ofrecen a rellenarse — **no están detrás del botón
  flotante**: un veterinario es una propiedad del animal, no un registro que
  se acumula, son exactamente dos, y la de urgencias la lee alguien asustado.
  Una tarjeta que hay que descubrir antes de poder rellenarla es una tarjeta
  vacía la noche que hace falta.
- **El teléfono no se inventa prefijo.** "944 26 00 51" marca desde una SIM
  española tal cual está escrito; ponerle +34 a un número que alguien escribió
  sin él es adivinar en qué país está el móvil, y equivocarse una vez es que
  la llamada falle en el momento que más importa. El que se escriba con
  prefijo lo conserva.
- **Y las horas ganan su propio selector: un reloj.** Mismo trato que las
  fechas —el campo sigue escribiéndose, "915" son dos segundos, y el icono al
  lado es la alternativa para el pulgar que prefiere apuntar—, pero la primera
  versión era una tira de fichas de hora y una rejilla de minutos: correcta,
  legible, y un control que nadie había usado nunca. Una esfera con una aguja
  no hay que aprenderla, y contesta "¿mañana o tarde?" con su forma antes que
  con un dígito. Se toca un número o se arrastra la aguja, y elegir la hora
  pasa el turno a los minutos. **Una corona y un interruptor, no dos coronas**:
  el reloj de 24 horas de Material mete un segundo anillo dentro del primero y
  en este móvil eso deja los números a 38 dp, por debajo del suelo de 48 que se
  respeta en toda la app; así que la esfera lleva doce marcas y un interruptor
  dice de qué mitad del día son. La aguja no se mueve al cambiar de mitad —las
  09 y las 21 son el mismo sitio en un reloj—, que es justo por lo que el truco
  funciona. Un minuto sin número —09:47— se conserva en vez de redondearse, con
  la punta de la aguja marcando dónde cayó: abrir un selector no puede editar
  en silencio un valor que nadie le pidió tocar.
- **Las fechas se escriben, y el calendario queda detrás de su icono.** Todas
  pasaban por tres toques en un calendario, incluidas las que uno ya sabe — una
  fecha de nacimiento de hace cuatro años es un año de pasar meses. Ahora el
  campo toma `DD/MM/AAAA` (o los ocho dígitos seguidos, que es lo que da un
  teclado numérico) y el icono abre el calendario para las fechas que es más
  fácil señalar que deletrear. **Sin máscara en vivo**: meter las barras según
  llegan los dígitos se construyó y se retiró aquí para las horas — un
  `TextInput` enfocado en Android ignora lo que la capa JS reescribe —, así que
  se ordena al salir del campo, que es la corrección que la plataforma sí
  respeta. Una fecha que no existe lo dice; el modo aproximado sigue siendo un
  botón, porque un mes y un año no se teclean.
- **La ayuda de Markdown se mete en el propio textarea**, en su esquina
  inferior derecha y difuminada, como el icono de pantalla completa de la
  gráfica. Estaba apilada sobre el botón de la kaka, donde se leía como un
  segundo control del formulario y no como algo del campo — y la suma de los
  dos iconos no cuadraba con el alto del textarea. El icono pasa de una "T" a
  un libro: una letra es lo que parece un control de _formato_, y esto no
  formatea nada, explica. Su sheet gana la X que le faltaba.
- **El teléfono se agrupa como se escribe un teléfono aquí**: "944 26 00 51",
  tanto al leerlo como al salir del campo. Lo que no son nueve dígitos se deja
  intacto — una extensión, dos números en un campo o una clínica extranjera son
  respuestas de verdad, y darles forma sería adivinar una convención que no
  conocemos.
- **El formulario de tratamiento tiene una sola fecha.** Dos campos de fecha
  idénticos, uno encima del otro, y el que se rellenaba era siempre el
  segundo: la fecha que acaba de decir el veterinario es la primera. La
  siguiente pasa a ser una frase — "La siguiente tocará el 12 de diciembre,
  cada 3 meses" — con un "Cambiar" que saca el campo solo para quien no esté
  de acuerdo. Lo que la app calcula deja de pedirse, y lo que dijo el
  veterinario se sigue guardando tal cual.
- **La lista de tratamientos espera con su propia forma**, en Salud y en el
  historial: es la pantalla donde una espera dura más, y un spinner a pantalla
  completa se habría llevado por delante el buscador y los filtros que el
  tutor acaba de usar.
- **La gráfica de peso se abre a pantalla completa.** La miniatura contesta
  "hacia dónde"; la pantalla contesta "cuándo y cuánto", con todos los pesajes
  etiquetados, los meses de referencia y scroll lateral cuando el historial es
  largo. Un icono de maximizar en la esquina dice que la línea es una puerta.
- **Las notas explican su formato.** Un botón junto al textarea abre cuatro
  ejemplos con lo que teclearías y en lo que se convierte — renderizados por
  el mismo componente que pinta las notas, así que un formato que dejara de
  funcionar dejaría de funcionar también en su propia ayuda.
- **Una enfermedad se presenta por su nombre**, no por su nota. El dato ya
  existía: "Qué ha pasado" es el campo de la incidencia en el Diario, y la
  sección de Salud abría con el protocolo del veterinario — contestando "cuál
  fue el tratamiento" a quien preguntaba "qué tuvo".
- **El selector de fecha empieza la semana en lunes**, como el calendario del
  Diario ya hacía. La misma app enseñaba dos semanas distintas.
- El icono de pantalla completa de la gráfica se montaba encima del último mes
  de referencia.
- La frase de la próxima fecha y su botón estaban ni en columna ni en línea: el
  enlace caía donde rompiese la frase. Ahora la frase ocupa lo suyo y el
  control se alinea a la derecha, que es donde está en el resto de la app. Y se
  llama **Editar**.
- **Una pantalla con scroll termina por encima del botón flotante.** El Diario
  se libraba porque el registro de un día es corto; el historial de
  tratamientos no: medido en el dispositivo, las dos últimas filas tenían la
  fecha detrás del botón — la mitad de una fila que a nadie se le ocurre
  desplazar para ver.
- Una nota larga en ENFERMEDADES se corta a tres líneas. El protocolo entero
  del veterinario es justo lo que hay que escribir en una nota, y justo lo que
  no puede ocupar cinco líneas en una sección que resume; el texto completo
  está a un toque, en su día.
- **Las enfermedades se leen en Salud**, aunque se escriban en el Diario. Una
  incidencia pasa a una hora de un día y se apunta donde el tutor ya está;
  pero "¿cuándo fue lo del oído?" es una pregunta de salud, y recorrer un
  calendario hacia atrás no es una respuesta. Cada una lleva a su día, que es
  donde está la medicación que la acompañó.
- **Un solo header para las pantallas fuera de las pestañas.** Ajustes apilaba
  un enlace "Perfil" sobre su título y Tratamientos ponía una flecha al lado
  del suyo: las dos funcionaban y juntas parecían dos apps. Gana la de al
  lado, que gasta una línea donde la otra gasta dos, y el nombre del destino
  no se pierde — se va al nombre accesible, que es quien de verdad lo
  necesita.
- **El calendario del Diario marca los días de vacuna**, puestos y próximos,
  con una jeringuilla detrás del número igual que la tarta del cumpleaños — y
  por la misma razón: una marca se gana una celda siendo la excepción, y
  pasados los primeros meses una vacuna es casi anual. Las desparasitaciones y
  los pesajes no salen: serían doce y veintiséis marcas al año en una rejilla
  cuyas marcas significan "aquí pasó algo". El día que coincida con el
  cumpleaños gana la tarta.
- **El historial de tratamientos tiene pantalla propia, con filtro y
  búsqueda.** Nueve meses de un cachorro ya son quince filas, once de ellas
  abriendo con las mismas tres palabras: una sección no se recorre buscando "la
  del Panacur". El tipo filtra y el texto busca, porque son preguntas
  distintas — una es "enséñame las desparasitaciones" y la otra "dónde sale
  Panacur". La búsqueda entra en el nombre, en la nota (que es donde acaba el
  diagnóstico) y en la palabra del propio tipo, y **se salta los acentos** que
  el teclado no ofreció: buscar "desparasitacion" no puede decir que la palabra
  no aparece en una lista donde sale once veces. La sección se queda con los
  cinco últimos y un "Ver más" para ver el resto.
- **Apuntar sale de las secciones y baja al pulgar.** Cada sección tenía su
  botón, lo que dejaba lo único a lo que se entra a hacer al final de un bloque
  que había que recorrer — y, peor, hacía que las secciones parecieran
  formularios. Ahora hay una acción flotante con sus dos opciones, como en el
  Diario: las secciones se leen, el botón flotante escribe.
- **Un sheet que crece ya no se sale de la pantalla.** El formulario de
  tratamiento ganó una fila y el panel entero se fue por encima del reloj del
  sistema: sin scrim visible dejaba de leerse como un panel, y no había forma
  de volver a lo de arriba. Ahora tiene tope — la ventana menos la barra de
  estado y una franja de scrim — y su contenido se desplaza dentro. Medido en
  el dispositivo.
- **La fecha que se rellena sola dice cada cuánto toca.** "Suele tocar cada 3
  meses" bajo el campo: una fecha que aparece de la nada invita o a confiar a
  ciegas o a corregirla sin saber por qué. La frase sale del mismo constante
  que rellena la fecha, así que no pueden acabar diciendo cosas distintas — y
  habla de lo habitual y no de lo puesto, así que sigue siendo cierta cuando
  el tutor escribe encima la fecha que dijo el veterinario.
- **Una pauta pertenece al par tipo+nombre, no al tipo.** "Rabia" y
  "Polivalente" son las dos vacunas y corren en relojes distintos: agruparlas
  dejaría que la última puesta borrase la fecha de la otra, y la que se borra
  es precisamente de la que nadie volvería a acordarse.
- **Las horas siempre se pudieron escribir sin los dos puntos, y ahora se
  sabe.** `915` y `0915` son las 09:15 desde el primer día: el separador es
  opcional en el analizador y no lo decía nadie. Los dos campos de hora lo
  enseñan en su placeholder y Ajustes lo dice con palabras, junto al formato
  de hora, que es donde alguien ya está pensando en eso. Anunciarlo lo
  convierte en un compromiso, así que el atajo tiene ahora su propia prueba.
- El campo de fecha aprende dos cosas que una fecha de nacimiento nunca
  necesitó: **mirar al futuro** y **quedarse vacío**.
- Y una tercera: **su título es de quien pregunta.** Estaba escrito a fuego
  ("Fecha de nacimiento"), correcto mientras solo hubo una fecha en la app, y
  el primer tratamiento que lo reutilizó abrió un selector titulado con otro
  asunto.

- **Los títulos de sección anclan.** Eran más apagados que las filas que
  encabezan, que es la jerarquía del revés: en una pantalla que hay que
  recorrer, lo que se busca es dónde empieza cada bloque. Pasan al acento
  secundario en toda la app. Probadas las tres variantes en pantalla de móvil:
  subir el gris un escalón no se distinguía de no hacer nada.
- En Salud, "LO QUE TOCA" pasa a **"PRÓXIMOS TRATAMIENTOS"** y "TRATAMIENTOS" a
  **"HISTORIAL DE TRATAMIENTOS"**, que dicen cuál mira adelante y cuál atrás.

### Arreglado

- **"Lo que toca" listaba recordatorios ya superados.** Una pauta estaba
  identificada por tipo **y nombre**, y eso solo es cierto en las vacunas:
  Rabia y Pentavalente corren en relojes distintos, pero "Panacur", "Panacur
  500mg" y "Milbemax" son lo que tocó ese mes para la misma costumbre. Con
  nueve meses de historial real salían cinco filas, tres de ellas la misma
  desparasitación interna, y una gritando en rojo que había vencido en abril —
  cinco meses después de la dosis que ya la había sustituido. Un registro
  superado que se presenta como pendiente es peor que no avisar: enseña a
  desconfiar justo de la sección que existe para confiar en ella.
- **El botón del peso decía "Corregir el peso de hoy"**, que es cierto de lo
  que propone y falso del botón: lo primero que se hace con una línea vacía es
  meter meses de pesajes del más reciente al más antiguo, y todos pasaban por
  un botón que hablaba de hoy. Ahora dice siempre "Anotar peso" y abre sobre
  el registro del día cuando lo hay, para que un guardado no pueda sustituir
  un peso que nunca llegó a enseñar.
- Los botones de añadir quedaban pegados al borde inferior de su sección.
- El changelog generado y Prettier se peleaban por las comillas en cada
  ejecución del script, dejando un fichero modificado que el hook volvía a
  formatear. Ahora el generador escribe ya formateado.

## [v0.7.0] — 2026-09-11

### Nuevo

- **El paseo registra las kakas, con una escala de cinco.** Dura · Perfecta ·
  Blanda · Sin forma · Diarrea, **con la salud en el 2 y no en un extremo**: la
  escala que sale sola va de "perfecta" a "diarrea", así que lo peor siempre
  sería lo más líquido — y pasar a comida natural endurece. Una kaka seca y
  costosa se habría anotado como perfecta, justo al revés de lo que pasa.
- **Varias por paseo, y la segunda en un toque.** El botón vive en la fila de
  la nota y no añade: despliega una paleta, y cada opción añade sin cerrarla.
  Nunca se rellena un valor por defecto. Un toque en la ficha ya añadida la
  quita, que es toda la reparación que necesita un toque equivocado.
- **La escala corre del 5 al 1**, para que "Perfecta" — la que se toca casi
  todos los paseos — caiga bajo el pulgar y no al otro lado del móvil. Y las
  fichas crecen **por encima** de la paleta: un sheet inferior crece hacia
  arriba, así que cualquier cosa que aparezca debajo levantaría los botones
  justo cuando vas a tocar el segundo. Medido en el móvil: tres adiciones
  seguidas, la paleta en el mismo píxel.
- **La escala marca cuál es la buena.** Cinco peldaños se leen como si tuvieran
  un solo extremo, y la suposición natural es que la mejor es la más lejana a
  la diarrea — le pasó a quien diseñó la escala. Una frase debajo se lee una
  vez y nunca más; una marca está siempre. El peldaño sano lleva el filete más
  fuerte y su dibujo en el tono primario, sin color nuevo.
- **Cada peldaño es un dibujo, no un número.** Bolitas sueltas, un tronco
  segmentado, ese mismo tronco sin aristas, una masa extendida y rota, y un
  charco con algo cayendo todavía: lo que la escala mide es **cómo se sostiene**,
  y eso es una silueta. El número y la palabra estaban de paso. Los dibujos
  siguen la misma retícula de 24 y el mismo trazo de 2 que los iconos de la
  app, así que no parecen pegatinas caídas sobre el formulario.
- Las kakas salen a la derecha de la fila del paseo en el registro del día, con
  el mismo dibujo a 20 dp.
- Moco y sangre **no se registran en el paseo**. Estuvieron un rato como dos
  casillas y era fricción en el camino que todo el mundo recorre por culpa del
  que casi nunca ocurre: lo que merece atención veterinaria es una incidencia
  hoy, y la pestaña de Salud cuando exista.

### Cambiado

- **La tarta del cumpleaños se ve por fin.** A 22 dp no se reconocía: velas,
  piso y bandeja son tres detalles metidos en el hueco de un dígito. Ahora mide
  32 y cruza el anillo del día actual — que era justo lo que la obligaba a ser
  pequeña —, así que **el anillo cambia de color en vez de la tarta de
  tamaño**: toma el acento, y dos formas que se cruzan con tonos distintos se
  leen como dos formas y no como un garabato. De paso, el día de hoy se ve; en
  Steel Frost apenas estaba.
- **Un acento responde "qué día" y el otro "qué tal fue".** Ice Blue Glacial
  rellena el día seleccionado, dibuja el anillo de hoy y el borde del botón que
  vuelve a hoy — los dos últimos hablan del mismo día, así que compartir color
  es el mensaje. Aqua Glaciar se queda para una sola cosa en la rejilla: el
  objetivo conseguido. En el botón va al borde y no a la palabra: los enlaces
  de texto de la app son Aqua Glaciar.
- **Y se ve también el día de su cumpleaños**, que era el único día en que no
  se veía: el calendario abre sobre hoy, el relleno del día seleccionado tapaba
  la marca de agua entera, y esa es precisamente la celda por la que existe la
  función. La tarta se dibuja dos veces — detrás en Steel Frost, y encima del
  relleno en la tinta oscura del número, a un quinto — recortada por el propio
  círculo. Las dos comparten centro, así que forman una sola tarta que cambia
  de tono al cruzar el círculo.

### Arreglado

- **Guardar se deshabilita al editar un registro que nadie ha cambiado**, como
  ya hacen los bloques de la ficha. Al añadir uno nuevo no: no hay versión
  guardada con la que comparar, y un paseo sin tocar es un registro completo a
  propósito.
- **Cada sheet metía todos sus controles dentro de un botón.** El scrim ganó el
  nombre accesible que le faltaba, y un `Pressable` con rol de botón se
  renderiza como un `<button>` de verdad en web — así que el panel entero
  quedaba anidado dentro. Solo se ve en web: React Native no tiene esa regla.

## [v0.6.0] — 2026-09-11

### Nuevo

- **El diario espera con la forma de lo que va a llegar.** Cambiar de día ya
  no deja los registros del día anterior bajo una cabecera que dice otra cosa:
  aparecen unos esqueletos en los mismos huecos que ocuparán las filas — hora
  y tipo a la izquierda, líneas de contenido y nota a la derecha — y el título
  "REGISTRO", que es cierto antes de que lleguen los datos. Se quedan quietos
  si el sistema tiene las animaciones desactivadas.
- **Cinco pulsaciones sobre la versión en Ajustes abren esto mismo.** El gesto
  de Android, y deja la línea pareciendo lo que es en vez de gastar una fila
  permanente de una pantalla de ajustes en algo que se lee dos veces al año.
  El texto viaja dentro de la app, leído al compilar: el momento en que
  alguien quiere saber si su móvil tiene el arreglo no es momento de depender
  de la red.

## [v0.5.0] — 2026-09-11

Ronda de revisión sobre la feature del diario, con dos evaluaciones
independientes y el móvil delante.

### Arreglado

- **El calendario mentía al pasar de mes.** Las flechas de la cabecera cambian
  el mes sin avisar a nadie — `onMonthChange` solo se dispara desde la lista de
  meses — así que las marcas se quedaban en el mes anterior y todas las celdas
  caían en la rama de "sin registros": el calendario afirmaba que en agosto no
  había pasado nada. Ahora se lee una ventana de 12 meses de una sola petición.
- **Un mes que no se pudo leer ya lo dice.** Un fallo de red y un mes tranquilo
  se dibujaban igual. En un producto cuya promesa es no perder registros,
  inventarse la pérdida es peor que admitir el fallo.
- **Marcar "Aproximado" en la ficha borraba la fecha de nacimiento.** El perfil
  llamaba a `toApproximateISO(mes, año)` contra una firma `(año, mes)`, que
  TypeScript no podía ver con dos números: producía `0009-2025-01`, que no
  parsea, y el campo se quedaba en su placeholder. La regla vive ahora en un
  solo sitio y la firma toma un objeto, así que el intercambio ya no se puede
  escribir.
- **Las 30 celdas del calendario estaban por debajo del suelo táctil de 48 dp**
  en el eje horizontal, en los dos calendarios de la app. La causa era el
  `p-0.5` del contenedor de celda, que se comía 3,5 dp de una columna que sí
  medía 48,1. Medido en el dispositivo: 44,6 × 42,5 antes, 48,3 × 52,6 después.
- **El scrim de cualquier sheet era el mayor control de la pantalla y no tenía
  nombre**: un lector de pantalla se encontraba un botón sin etiqueta cubriendo
  la página.
- La barra de objetivo del diario medía 3,38 dp y la del calendario 4,00 —
  documentadas como "el mismo elemento". `h-1` es 0.25rem y nativo resuelve
  1rem a 14.
- El calendario anunciaba "Objetivo conseguido" en la leyenda aunque no hubiera
  objetivo puesto, prometiendo una marca que nunca podía aparecer.
- **Pasada la medianoche no se podía volver al día real.** `today` se capturaba
  una vez, así que una sesión abierta a las 22:00 seguía llamando "Hoy" al día
  anterior y bloqueaba la flecha de avanzar. Ahora se relee al volver a primer
  plano, sin arrastrar al tutor fuera del día que estuviera leyendo.

### Cambiado

- Los iconos de sexo vuelven a los chips del perfil, que se habían quedado
  atrás respecto al formulario de alta.

## [v0.4.1] — 2026-09-11

### Arreglado

- **La duración de un paseo se borraba sola al cruzar la medianoche.** Subir
  +15 en un paseo terminado a las 00:20 ponía "23:35" en DESDE, y al salir del
  campo la duración se vaciaba y Guardar culpaba a un campo que nadie había
  escrito. Un paseo puede ser **un final y una duración**: cuando el inicio
  calculado se sale del día, no se escribe y la duración se sostiene sola.
- **Borrar DESDE tecla a tecla también tiraba la duración.** Un teclado real
  dispara un cambio por tecla, así que el campo pasa por "10:" y "1" camino de
  vacío; el `fill("")` de los tests es un solo evento y lo tapaba.

## [v0.4.0] — 2026-09-11

### Nuevo

- **El cumpleaños, en tres superficies y ninguna insiste.** Una tarta detrás
  del número del día en el calendario, la cabecera del diario pasa a ser del
  animal, el estado vacío lo dice, y confeti el día — una vez, recordado en el
  dispositivo para que los dos tutores lo reciban.
- **Cuenta atrás los quince días previos** bajo los datos de la ficha, en el
  acento secundario. Suficiente para comprar algo, poco para ser decoración
  permanente.
- **La tarta de la ficha es un emoji pulsable** que vuelve a lanzar el confeti.

## [v0.3.0] — 2026-09-10

### Nuevo

- **Navegación entre días**: flechas a ambos lados de la cabecera, sin futuro
  más allá de hoy, y un calendario que baja desde arriba al tocar la fecha.
- **El calendario dice qué pasó cada día**: incidencia en rojo, medicación en
  ámbar, objetivo cumplido con la propia barra del diario en miniatura. El tono
  se reserva para lo que es raro.
- **Se puede apuntar en un día pasado**: un diario cuyo martes olvidado no se
  puede rellenar castiga el olvido.
- **Botón "Hoy"** en el calendario, para volver desde cualquier día.
- **Confeti al registrar el paseo que alcanza el objetivo diario.**

### Cambiado

- La barra del objetivo se llena en un neutro claro y pasa al acento secundario
  al cumplirse. El verde salía dieciocho días de cada mes en el calendario, lo
  que lo convertía en el fondo en vez de la excepción.
- El registro y el calendario comparten vocabulario: el color de una marca es
  el color de la fila que la produjo, y el estado se llama igual en los dos
  sitios.

## [v0.2.0] — 2026-09-10

Primera versión numerada. El diario del día, la ficha del animal, los ajustes
y el alta con Google.
