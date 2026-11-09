# El historial de peso — diseño

Pantalla completa de Peso (`app/weights.tsx`): la gráfica de línea y la lista
de pesadas que hay debajo.

## El porqué

La lista dice hoy dos cosas por fila —cuánto pesó y qué día— y las ordena de
la más reciente a la más antigua. Con catorce pesadas en menos de un año ya
es larga, y en el mismo gesto se queda corta: lo que un tutor hace en esa
pantalla es **leer una progresión**, y para leerla hace falta saber cuánto
tiempo pasó entre una pesada y la siguiente, que es justo lo que no está.
«+400 g» en tres días y «+400 g» en tres meses son dos hechos distintos y la
pantalla los escribe igual.

Hay además un momento concreto que la pantalla no sabe contar. El tutor lo
describió así: entre los diez y los doce meses Loki **repitió peso**, lo
entendió como el techo del crecimiento, cambiaron el pienso de cachorro a
adulto, y esa transición le hizo bajar un kilo antes de estabilizarse entre
21,5 y 22,5 kg. El giro —el día en que dejó de subir— es el dato más
importante de todo el historial y hoy solo se ve restando a mano.

## Objetivos

- Que una fila diga **cuánto cambió y en cuánto tiempo**, no solo cuánto pesó.
- Que el **giro de tendencia** se señale donde ocurrió, y solo ahí.
- Que la gráfica diga **en qué etapa** está el animal sin que nadie lo
  configure.
- Que la lista se pueda recorrer cuando tenga años de pesadas.
- Que se pueda **correlacionar** una fila con su punto en la gráfica.
- Que la pantalla avise si hace mucho que nadie pesa.

## No-objetivos

- Valorar si un peso es **sano**. La app no es un veterinario y no tiene los
  datos para serlo.
- Explicar **por qué** cambió un peso. Las dos causas reales que conocemos
  —un cambio de pienso y una enfermedad pasajera— son invisibles desde la
  base de datos. El campo de nota de cada pesada es donde eso se escribe.
- Avisar en el momento. El tutor lo dijo explícitamente: **basta con que esté
  en el historial.** No hay notificación, ni insignia, ni nada fuera de esta
  pantalla.
- Añadir un «peso adulto estimado» a la ficha.

## Anti-objetivos

Cosas que harían fracasar esto aunque funcionaran:

- **Que una marca sugiera aprobación.** «Se mantiene» sobre un perro con
  sobrepeso se lee como un visto bueno. La pantalla describe dónde ha estado
  el peso, nunca si está bien.
- **Que una bajada pasajera se lea como un techo alcanzado.** Una semana de
  diarrea en un cachorro tiene exactamente la misma forma que el fin del
  crecimiento. Marcarla sería mentir sobre la salud del animal.
- **Que el historial parezca dos listas.** Se descartó un separador de etapas
  con títulos por eso mismo: partía una historia en dos.
- **Que un cachorro recién dado de alta vea una pantalla apagada o vacía de
  señales.** Sin datos no hay nada que decir, y la pantalla tiene que verse
  normal mientras tanto.

## Lo decidido

### 1. La fila: pesos a la izquierda, fechas a la derecha

```
21,6 kg   −100 g · 13 d                    2 nov
21,7 kg   +100 g · 6 d                    20 oct
22,5 kg   dejó de subir · 50 d             2 sep
22,5 kg   +1,6 kg · 39 d                  14 jul
 8,7 kg   +800 g · 6 d               22 dic 2025
 6,5 kg                               1 dic 2025
```

- **El cambio y el lapso van juntos y pegados al peso.** Decisión del tutor,
  y su propio argumento la sostiene: un cambio sin su intervalo no dice nada.
- **Las fechas se quedan solas en su columna**, alineadas a la derecha, para
  que se puedan escanear. Que el lapso viajara con la fecha las desalineaba.
- **Cifras tabulares** (`fontVariant: ["tabular-nums"]`) y número alineado a
  la derecha en ancho fijo, para que la coma de `8,7` caiga donde la de
  `21,6`. El precedente y su medida están en `app/(tabs)/index.tsx`, en las
  horas del diario: los dígitos de Outfit son proporcionales y «09:40» medía
  más que las otras horas en el dispositivo.
