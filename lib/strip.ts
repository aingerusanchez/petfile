/** Lado del retrato en la franja, en dp. El área pulsable es TOUCH_TARGET. */
export const STRIP_FACE = 40;
/** Hueco entre dos caras sueltas, en dp. */
export const STRIP_GAP = 12;

/**
 * Cuántas caras caben sueltas en `width`. 0 significa que hay que apilar.
 * `width` es el ancho medido del contenedor, sin el engranaje.
 *
 * **Todas o ninguna, no un truncado.** Devuelve `total` cuando las `total`
 * caben y 0 cuando no: una franja que enseñase tres de seis caras sin decir
 * que faltan otras tres se leería como una casa de tres. Lo que no cabe se
 * apila, y la hoja de siempre es la que enseña la lista entera.
 *
 * Un `width` de 0 es un contenedor aún sin medir, no uno estrecho, y tampoco
 * decide nada: devuelve 0 igual que si no cupieran.
 */
export function visibleFaceCount(width: number, total: number): number {
  if (width <= 0 || total <= 0) return 0;
  const needed = STRIP_FACE * total + STRIP_GAP * (total - 1);
  return needed <= width ? total : 0;
}
