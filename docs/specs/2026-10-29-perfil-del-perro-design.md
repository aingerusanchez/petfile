# Perfil, con más de un perro en casa

Qué pone en la tercera pestaña ahora que la app atiende a varios, qué sale de
ella, y qué se deja escrito para la siguiente.

**Estado:** esta rama son **arreglos a múltiples mascotas**. Los accesos
compartidos son la feature siguiente; están especificados aquí (segunda
parte) porque se decidieron en la misma conversación y porque su sitio es
esta pantalla, no porque se construyan ahora.

**Enmienda un documento aprobado:** la spec de compartir
(`2026-10-26-compartir-la-ficha-design.md`), cuya §12 —el selector de
mascota, ya construido— aquí cambia de forma, y a la que esta sitúa la lista
de accesos y le añade el alias de la invitación. Las enmiendas están reunidas
en la §11 para que no se pierdan.

El tablero con todo dibujado a tamaño real de teléfono está en el artefacto
**Petfile — Tablero**, láminas `Perfil` y `Accesos`.

---

## 1. El diagnóstico, que es lo que ordena lo demás

El segundo perro no rompió Perfil por sí solo: lo dejó a la vista. La
pantalla presenta **tres objetos distintos como botones hermanos del mismo
peso** —la identidad del perro, la configuración de su salud, y los ajustes
del teléfono, que no son del perro— y un cuarto enlace, «Añadir otra
mascota», que no se percibe porque nada manda.

**Sacar los ajustes es la palanca, no un añadido.** En cuanto se van, la
pestaña puede ser del perro, el pie puede ser puertas, y la única cosa con
forma de botón que queda en la columna es la que edita la salud — que manda
sin tener que gritar.

El tutor lo pidió en estos términos: _«buscaba reorganizar toda esta
información para dejar los botones justos»_. Son tres movimientos, y cada uno
quita un botón de ancho completo.

---

## 2. Qué entra en esta rama

Cuatro cambios, todos en Perfil y en la barra, todos consecuencia de que haya
más de un perro:

1. **La franja de caras** (§3), que sustituye al conmutador y mata la
   duplicación del retrato.
2. **El lápiz del encabezado** (§4), que quita el botón de editar la ficha.
3. **El pie en filas** (§5), sin acento, con lo que hoy existe.
4. **La pestaña con cara, aro y nombre** (§6), que es lo que dice qué perro
   estás mirando desde cualquiera de las tres pestañas.
5. **«Cerrar sesión» se muda a Ajustes** (§7), que es la otra mitad de sacar
   los ajustes de la columna.

### 2.1 Por qué los accesos no entran

**No hay tabla de invitaciones.** `supabase/migrations/` llega hasta
`0006_events_weights_treatments.sql` y no tiene nada parecido: compartir la
ficha está especificado y sin construir. Una fila que navega a una pantalla
vacía es peor que no tenerla, así que **«Amigos de Loki» y «Tengo un código
de acceso» no se dibujan todavía**, aunque su sitio en el pie ya esté
decidido.

### 2.2 Dos candidatos que también son multi-mascota

Decididos en la misma conversación y **no incluidos aquí**, porque no se ha
dicho que entren. Son los dos únicos sitios donde el segundo perro cambia
algo fuera de Perfil:

- **El alta de mascota.** Hoy es idéntica al onboarding, con sus títulos de
  primera vez. La propuesta de títulos y avatares está acordada y sin
  escribir en ninguna spec.
- **«Copiar de…» en veterinarios.** El segundo perro va al mismo veterinario
  y hay que teclearlo entero otra vez. Se acordó un plan por fases.

Si alguno entra, se añade aquí como sección propia antes de planificar.

---

## 3. La franja de arriba: la casa, en caras

> **Enmendada el 29-10-2026 tras verla en el teléfono: la franja lleva solo
> a las _otras_ mascotas, con rótulo y sin aro. Ver §3.3.**

La primera fila de Perfil lleva **las caras de todas las mascotas de la casa
a 40 dp**, la activa con un aro de 2 dp en Aqua Glaciar, y el engranaje de
ajustes a la derecha. **Cambiar de perro es un toque** y la hoja de selección
deja de aparecer desde aquí.

