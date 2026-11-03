import { STRIP_TARGET, visibleFaceCount } from "../strip";

describe("visibleFaceCount", () => {
  it("a 290 dp caben cinco", () => {
    expect(visibleFaceCount(290, 5)).toBe(5);
  });

  it("a 290 dp, seis no caben y se apilan", () => {
    expect(visibleFaceCount(290, 6)).toBe(0);
  });

  it("a 220 dp caben cuatro", () => {
    expect(visibleFaceCount(220, 4)).toBe(4);
  });

  it("a 220 dp, cinco se apilan", () => {
    expect(visibleFaceCount(220, 5)).toBe(0);
  });

  it("nunca devuelve más caras de las que hay", () => {
    expect(visibleFaceCount(600, 2)).toBe(2);
  });

  it("un ancho sin medir todavía no decide nada", () => {
    expect(visibleFaceCount(0, 3)).toBe(0);
  });

  // Cinco caras de 40 con cuatro huecos de 12 son 248 dp, y las áreas
  // pulsables de los extremos sobresalen 4 dp por cada lado: 256.
  it("un ajuste exacto de cinco caras devuelve cinco", () => {
    expect(visibleFaceCount(52 * 5 - 4, 5)).toBe(5);
    expect(STRIP_TARGET).toBe(48);
  });

  it("un dp más estrecho que el ajuste exacto apila", () => {
    expect(visibleFaceCount(52 * 5 - 4 - 1, 5)).toBe(0);
  });
});
