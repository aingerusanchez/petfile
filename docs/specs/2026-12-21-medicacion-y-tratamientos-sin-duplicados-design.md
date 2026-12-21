# Medicación y tratamientos, sin duplicados — diseño

Estado: acordado el 21-12-2026, en conversación con el tutor. **No tiene
entrega propia**: lo que decide son requisitos para el plan de enfermedades
(`docs/specs/2026-10-16-illnesses-design.md`), que es lo siguiente que se
planifica.

## El porqué

El 04-12-2026 el tutor dio a Loki el Nexgard del mes y lo apuntó dos veces:
como Medicación en el diario («Desparasitación externa», nota «Nexgard») y como
antiparasitario en Salud. Dos filas para un hecho, y una de ellas se queda
vieja en cuanto se corrige la otra.

## Por dónde entra el duplicado

El arreglo del 16-10-2026 cerró un sentido: lo que se apunta en Salud se lee en
el diario (la sección TRATAMIENTOS del día y el anillo ámbar del calendario).
El otro sentido sigue abierto:

1. El tutor está en el diario y el botón flotante ofrece «Medicación» a un
   toque. Salud está a una pestaña y dos toques.
2. La fila que escribe es texto libre en `pet_events.details.what`. Nada
   calcula a partir de ella.
3. «Próximos tratamientos» solo mira `pet_treatments` (`pending`, en
   `lib/treatments.ts`), así que la desparasitación sigue pendiente y acaba en
   rojo.
4. La única forma de callarla es apuntarla también en Salud. Desde entonces el
   día muestra las dos, y el calendario no lo delata porque ambas son el mismo
   anillo.

El tutor lo confirmó con sus palabras: «fue error mío, la medicación en el FAB
de la home está más a mano». Si Medicación no hubiera estado en el botón,
habría ido a Salud.

## Lo que dicen los datos

Consulta del 18-12-2026 sobre `pet_events` (Medicación e Incidencia) y
`pet_treatments`. **No estaba filtrada por ficha**, y la base mezcla la ficha
real con otras (ver «Hallazgos de paso»), así que los recuentos son un techo y
no una cifra exacta.

- Cinco filas de Medicación en algo más de un año. Tres son la receta del
  15-12-2025 (Metrobactin, Fortiflora, Vetgastril), que la spec de enfermedades
  ya identificó como una enfermedad mal alojada. Las otras dos son el Nexgard
  (10-09-2026 y 04-12-2026).
- **Ninguna es una toma apuntada en el momento de darla.** Medicación no tiene
  un uso propio en los datos.
- La receta de giardias del 29-01-2026 no está en Medicación: está en la nota
  de una Incidencia, en Markdown, con su tratamiento. Es la forma que la spec
  de enfermedades le da al registro.
- **No hay duplicados dentro de una misma ficha en `pet_treatments`**
  (comprobado el 21-12-2026 agrupando por ficha, día, tipo y nombre: cero
  filas). Los pares que aparecían en la primera consulta eran dos fichas
  distintas con el mismo historial.

## Objetivos

- Que una desparasitación o una vacuna no pueda acabar apuntada en dos sitios.
- Que el dato siga leyéndose en las dos pantallas, como hoy.

## No-objetivos

- **Escribir tratamientos desde el diario.** «A treatment is read in the diary,
  marked as medication, and never written there» (PRODUCT.md, 16-10-2026) se
  queda como está. El tutor iría a Salud; no hace falta una segunda puerta.
- **Una hora en el tratamiento.** Para algo mensual no hace falta: lo que
  importa es verlo en la lista del día y comprobar en el calendario que hay al
  menos una marca ámbar al mes. Las dos cosas existen desde el 16-10-2026.
- **Impedir dos tratamientos iguales el mismo día.** No ha pasado nunca dentro
  de una ficha.
- **Enlazar una incidencia con un tratamiento.** El 14-10-2026 hay un Milbemax
  y un «Ha vomitado» que se citan el uno al otro en la nota. Son dos hechos, no
  un duplicado, y la spec de enfermedades ya dejó fuera enlazar registros.

## Anti-objetivo

Un tercer sitio donde apuntar lo mismo. Cualquier arreglo que añada una puerta
en vez de quitar una ha fallado aunque funcione.