Esto sustituye lo que se construyó en la §12: una fila de avatar + nombre +
chevron que abría una hoja. Puesta en la pantalla, esa fila **duplicaba el
retrato** — la cara a 40 dp con el nombre, y doce dp más abajo la misma cara
a 96 dp con el mismo nombre. La hoja no se tira: la necesita el
desbordamiento, abajo.

**Con una sola mascota la franja solo lleva el engranaje.** No hay nada que
cambiar, y una cara sola ahí sería la tercera vez que aparece la misma foto
en la misma pantalla.

### 3.1 Cuando no caben

**El umbral se calcula, no se fija.** A 390 dp hay **342** de contenido —
`PAGE_GUTTER` son 24 por lado—; el engranaje y su hueco se llevan **55** —sus
48 más un `gap-2`, que en el teléfono son 7 y no 8, porque el compilador
nativo resuelve 1rem como 14—, y quedan **287**. Una cara ocupa 40 con 12 de
separación y el área pulsable le sobresale 4 por lado, así que la cuenta que
hace `visibleFaceCount` es 248 de caras contra 279 de sitio: **caben cinco**,
y seis pedirían 300. A 320 dp quedan 209 útiles y **caben cuatro** —196
contra 209—, que es donde la quinta se cae. La regla es «las que quepan», que
además es una línea de layout en vez de una constante que envejece con el
primer teléfono distinto.

_(Las cifras redondas que llevaba este párrafo —350, 60, 290— eran de más:
se olvidaban de que el canalón son 24 y no 20, y le daban al hueco del
engranaje un número redondo que no tiene. Las conclusiones no se mueven, que
es lo único que se había comprobado en su día.)_

**Cuando no caben, se apilan**: las caras se solapan 15 dp, la última es una
píldora `+N` en Fjord Slate, **se quita el aro**, y las caras pasan a ser un
solo control con chevrón que abre la hoja de selección. Es la idea del tutor
y la razón de quitar el aro es suya también: la franja deja de responder
_cuál está activo_ y pasa a responder _aquí está la casa_. El perro activo se
sigue sabiendo — está a 96 dp justo debajo.

**El engranaje se queda fuera de ese control**, como en el estado normal: la
aritmética de arriba le resta sus 55 dp en los dos casos. Dicho porque la
frase «la franja entera» se puede leer literalmente, y entonces una casa con
seis perros **pierde la única ruta a Ajustes** — y con ella, al irse
`Cerrar sesión` allí, la única salida de la cuenta.

El nombre accesible de ese control dice las dos cosas: «Cambiar de mascota.
Seis en casa, ahora Loki».

### 3.2 Las caras son 40 dp y el suelo son 48

El retrato se dibuja a 40 para que quepan cinco, pero **el área pulsable es
48**, con el relleno repartido. No cambia cuántas caben, porque el paso ya es
52 — 40 de cara más 12 de hueco.

**El 48 está escrito dos veces y nadie mide la cara dibujada.** Una versión
anterior de este párrafo decía que «la suite lo comprueba» con el helper
`floor()` de `e2e/profile.spec.ts`, y es falso: ese helper solo lleva ids
`profile-*`, y esa spec siembra **una** mascota, con lo cual `PetSwitcher`
devuelve `null` y allí no se dibuja ni un `pet-face-*`. Lo que sí hay es el
número: `STRIP_TARGET` en `lib/strip.ts` —que `lib/` no pueda importar
`tokens.ts` es la razón de que esté repetido— y
`components/__tests__/strip-target.test.ts`, que falla si deja de ser
`TOUCH_TARGET`. Eso prueba que los dos 48 no se separan, no que la cara
pulsable mida 48 en pantalla. **El suelo de la cara sigue sin medirse en
ningún nivel**: medirlo pide una spec con dos mascotas —`e2e/pets.spec.ts`
las tiene— que le pase un `pet-face-*` a un `floor()`.

---

### 3.3 Enmienda: la franja lleva solo a las otras

Construida y puesta en el teléfono, la franja no quitó la duplicación: la
movió. El avatar del perro activo sale **tres veces** en la misma pantalla —
a 40 dp con su aro aquí, a 96 dp en el retrato 200 dp más abajo, y a 24 dp en
la pestaña, que es de la §6 y entró en la misma versión.

