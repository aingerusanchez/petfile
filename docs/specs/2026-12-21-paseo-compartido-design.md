# El diálogo del paseo compartido — diseño

**Estado:** aprobado y construido en v0.35.0 (21-12-2026). Segunda de dos features encadenadas; usa el
nombre de `docs/specs/2026-12-18-quien-pasea-design.md`.

## Por qué

Un teléfono que lleva un rato abierto puede seguir ofreciendo «Empezar paseo»
cuando el otro tutor ya ha salido con Loki: el diario se relee al enfocar, al
volver y al tirar, pero no mientras está en la mesa. Pulsar hoy abre un segundo
paseo, y los minutos cuentan dos veces contra el objetivo. PRODUCT.md
(«Decided, Not Yet Built», 16-12-2026) ya decidió qué hacer: quien sale cierra
el paseo que el otro olvidó, escrito entero.

## Qué pasa al pulsar «Empezar paseo»

1. **Se relee el día antes de escribir nada.** Si esa lectura falla, se intenta
   empezar como hoy (sin conexión, falla con el mensaje de siempre).
2. **Se busca un paseo abierto** con la misma regla que la pantalla
   (`openWalkIn`), descontando las paradas de este teléfono que esperan en la
   cola sin conexión: **un paseo cuyo parar está en cola no está abierto**, que
   es exactamente el caso que rompió la `0014`.
3. Sin paseo abierto, empieza como hasta ahora.
4. Con uno, **se abre el diálogo** (una hoja, como el resto de la app):
   - «Ane está paseando a Loki desde las 12:35», o «Ya tienes un paseo en
     marcha desde las 12:35» si es tuyo, o «Loki ya está de paseo desde las
     12:35» si no hay nombre.
   - **«Terminarlo y salgo yo»**: cierra ese paseo con su duración completa
     (como poco un minuto; nunca se borra un paseo ajeno) y empieza el tuyo.
   - **«Déjalo»**: no escribe nada y recarga el día, que ya enseña ese paseo
     con su botón de parar.

   _Cambiado el 22-12-2026: los botones dicen «Parar y salir» (izquierda) y
   «Que siga» (derecha), en una fila._

## Los cuatro casos límite (requisitos, con su prueba)

1. **Un cuidador (`sitter`) no puede cerrar un paseo que no escribió** (`0009`).
   Peor que un rechazo: la base de datos **ignora sin error** un `update` que
   su RLS no deja ver, así que la app creería haberlo cerrado y abriría un
   segundo paseo. Por eso:
   - El diálogo pregunta el rol (`pet_role`) y, a un cuidador ante un paseo
     ajeno, **no le ofrece terminarlo**: «Solo quien lo empezó o un tutor puede
     terminarlo», y un solo botón, «Vale».
   - Y el cierre comprueba que ha cerrado algo: si el paseo sigue abierto
     después, es un rechazo, se dice y no se empieza nada.
2. **Un paseo apuntado a mano sin duración** (en la hoja, solo HASTA) se
   guarda con la hora de vuelta y sin longitud, y hoy se lee como en marcha.
   Desde ahora lleva **`details.ended = true`**, y `openWalkIn` lo excluye: ni
   la pantalla lo pinta en marcha ni el diálogo ofrece pararlo. Los anteriores
   a esta versión quedan ambiguos, y solo durante sus primeras 24 horas, que es
   cuando `openWalkIn` deja de tratarlos como vivos.
3. **Sin conexión al confirmar** (la lectura fue bien, «Sí» no): el cierre se
   **guarda en la cola** como cualquier parada, con la hora en que se pulsó, y
   el paseo nuevo no se intenta. El aviso dice las dos cosas: el paseo de Ane
   se cerrará cuando vuelva la conexión, y el tuyo, empiézalo entonces.
4. **Los dos confirmáis a la vez:** el cierre solo escribe si el paseo sigue
   abierto (`is duration_minutes null`), así que gana el primero. **Quien lo
   encuentra ya cerrado —o borrado— no ve error**: lo que quería ya es verdad,
   y empieza el suyo.

## Enfoques considerados

- **Releer al pulsar** (elegido). Una lectura más, solo al empezar, y nunca un
  diálogo sobre datos viejos.
- **Confiar en lo que hay en pantalla.** No resuelve nada: el problema es
  precisamente que la pantalla está vieja.
- **Un guardián en la base de datos.** Es la `0014`, retirada el 16-12-2026 y
  que no se vuelve a proponer (`supabase/AGENTS.md`).

Para el caso 2 se descartó obligar a rellenar DESDE cuando no hay duración:
cambia la hoja para todos por un caso que una marca resuelve sin pedir nada.

## Ampliación: terminar el paseo de otro (v0.36.0)

Con la pantalla al día, el botón sobre el paseo de otro no ofrece «Empezar»
sino «Terminar paseo», y un toque lo cortaba sin preguntar (visto el
21-12-2026 con Laura de paseo). Decidido ese día: **pregunta solo cuando el
paseo no es tuyo**. El mismo diálogo, con «Terminarlo» y «Déjalo»; tus
paseos se siguen parando con un toque. A un cuidador no se le ofrece
terminarlo, y si el cierre llega a la base de datos y esta lo ignora, se dice
y el paseo sigue en pantalla: es el hueco que tenía el cuidador al parar.

_Cambiado el 22-12-2026: los botones dicen «Parar» (izquierda) y «Que siga»
(derecha), en una fila._

Tras rebasar sobre v0.33.4, que parte en la medianoche el paseo que la
cruza: **el paseo de otro se cierra entero**, por las dos puertas. La mitad
de después sería una fila nueva, y una fila nueva es de quien la escribe
(«Paseo con Mikel» para un paseo que dio Ane), o quedaría suelta si la base
de datos rechaza el cierre. Los paseos propios se siguen partiendo.

## Fuera de esta rama

- Dos tutores que salen juntos, o un paseo con dos perros.
- La carrera de pulsar «Empezar» en el mismo segundo en dos teléfonos sin
  paseo abierto: sigue abierta a propósito (`supabase/AGENTS.md`).