- **La primera pesada no lleva cambio ni lapso.** No hay nada antes; el hueco
  se queda vacío en lugar de inventarse un cero.
- El cambio y el lapso van en un tono más apagado que el peso.

### 2. El giro ocupa el hueco del cambio, y mira hacia atrás

En la fila que revela el giro, el texto del cambio se sustituye por lo que
pasó: `dejó de subir · 50 d` en lugar de `igual · 50 d`. Decisión del tutor,
incluida la observación de que **la fila que decía «igual» era exactamente el
giro**.

**La regla, que es la pieza delicada de todo el documento:** una pesada no se
marca cuando llega, sino cuando las **siguientes confirman** que aquello se
quedó así.

De ahí salen dos consecuencias, las dos aceptadas a conciencia:

- **La última pesada nunca lleva marca.** No hay nada detrás que la confirme.
  Si hoy el animal alcanzara su techo, el historial no lo diría hasta una o
  dos pesadas después.
- **Una bajada pasajera no produce marca nunca**, porque las pesadas
  siguientes la contradicen. Éste es el escenario de la diarrea y es la razón
  de ser de la regla.

Esto es asequible **solo porque** el tutor renunció a que avisara en el
momento. Si alguna vez se quiere un aviso en vivo, esta regla no sirve y hay
que rediseñarla.

**Puede haber más de un giro en un historial** (decisión del diseñador):
«dejó de subir» no es el único; «empezó a bajar» y «volvió a subir» tienen la
misma forma. El objetivo que habla de «el giro» en singular se refiere a la
clase, no al número.