Lo llamativo es que esta spec ya lo había visto. El último párrafo de la §3
dice que con una sola mascota «una cara sola ahí sería la tercera vez que
aparece la misma foto en la misma pantalla» — y da eso por razón para no
dibujar la franja. Lo que no hizo fue aplicar el mismo argumento con dos
perros, donde la foto de más sigue siendo exactamente la misma foto de más.

**La franja pasa a llevar solo a las demás**, sin aro y sin atenuar, bajo el
rótulo **«Otras mascotas»**. Tres consecuencias:

- **El rótulo no es decoración.** Una cara suelta sin nada que la nombre no se
  lee como un conmutador. Y convierte lo único raro de esta franja en su
  definición: al tocar una cara, el grupo se recompone, porque el grupo está
  definido respecto a quien está en pantalla. Sin el rótulo eso es un salto;
  con él es lo que la palabra «otras» promete.
- **Las caras dejan de ser `radio` y pasan a `button`.** Aquí ya no hay nada
  seleccionado. La hoja, que sí lista a todas, conserva el dialecto de
  radiogroup.
- **La aritmética de la §3.1 pierde una cara.** Donde decía _n_ retratos, son
  _n−1_. El umbral para dibujar algo no cambia: no hay «otras» con una sola
  mascota, igual que antes no había nada que cambiar.

Queda pendiente, propuesto por el tutor y no construido aquí: **una transición
compartida** entre la cara que se toca y el retrato grande, con el perro
saliente encogiéndose hasta el hueco que la entrante deja. Reanimated 4.5.1 la
soporta (`SharedTransition`, `SharedTransitionBoundary`); no se ve en web, así
que se verifica grabando el teléfono.

## 4. El encabezado: el lápiz

**«Editar datos de Loki» deja de ser un botón de ancho completo y pasa a ser
un lápiz de 48 dp a la derecha del encabezado**, junto al retrato de 96 dp,
el nombre, la raza y la edad.

Gana dos cosas. La obvia es un botón menos. La que no se ve en una lista de
cambios es que **raza y edad dejan de ocupar el ancho entero**: con el lápiz
al lado, el bloque de texto queda en **unos 163 dp**, que es lo que esas dos
líneas necesitan. (Este documento dijo 184, contando el `gap-5` del
encabezado como 20: en el teléfono son 17,5, porque el compilador nativo
resuelve 1rem como 14, y los dos huecos se llevan 35 de los 342 que hay
entre canalones, menos 96 de retrato y 48 de lápiz. Son **21 dp menos de los
que esta sección razonó**, y justo en lo que la §4.2 manda medir en un
teléfono.) El nombre se corta con puntos suspensivos ahí, que es donde tiene
sentido cortarlo.

**El lápiz va solo, sin palabra, y eso contradice una regla escrita.**
`Button.tsx` lleva escrito que un icono no es una explicación. Se acepta por
dos razones: el encabezado de una ficha es uno de los pocos sitios donde el
lápiz se lee sin haberlo aprendido, y el nombre accesible lo dice entero —
`Editar la ficha de Loki`. **Decisión del tutor, tomada mirando el teléfono a
tamaño real.** Si al usarlo no se encuentra, la salida es ponerle la palabra
al lado, **no** volver al botón de ancho completo.

El lápiz va en Aqua Glaciar, que es el color de lo que la app dice en color.
Es el cuarto Aqua de la pantalla y el único discutible; los otros tres —el
aro de la activa, el título de la sección, la pestaña— dicen cada uno algo
distinto.

### 4.1 Con el formulario abierto, el lápiz lo cierra

Hoy el botón **es** la puerta y desaparece mientras la sección está abierta,
porque el formulario lo sustituye. El lápiz vive en un encabezado que se
queda en pantalla en los dos estados, así que hay que decir qué hace
entonces: **cierra el formulario**, igual que «Cancelar». Ni se oculta —el
encabezado daría un salto— ni se queda inerte, que es un control de 48 dp
que no hace nada.

### 4.2 Qué más hay en esos 163 dp