## Enfoques

Tres, ninguno toca el modelo de datos.

|                                        | Qué se hace                                                                          | Qué cuesta                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **A. Esperar al plan de enfermedades** | Nada ahora. Esta spec deja escrito lo que ese plan tiene que hacer con Medicación.   | La puerta equivocada sigue abierta lo que tarde ese plan.                                                |
| **B. Señal con salida**                | La hoja de Medicación gana una línea que lleva a la hoja de tratamiento en Salud.    | Depende de leerla, y el fallo fue de costumbre, no de no saberlo. Se tira cuando Medicación desaparezca. |
| **C. Quitar Medicación del botón ya**  | Deja de ofrecerse al añadir; las filas que existen siguen leyéndose y corrigiéndose. | Adelanta una decisión que el 16-10-2026 ató a las enfermedades.                                          |

**Elegido: A**, por el tutor. Se recomendó C; el tutor prefiere no tocar
Medicación antes del plan que decide su final. Que A sea aceptable descansa en
que ese plan es lo siguiente: si se retrasa, B y C siguen sobre la mesa.

## Lo decidido

1. **Medicación desaparece del diario cuando se implementen las enfermedades.**
   Es lo que dice PRODUCT.md desde el 16-10-2026 y el tutor lo ratificó el
   18-12-2026. La spec de enfermedades dice otra cosa en su sección «Deferred»
   (que la puerta no puede cerrarse hasta que exista la lista diaria de tomas):
   **manda PRODUCT.md**, y el plan de enfermedades corrige esa sección.
2. **Hasta entonces no se cambia nada en la app.**
3. **Los duplicados que ya existen se borran a mano**, desde su día en el
   diario: la Medicación del 04-12-2026, y la del 10-09-2026 si está en la
   ficha real. El tutor ya prefirió eso a una migración que adivina.

## Requisitos para el plan de enfermedades

- **Medicación sale del botón flotante del diario** (`ORDER`, en
  `app/(tabs)/index.tsx`). El tipo sigue existiendo en `KINDS` y en la
  restricción de la tabla: las filas antiguas se siguen leyendo en su día,
  se abren, se corrigen y se borran.
- **El cuidador se queda sin puerta, y hay que decidirlo ahí.** Por `0009`, un
  cuidador (`sitter`) escribe en `pet_events` pero no en `pet_treatments`, y un
  familiar (`relative`) ni siquiera los lee. Con Medicación fuera del diario,
  quien cuida al perro un fin de semana no tiene dónde apuntar una toma. El
  tutor lo señaló el 18-12-2026 y pidió estudiarlo durante ese plan. Hoy
  ninguna pantalla concede roles, así que todavía no le pasa a nadie.
- **La pauta de una enfermedad sí quiere día y hora por toma**, a diferencia
  del tratamiento periódico. Lo dijo el tutor el 18-12-2026. Es un argumento
  más para la lista diaria de tomas que la spec de enfermedades aplazó; no la
  reabre.
- **PRODUCT.md se actualiza en ese mismo trabajo**: la entrada del 16-10-2026
  pierde su «stays for now» cuando Medicación salga.

## Entrega y modelo de datos

Ninguna entrega propia y ningún cambio en el modelo de datos. Todo lo que hay
que construir viaja dentro del plan de enfermedades.

## Hallazgos de paso

No son de esta spec; se anotan para que no haya que redescubrirlos.

- **Los tests e2e escriben en la misma base que los datos reales.** La primera
  consulta devolvió una Polivalente del 01-09-2026 creada el 18-12-2026 por una
  tercera cuenta: es la que siembra `e2e/sharing-policies.spec.ts`. Cualquier
  consulta sobre el uso real tiene que filtrar por ficha.
- **Puede haber dos fichas de Loki** (sin verificar). El 11-09-2026 dos cuentas
  apuntaron el mismo historial de tratamientos con diez minutos de diferencia.
  Una de ellas tiene una Rabia el 27-01-2026 que el tutor no ve en la app; la
  vacuna real fue el 29-01-2026.
- Dos filas están clasificadas como desparasitación interna siendo externas
  (Credelio el 17-11-2025, Nexgard el 01-02-2026), si pertenecen a la ficha
  real. Se corrigen a mano en Salud.