**El texto del giro va en violeta** (`accent-focus`, #A78BFA). Decisión del
tutor, con una reformulación de la regla que hay que llevar a `DESIGN.md`
—ver la sección de abajo— y que esta pantalla cumple: es el único violeta
aquí, y hay Aqua trabajando a la que superar.

### 3. La etapa se marca en la gráfica, no en la lista

El tramo **asentado** se dibuja marcado; el de **crecimiento**, con el color
de línea de siempre.

**Marcado por grosor y no por color** (decisión del diseñador). El Aqua de
esta pantalla ya tiene dos trabajos —el punto de la última pesada, que
existe hoy, y el tramo que se está mirando, que añade la §7— y los tres se
dibujan sobre la misma polilínea. Un tercer significado cromático ahí sería
ilegible. `DESIGN.md` además prohíbe que un estado viaje solo en el color.

**El orden importa y la primera versión lo tenía al revés.** Marcar el
crecimiento dejaba la gráfica de un cachorro entera en gris apagado, con
aspecto de desactivada. Crecer es lo normal: lo que es noticia es haberse
asentado. Así, un animal que todavía crece ve exactamente la gráfica de hoy.

**Descartado por medida:** pintar la banda de mantenimiento como franja
horizontal sobre la gráfica. Con el eje cubriendo de 6,5 a 22,5 kg en 120 px
—siete píxeles por kilo— un hueco de un kilo son siete píxeles,
indistinguibles del grosor de la línea. Solo se vería recortando el eje, y
recortarlo es perder el crecimiento.

### 4. La banda se observa, no se declara

**Marcado como decisión del diseñador, no del tutor.** El tutor describió el
hecho («se ha mantenido entre 21,5 y 22,5»); el mecanismo es propuesta.

Cuando varias pesadas consecutivas caen dentro de un rango estrecho, ese
rango **es** su normal de ahora. No se configura y no necesita columna nueva
en `pets`.

Se eligió así porque se calibra solo en los casos que preocupaban al tutor:

- Un adulto dado de alta hoy con tres pesadas juntas genera banda enseguida,
  y es correcto.
- Uno con sobrepeso estable genera la suya en su peso, y también es correcto:
  la app dice que no se mueve, no que esté bien.
- Un cachorro no genera ninguna porque no se repite, así que **el silencio
  sale gratis** y no hace falta una regla aparte sobre etapas de vida.
- Un chihuahua tiene un hueco estrecho y un mastín uno ancho, cada uno el
  suyo. Un umbral fijo de un kilo —la primera idea— era 15% del animal al
  principio del historial de Loki y 4% al final.

**La banda se confirma hacia atrás igual que el giro, y por el mismo motivo**
(decisión del diseñador). Una sola pesada fuera del rango no la cierra: la
cierran las siguientes, si se quedan fuera. Sin esto, la semana de diarrea
rompería la banda en la gráfica mientras la lista, correctamente, se niega a
marcarla — el mismo anti-objetivo incumplido por la otra puerta.

**Giro y banda son una sola regla con dos presentaciones** (decisión del
diseñador): un `lib/` que recorre el historial una vez y devuelve, por
pesada, si es un giro y a qué tramo pertenece. Dos detectores independientes
se contradirían en pantalla — en el propio historial de Loki el giro cae el 2
de septiembre y la banda 21,5–22,5 no se forma hasta un kilo después, así que
la fila marcada y el principio del tramo marcado son fechas distintas. Esa
diferencia es real y debe verse; lo que no puede pasar es que provenga de dos
reglas que no se hablan.

### 5. La pesada vieja tiene sitio propio

Cuando hace mucho que nadie pesa, un aviso arriba de la lista lo dice con
palabras: «La última pesada es del 2 de noviembre, hace 8 meses». Aparece
solo cuando lo es; pesando cada mes no se ve nunca.

**En texto llano, no en ámbar** (decisión del diseñador). `DESIGN.md` tiene
un registro de alarma y éste no es un sitio para él: la pantalla describe y
no valora, y una banda ámbar sobre una lista de pesos se lee como un
diagnóstico. Es una frase gris que dice un hecho.

Sale de una observación del tutor: a Loki le pesan casi mensualmente porque
bajan al veterinario a por la pastilla de desparasitación, pero hay quien
pesa dos veces al año o deja de hacerlo tras la etapa adulta — y a ése la
gráfica le dibuja un borde derecho de hace ocho meses como si fuera el
presente.

### 6. Recorrer la lista: el año pegajoso, y nada más

**Elegido: una cabecera de año que se queda pegada arriba** mientras se
desliza.

Descartado y por qué:

- **Separador de etapas con títulos**: «parecen dos listas independientes»
  (tutor). Una cabecera pegajosa no parte la lista, la etiqueta.
- **Tira de chips de año**: ocupa alto fijo siempre, también el primer año,
  que es cuando la lista cabe en una pantalla y el mando no sirve de nada. Y
  con once años se va a dos líneas — objeción del tutor.
- **Scroll infinito**: resuelve un problema que no existe. Medido: a una
  pesada al mes, **cuatro años son 48 filas, unos 1.970 px**, dos pantallas y
  media. Es una lista larga, no infinita.

**La fecha pierde el año donde la cabecera ya lo dice** (decisión del
diseñador). `formatColumnDate` lo añade cuando no es el año en curso, así que
tal cual está escrito las filas de 2025 dirían el año dos veces. Hace falta
una variante que lo omita, y **la afirmación de más abajo de que “ya da el
formato” deja de ser cierta**: da el de la lista sin cabeceras, que es el que
se envió en v0.30.6 y sigue siendo el correcto para la tarjeta de Salud.

### 7. La gráfica responde a la lista

El **tramo visible** de la lista se señala en la gráfica, de modo que se
pueda correlacionar lo que se lee con lo que se ve.

**Un tramo y no un punto**, y eso resuelve un fallo que vio el tutor: si se
marcara una sola pesada —la de más arriba de la lista—, la **más antigua
nunca podría marcarse**, porque nunca llega a lo alto. Con el tramo entra en
cuanto el final de la lista asoma en pantalla.

**La medida que hay que tener delante, porque la primera versión de este
documento la inventó.** La gráfica de `app/weights.tsx` **no cabe en la
pantalla**: mide `chartHeight = 280` de alto y vive dentro de un `ScrollView`
**horizontal** a `perPoint = 64`, así que 48 pesadas son unos 3.100 px de
ancho. De ahí se siguen tres cosas:

- Fijarla cuesta **280 px**, no 170.
- El tramo señalado **puede quedar fuera de pantalla horizontalmente**.
- Y el rechazo de «la gráfica como mando» por imprecisión **no se sostiene**:
  a 64 dp por punto, un dedo cubre un punto. Si se quiere entrada, se puede.

**Elegido: la lista manda y la gráfica sigue** (decisión del tutor). Al
desplazar la lista, la gráfica se desplaza a la izquierda para mantener a la
vista lo que se está leyendo. Es lo que el tutor describió desde el
principio, y respeta la gráfica que existe: sus etiquetas por punto, sus
64 dp de separación y su gesto lateral.

Descartado **reconstruirla para que quepa de ancho**, y el motivo lo da el
propio código: `perPoint = 64` existe «para que un año de pesadas sea una
línea y no una valla». A ancho completo, 48 puntos caen a 7 px unos de otros
— la valla exacta que ese comentario evita. Además se perderían las
etiquetas de valor por punto, que no caben 48 en el ancho de un móvil.

Descartado **acoplar en los dos sentidos** (tocar un punto lleva la lista
allí), _por ahora_: sería la forma más rápida de llegar a una época lejana y
dejaría la §6 casi sin trabajo, pero mete el riesgo de que cada mando dispare
al otro en bucle. Queda como ampliación si al construir la (a) resulta
barata. **Lo que ya no la descarta es la precisión:** el rechazo original
—«un dedo tapa varios meses»— se hizo sobre una medida inventada, y a 64 dp
por punto un dedo cubre un punto.

Dos cabos que resuelve el diseñador, marcados como tales:

- **La gráfica pasa a abrir por su extremo más reciente**, para coincidir con
  lo alto de la lista. Esto contradice el comentario actual de
  `app/weights.tsx` —«debe abrirse por su extremo más antiguo y recorrerse
  hacia delante»— y ese comentario se reescribe con el cambio. La
  correlación no funciona si las dos vistas abren por extremos opuestos.
- **El gesto lateral de la gráfica se conserva.** Moverla a mano la
  desincroniza, y se vuelve a sincronizar en cuanto se desplaza la lista. La
  alternativa —quitarle el gesto— perdería parte de lo que esta opción
  existe para conservar.

La gráfica se queda fija en la parte superior mientras la lista se desplaza
debajo, y el Aqua de esta pantalla pasa a tener **dos significados sobre la misma polilínea** — el
punto de la última pesada, que existe hoy (`app/weights.tsx:218`), y el tramo
que se está mirando. Resolverlo es parte del trabajo.

Limitación conocida y aceptada: con catorce filas en pantalla se señalan
catorce puntos. Correlaciona «por dónde vas», no «cuál es esta fila».

### 8. El violeta, reformulado en `DESIGN.md`

El texto del giro va en violeta, y eso **obliga a editar `DESIGN.md`** — que
hoy enumera cuatro sitios y dice «en ningún otro».

**La reformulación es del tutor y es mejor que la lista**, porque sabe decir
que no: el violeta es el acento que reclama atención **en una pantalla donde
el Aqua ya está trabajando** y por tanto ya no puede crear jerarquía. Los
cuatro sitios actuales son instancias de esa regla, no una enumeración
arbitraria — en el diario el botón de paseo es la acción de cada día, pero la
atención la reclama la acción flotante porque debajo están las demás cosas
que se pueden apuntar; en el calendario, el cumpleaños va por delante del
resto cuando aparece.

De ahí salen dos pruebas que la lista no tenía: **una pantalla sin Aqua no
necesita violeta**, y **dos violetas en una misma pantalla son un error**.

Esta pantalla las pasa: no tiene acción flotante, hoy no usa violeta en nada,
y su Aqua está trabajando.

### 9. Las notas, y el fin del solo-lectura

**Una fila con nota la enseña.** Decisión del tutor, y la razón es la que
cierra el hueco que dejaban los no-objetivos: la app detecta **qué** pasó y
el tutor escribe **por qué**. Una enfermedad, una temporada fuera de casa con
otra pauta de comida — cosas que explican un cambio brusco y que la base de
datos no puede ver.

Encaja con el principio de toda la pantalla: solo hablan las filas que tienen
algo que decir. Una nota es rara, igual que un giro, así que la fila crece a
dos líneas solo donde hay algo escrito.

**Y es una marca deliberada, no una deducción.** Eso la distingue del giro:
el giro lo pone la app y la nota la pone el tutor. Conviene que se note quién
habla en cada caso; cómo, lo decide quien construya.

**La pantalla deja de ser de solo lectura** (decisión del tutor). Hasta ahora
una nota solo podía escribirse en la pesada más reciente, desde la tarjeta de
Salud, así que como marcador manual no servía: justamente las pesadas que
piden explicación son antiguas.

Dos consecuencias que resuelve el diseñador:

- **Las filas se pueden pulsar para corregir esa pesada**, que es la puerta
  por la que se escribe la nota. Reutiliza la hoja que ya existe.
- **La pantalla gana edición, no alta.** No hay forma de apuntar una pesada
  nueva desde aquí, así que el estado vacío conserva su frase actual
  —«Aquí aparecerán los pesajes»— y el razonamiento de su comentario sigue
  en pie. Añadir sigue siendo cosa de la tarjeta de Salud.

## Lo que hay que respetar al construirlo

- **El acento.** El violeta del giro entra con la reformulación de la §8, y
  `DESIGN.md` se edita en el mismo cambio. El aviso de pesada vieja **no**
  lleva acento: los bocetos de la conversación se lo pusieron y es un error.
- **Fijar la gráfica cuesta 280 px** de los 915 de un teléfono, no los 170
  que decía la primera versión de este documento. Decidir qué pasa en
  pantallas bajas o con el texto ampliado — dejarla irse es una salida
  válida, y puede que la buena.
- Las cuentas puras van en `lib/` con pruebas Jest; las pantallas no calculan.
- **`app/weights.tsx` se declara de solo lectura en su propio código** —el
  comentario del estado vacío se apoya en ello— y la §9 lo cambia a medias:
  gana edición y no alta. Ese comentario se reescribe con el cambio.
- `weightChange(rows, at)` en `lib/weights.ts` **ya acepta un índice** y
  devuelve `{ grams, since }`: se escribió general y solo se usa para la
  última pesada. El delta y el lapso de cualquier fila salen de ahí.
- `formatColumnDate` en `lib/dates.ts` da el formato de la columna (v0.30.6)
  **pero añade el año cuando no es el actual**, que con la cabecera pegajosa
  lo diría dos veces: hace falta una variante. La forma actual sigue siendo
  la correcta donde no hay cabeceras.
- `lifeStage` en `lib/age.ts` da cachorro / adolescente / adulto / senior.
  **No hace falta para la banda** —el silencio sale del propio dato— pero
  está ahí si se demuestra que hace falta.
- **No existe** columna de peso adulto en `pets`, y este diseño no la añade.
- `Screen` consume los insets y reserva hueco al final del scroll cuando hay
  acción flotante (`FLOATING_CLEARANCE`). Fijar la gráfica toca esa
  estructura.
- Una pesada por día como mucho: `lib/weights.ts` hace upsert sobre
  `(pet_id, measured_on)`.

## Lo que este documento no decide

- **Cuántas pesadas y en cuánto tiempo** hacen una banda, y cuántas confirman
  un giro. Es la pieza que decide si el marcador habla de más o de menos, y
  hay que afinarla contra el historial real de Loki, que es el único conjunto
  de datos verdadero que existe. Vive en `lib/` y se prueba con Jest.
- **Qué dice exactamente el texto del giro** más allá de «dejó de subir».
  Hacen falta al menos los casos contrarios —empezó a bajar, volvió a subir—
  y el documento no los redacta.
- **Desde cuándo una pesada es «vieja».** Depende del ritmo del propio
  historial más que de un número fijo: tres meses sin pesar es raro en una
  casa que pesa mensualmente y normal en una que pesa dos veces al año.
- **Qué hace el tramo encendido con «menos movimiento» activado.**
- Si el aviso de pesada vieja aparece también en la tarjeta de Salud o solo
  aquí. Este documento solo cubre la pantalla completa.