El bloque de texto del encabezado no son solo la raza y la edad: lleva
también el glifo de sexo, la línea de cuenta atrás del cumpleaños, **la
tarta, que es un `Pressable` de 48 dp**, y el enlace «Completa su ficha»
cuando faltan datos. Con el lápiz al lado quedan dos controles de 48 dp en
una columna de 163.

**«Completa su ficha» se queda**, aunque abra el mismo formulario que el
lápiz. No son dos puertas a la misma habitación en el sentido malo: una es la
puerta y la otra es un aviso de que falta algo, y solo aparece cuando falta.
Desaparece sola en cuanto la ficha esté completa.

**Lo apretado se mide en el teléfono, no se dibuja antes.** Decisión del
tutor, y es la correcta: el tablero tendría que adivinar la foto, el nombre y
el día del cumpleaños, y lo que decide esto es el peor caso real, no uno
inventado. Se construye tal como está especificado y se comprueba con el
caso completo —ficha incompleta **y** cumpleaños cerca **y** nombre largo—
con captura del dispositivo.

**Y lleva la salida escrita, para que medir no bloquee a nadie:** si no cabe,
**el lápiz sube a la esquina superior derecha del encabezado** en vez de ir
centrado verticalmente, y la tarta se queda donde está, al final de su línea.
Quedan en esquinas opuestas en vez de uno al lado del otro, y no se pierde
nada. Lo que no se hace es devolver el botón de ancho completo.

---

## 5. El pie: filas en dos pesos, y ningún acento

Debajo del bloque de salud y actividad van los destinos que no son la ficha.
**Son rutas, no acciones** —abren otra pantalla— y una ruta se dibuja como
fila con galón. En cuanto son filas, el acento sobra: lo que dice «esto se
pulsa» es el galón.

**En esta rama el pie es una fila:**

| Fila                    | Peso           | Por qué                              |
| ----------------------- | -------------- | ------------------------------------ |
| **Añadir otra mascota** | Frost Grey 500 | Rara: la mayoría no la pulsará nunca |

**Y así queda cuando lleguen los accesos**, para que el orden no se decida
dos veces:

| Fila                              | Peso                              | Por qué                                 |
| --------------------------------- | --------------------------------- | --------------------------------------- |
| **Amigos de Loki** · `Tú y 2 más` | Snow White 600, dato en Mist Grey | Navegación, y es del perro              |
| _regla_                           |                                   | Arriba el perro, abajo la cuenta        |
| **Añadir otra mascota**           | Frost Grey 500                    | Rara: la mayoría no la pulsará nunca    |
| **Tengo un código de acceso**     | Frost Grey 500                    | Igual de rara, y hermana de la anterior |

Las dos de la cuenta son hermanas sin jerarquía entre ellas, que es lo que
pide la §6.3 de compartir. El recuento dirá **«Tú y 2 más»**, no «3
personas», para no repetir la palabra que ya está en la etiqueta; con una
sola, «Solo tú».

### 5.1 «Borrar esta ficha» no baja al pie

**Una versión anterior de este documento la ponía aquí y decía «ya es así
hoy». Era falso**, y el revisor lo cazó. Hoy el borrado vive **dentro del
formulario de edición** (`app/(tabs)/profile.tsx:813`), detrás de la puerta,
con su razón escrita al lado: _«the action that ends the file should not be
reachable from a screen someone opened to look at their dog»_. Lo que sí es
así hoy es la regla fina y el rojo, que es a lo que apuntaba la frase.

**Se queda donde está.** Sacar la única acción irreversible de la app a la
pantalla en reposo sería revertir una decisión documentada, y esta rama no
tiene ningún motivo para hacerlo: lo que quita botones del reposo es el
lápiz, no mover el borrado. La puerta cambia de forma, lo que hay detrás no
se toca.

**Esto es lo que el tutor señaló**, y el error no era el color: Aqua es
correcto para un enlace, lo dice DESIGN.md. Era la forma. Con los Aqua que se
van de la pantalla, los que quedan vuelven a significar algo.

---

## 6. La pestaña lleva su cara, su aro y su nombre

El icono de la tercera pestaña pasa de ser una huella teñida a ser **el
retrato del perro a 24 dp**, con un aro de 2 dp en Aqua cuando está activa y
atenuado cuando no, y **el nombre del perro como etiqueta** en lugar de
«Perfil». También con una sola mascota: no cuesta nada y es la suya.

