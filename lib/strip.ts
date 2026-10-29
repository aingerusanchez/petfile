/** Lado del retrato en la franja, en dp. */
export const STRIP_FACE = 40;
/** Hueco entre dos caras sueltas, en dp. */
export const STRIP_GAP = 12;

/**
 * Lado del área pulsable de cada cara, en dp. Es `TOUCH_TARGET` de
 * `components/ui/tokens.ts`, que `lib/` no importa; un test de `components/`
 * comprueba que siguen siendo el mismo número.
 */
export const STRIP_TARGET = 48;

/**
 * Cuántas caras caben sueltas en `width`. 0 significa que hay que apilar.
 * `width` es el ancho medido del contenedor, sin el engranaje, tal cual: la
 * función descuenta ella misma lo que el área pulsable sobresale del retrato
 * (`STRIP_TARGET - STRIP_FACE`, la mitad por cada lado), porque es lo que
 * decide un ajuste exacto y un ancho equivocado no lanza, solo se dibuja mal.
 *
 * **Todas o ninguna, no un truncado.** Devuelve `total` cuando las `total`
 * caben y 0 cuando no: una franja que enseñase tres de seis caras sin decir
 * que faltan otras tres se leería como una casa de tres. Lo que no cabe se
 * apila, y la hoja de siempre es la que enseña la lista entera.
 *
 * Un `width` de 0 o menos es un contenedor sin medir (o una pantalla oculta,
 * que mide 0), no uno estrecho: aquí devuelve 0 porque no hay nada que
 * enseñar, y quien llama no debe leer ese 0 como "apila".
 */
export function visibleFaceCount(width: number, total: number): number {
  if (width <= 0 || total <= 0) return 0;
  const needed = STRIP_FACE * total + STRIP_GAP * (total - 1);
  return needed <= width - (STRIP_TARGET - STRIP_FACE) ? total : 0;
}