**Es el arreglo multi-mascota que no está en Perfil.** El tutor lo dijo así:
_«cuando tienes un perro seleccionado, no sabes cuál es a no ser que te
encuentres en el propio perfil»_. La barra está en las tres pestañas, así que
la respuesta viaja con el tutor a Diario y a Salud sin ocupar nada en ellas.

**La objeción registrada en la §12 no se sostiene.** Decía que la huella se
queda porque `tabBarIcon` recibe un color del navegador y una foto no se
tiñe. El icono puede ser cualquier componente e ignorar ese color, y el aro
se pinta desde `focused`. **La objeción real era el tamaño**, y está medida:
la foto de Loki recortada a los 78 píxeles reales que son 24 dp en este
teléfono (520 dpi) se lee sin esfuerzo.

**Pendiente de confirmar en el dispositivo** con un perro oscuro y con una
foto donde el animal sea pequeño en el encuadre. Si no se lee, la salida es
la huella con el nombre — la etiqueta se queda en cualquier caso, porque es
la otra mitad de la respuesta y es la que funciona para quien no ve la foto.

### 6.1 Lo que se oye, y lo que pasa cuando no hay nombre

**La etiqueta dice el perro; el nombre accesible tiene que decir también el
destino.** Un lector que recorre la barra oiría «Diario, Salud, Loki», y
nada dice que la tercera sea su ficha. `tabBarAccessibilityLabel` existe
justo para esto: **«Loki, su ficha»**.

- **Nombre largo.** El campo admite 40 caracteres y la pestaña es un tercio
  de 390 dp. Se elide, como cualquier etiqueta del navegador; el nombre
  accesible lo lleva entero.
- **Arranque en frío.** La etiqueta **no puede empezar diciendo «Perfil» y
  cambiar a «Loki»** medio segundo después, en el único elemento que está
  siempre en pantalla y en cada apertura de la app. `lib/pet.tsx` ya persiste
  el id en `AsyncStorage`; persiste también **el nombre** junto a él, y la
  barra es correcta desde el primer fotograma.
- **Sin mascota.** La ventana entre borrar la última ficha y aterrizar en el
  onboarding: huella y «Perfil», como hoy.
- **La suite.** Cuatro navegaciones de e2e buscan
  `getByRole("tab", { name: /Perfil/ })` — `e2e/pets.spec.ts:83`, `233`, `348`
  y alguna más. Pasan a buscar el nombre de la mascota, y es un cambio
  mecánico que hay que planificar, no descubrir.

### 6.2 De dónde salen el nombre y la cara

**Esto es lo caro de la §6, y no es la API del navegador.** `tabBarIcon`
recibe `{ focused, color, size }` y es libre de ignorar `color`;
`tabBarLabel` acepta una cadena. Lo caro es que `app/(tabs)/_layout.tsx` hoy
solo conoce `useAuth()`, y **`useActivePet()` guarda un id, nunca una fila**
— `lib/pet.tsx` dice expresamente que no pregunta a la base de datos. Cada
pantalla resuelve la suya: `index.tsx` y `health.tsx` con `getMyPet`,
`profile.tsx` con `listMyPets`.

**La decisión: `ActivePetProvider` pasa a tener también la fila resuelta** —
nombre y URL firmada de la foto— y un `refresh()`. El layout la consume. Es
aditivo: **las tres pantallas se quedan como están** y siguen resolviendo lo
suyo, porque rebasarlas tocaría la maquinaria de «¿de quién son estas filas?»
de `health.tsx` y de `index.tsx`, que no es el trabajo de esta rama.

Lo descartado y por qué: **una lectura suelta dentro de `_layout.tsx`** es un
diff más pequeño y nada la invalida — renombras al perro en Perfil y la
pestaña bajo tu pulgar sigue diciendo el nombre viejo, cambias la foto y
sigue la cara vieja, **en la misma pantalla donde acabas de editarlo**. Quien
muta llama a `refresh()`: el guardado de la ficha, el cambio de foto, y
`confirmDelete`, que ya mueve el pet activo al superviviente.

### 6.3 La firma caduca en una hora y la barra vive toda la sesión

`SIGNED_URL_TTL_SECONDS` es 3600 en `lib/photos.ts`, y **nada en el repo
vuelve a firmar**. Las pestañas se quedan montadas toda la sesión, así que
tal como estaba especificado **el icono se convierte en una letra gris una
hora después de abrir la app, en todas las pantallas, hasta reiniciarla** —
que es exactamente el alcance que la §6 compra. `Avatar` responde a un 403
cayendo a la inicial y recordando la URL muerta, así que ni siquiera se
reintenta. Perfil tiene hoy el mismo fallo latente, pero es una pantalla y
vuelve a firmar en cada `setAttempt`.

**El proveedor de la §6.2 es el dueño de la firma y la renueva al volver al
primer plano**, con el patrón de `AppState` que `app/(tabs)/index.tsx` ya
usa para la fecha. **No se alarga el TTL**: la hora corta es el motivo de que
el _bucket_ sea privado, y estirarla para arreglar un problema de ciclo de
vida cambia la postura de seguridad para ahorrar un listener.

---

## 7. Ajustes recibe la cuenta

**Ajustes no es una pantalla nueva.** `app/settings.tsx` existe, tiene sus
formatos de hora y duración, su sección «Más adelante» y la versión al pie
con sus cinco toques. Lo que cambia es **por dónde se entra** —el engranaje
de la franja, en vez de un botón de ancho completo en el pie de Perfil— y
**qué recibe**.

**Recibe «Cerrar sesión».** Hoy está al pie de Perfil, y el comentario que lo
acompaña explica por qué estaba bien: _«es la única salida que se queda en la
página, y ése es el punto»_. **Deja de ser cierto en cuanto Perfil es la
ficha del perro.** Salir es de la persona que sostiene el teléfono, igual que
el formato de la hora, así que se va con el engranaje y aterriza en la
pantalla donde ya vive todo lo que es de la persona — sin inventar una
sección de la nada.

Va en un grupo **«Tu cuenta» al final, debajo de todo y encima de la
versión**, que es donde esta app pone siempre la salida. **El botón no
cambia**: sigue siendo `secondary`, que es lo que DESIGN.md reserva
literalmente para «una alternativa de verdad: reintentar, cerrar sesión», y
sigue sin rojo, porque salir es rutinario y reversible.

**La línea de intro se parte en dos.** Hoy dice «Estos ajustes se aplican a
este dispositivo, no a tu cuenta», y hablaba de los formatos. Con la cuenta
dentro de la pantalla, esa frase **baja al grupo Formatos**, que es de lo que
hablaba; arriba queda una que cubre las dos cosas.

**Encima del botón va con qué cuenta has entrado**, nombre y correo. Lo
propuse porque es la pregunta que se hace justo antes de pulsar salir, pero
la razón del tutor es mejor y es la que vale: **la app está diseñada entera
alrededor de la mascota activa y en ningún sitio dice de quién es la cuenta.**
Ajustes es la única pantalla que habla de la persona, así que es el único
sitio donde esa respuesta puede estar. Sale gratis: el perfil propio es el
único legible, y `useAuth()` ya tiene el correo.

**Lo que arrastra:** la e2e que hoy cierra sesión desde Perfil pasa por el
engranaje. El `backTo="Perfil"` del `ScreenHeader` se queda bien — se entra
desde ahí y se vuelve ahí.

---

## 8. Lo que esta rama no toca

- **El escaparate de salud y actividad.** El tutor lo dio por bueno: _«me
  gusta que se vea parte de los detalles sin pulsar nada»_. Su botón de
  editar se queda como botón, porque es el único de la pantalla y por eso
  manda.
- **Dónde vive el borrado** (§5.1), ni lo que hay detrás de la puerta de
  edición: cambia la puerta, no la habitación.
- **Cómo resuelven su mascota las otras dos pestañas** (§6.2). El proveedor
  crece; sus consumidores actuales no se tocan.
- **La hoja de selección de mascota**, que se conserva tal cual para el
  desbordamiento.
- **«Un paseo, varios perros»**, que tiene spec propia pendiente.
- **Los dos candidatos de la §2.2**, mientras no se decida que entran.

---

# Segunda parte — para la feature siguiente

Lo que sigue **no se construye en esta rama**. Está aquí porque se decidió en
la misma conversación, porque su sitio es esta pantalla, y porque una de sus
decisiones —el alias— borra una migración que la spec de compartir daba por
necesaria.

---

## 9. Amigos de Loki

La lista de quién tiene acceso a esta mascota. La spec de compartir la da por
supuesta —«retirar el acceso desde la lista, que ahora se puede»— y nunca
dice dónde vive.

**Vive en la ficha del perro, no en los ajustes, porque el acceso es por
mascota.** Julen cuida de Loki el fin de semana y no tiene nada que ver con
Alai; una lista en los ajustes del teléfono tendría que preguntar «¿de cuál?»
antes de enseñar nada.

**Se llama «Amigos de Loki»**, y las cuatro descartadas valen más escritas
que la elegida:

- **«Quién tiene acceso»** — el registro de un panel de administración, en
  una app que dice «¡Vamos, Loki!».
- **«Quién puede ver a Loki»** — exacto para el familiar y **falso para el
  cuidador**, que escribe en el diario, y para el tutor, que edita la salud.
  En una pantalla de accesos, quedarse corto sobre lo que ya has concedido es
  el error caro de los dos.
- **«Quién cuida de Loki»** y **«Responsables de Loki»** — falsas para el
  familiar, que solo mira y no responde de nada. Y `Responsable` es además la
  palabra que la propia spec de compartir deja escrita como descartada para
  el primer rol, así que volvería a entrar por la puerta de al lado.
- **«La gente de Loki»** — cierta para los cuatro, pero demasiado suelta para
  una pantalla donde se retira un acceso.

**«Amigos de Loki» pasa la prueba que la spec usa para elegir las palabras**
—_Julen es amigo de Loki_— es cierta para los cuatro roles, y no contradice
el argumento de la §2 de compartir: nadie es administrador de un perro.

**Y tiene una salida escrita de antemano, que es lo que la hace segura.** Si
algún día hay una sección de amigos **de verdad** —otros perros—, esa se
queda con la palabra y esta pasa a **«Personas de Loki»**, que es igual de
cierta y no colisiona. Hoy no existe y no está contemplada, así que no se
gasta la palabra buena por adelantado: el cambio sería una cadena, su
aserción de e2e y una línea de changelog. Lo que no se hace es tener las dos
con el mismo nombre, ni resolverlo entonces con un apellido («Amigos ·
personas»).

### 9.1 Qué tiene dentro

Dos clases de fila, como pide la spec: **personas** e **invitaciones**. Una
persona lleva su inicial o su cara, su nombre, y `Rol · caducidad` debajo;
quien abrió la ficha lleva además la llave, explicada con una línea para toda
la lista. Una invitación lleva su nombre **y su código al lado**, porque el
código es lo que se copia, y su estado: sin reclamar con las horas que le
quedan, o caducada sin usarse, que **se queda visible** con «Volver a
invitar».

Dos hojas salen de ella: **invitar** (§10) y **una persona**, donde se
renombra, se cambia el rol, se prorroga y se retira. Prorrogar y subir de rol
son la misma operación, que es lo que evita un segundo mecanismo.

### 9.2 Criterio mío, no de la spec

**Quien no reparte ve la misma lista sin mando**: filas sin galón, sin
«Invitar» y sin la sección de invitaciones. Saber con quién se comparte el
perro no es un privilegio del que abrió la ficha; repartir, sí. La spec no lo
dice. Si se prefiere esconderla entera, es una condición.

---

## 10. El alias, y la migración que quita

**Hoy esta lista no tendría filas.** `0001_initial_schema.sql:62` define
`profiles are self-readable … using (id = auth.uid())`: solo se puede leer el
perfil propio, así que ni los nombres ni las caras de los demás llegan. La
salida obvia era ampliar esa política a «quien comparte perro contigo».

**La salida que se toma es otra, y es del tutor: el nombre lo escribe quien
invita.** Un `alias` en la fila de la invitación y, al reclamarse, en la fila
de `pet_owners` — la misma fila que ya lleva el rol y que ya es legible por
quien comparte el perro. **No hace falta leer el perfil de nadie.**

Gana tres cosas:

- **Una migración menos**, y justo en la tabla donde un `using` mal escrito
  cruza cuentas. La propia spec de compartir avisaba de ese riesgo al
  dimensionar las políticas.
- **Mejor nombre.** El de una cuenta de Google es lo que esa persona puso
  ahí: «mikel p.», «Usuario», su nombre del trabajo. «Julen» lo escribe quien
  sabe a quién se lo está dando.
- **Una invitación pendiente deja de ser un código anónimo.** Era un defecto
  que la lista ya tenía: dos pendientes eran indistinguibles.

Y cuesta tres:

- **Un campo obligatorio** en una hoja que iban a ser dos decisiones. Va
  **primero**, porque «¿para quién es esto?» se piensa antes que el rol.
- **La persona se ve nombrada por otro y no puede cambiarlo**; quien reparte,
  sí. Por eso la etiqueta del campo es **«Cómo aparecerá en la lista»** y no
  «Apodo», con la línea debajo: _lo verá todo el que vea esta lista, no solo
  tú_. Quien escriba «el vecino pesado» tiene que saberlo en el momento de
  escribirlo.
- **Dos alias pueden repetirse.** Sin restricción de unicidad: dos «Mamá» son
  raros, y la fila lleva rol y fecha para distinguirlas.

**Tiene que poder corregirse** en la hoja de la persona, o una errata al
invitar es para siempre. Renombrar entra en la misma operación que prorrogar
y cambiar de rol, así que no es un mecanismo nuevo.

**Sin foto, la inicial del alias** — que es lo que `Avatar.tsx` ya hace
cuando un perro no tiene retrato. La fila propia sí lleva cara, porque el
perfil propio sí es legible; es una asimetría y es correcta, porque es la
única fila que quien mira puede verificar.

---

## 11. Enmiendas a la spec de compartir la ficha

Para quien construya `2026-10-26-compartir-la-ficha-design.md`. La séptima es
la única que afecta a **esta** rama; las otras seis son para la suya.

1. **La lista de accesos vive en la ficha del perro**, como ruta desde
   Perfil, bajo el bloque de salud. No en los ajustes. (§9)
2. **Se llama «Amigos de Loki»**, y su fila en Perfil lleva el recuento —«Tú
   y 2 más»— para no tener que entrar a saberlo. (§9)
3. **La invitación lleva un alias obligatorio**, que viaja a `pet_owners` al
   reclamarse y es editable después. (§10)
4. **La política de `profiles` no se amplía.** El bloqueo que la pedía
   desaparece con el alias. (§10)
5. **La hoja de invitar tiene tres decisiones, no dos**: alias, rol,
   caducidad, en ese orden. (§10)
6. **«Volver a invitar» conserva también el alias**, además del rol y la
   caducidad.
7. **La §12 queda sustituida en su forma**: el selector no es una fila con
   chevron sino la franja de caras de la §3. La hoja que se construyó se
   conserva para el desbordamiento. **Esto pasa en esta rama.**

---

## 12. Notas para quien construye

- **Los colores salen de `global.css` y de `tokens.ts`.** Los nombres de
  DESIGN.md:179 resuelven así: Snow White = `text-primary`, Frost Grey =
  `text-secondary`, Mist Grey = `text-tertiary`, Slate Mist = `text-muted`,
  Fjord Slate = `surface`. **El 500 y el 600 son pesos de letra, no tonos.**
  El aro es `accent`; la píldora `+N` es `surface` con texto
  `text-secondary`; las filas del pie son `text-primary` 600 y
  `text-secondary` 500; el galón es `text-muted`.
- **El lápiz y el engranaje son 48 dp**, desde `TOUCH_TARGET`, no desde
  `min-h-12` — esa clase es 3rem y el compilador nativo resuelve 1rem como
  14, así que sujeta a 42.
- **Ningún `Pressable` toma un `style` de función.** Nativo descarta la
  llamada entera cuando también hay `className`, y el navegador no: los
  números van en un objeto plano y la pulsación en `active:opacity-70`.
- **La franja y el encabezado no consumen insets.** Los consumen `Screen` y
  `Sheet`, y solo ellos.
- **La pestaña con foto hay que verla en el teléfono**, con captura (`adb
exec-out screencap -p`), no en el navegador.
