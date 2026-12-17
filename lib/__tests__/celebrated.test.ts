import {
  confettiColour,
  confettiShape,
  type ConfettiShape,
} from "../celebrated";

jest.mock("@react-native-async-storage/async-storage", () => ({}));

const PIECES = 44;
const SILHOUETTES: ConfettiShape[] = ["bone", "paw", "biscuit", "ball"];
const fall = (palette: readonly string[]) =>
  Array.from({ length: PIECES }, (_, index) => ({
    shape: confettiShape(index),
    colour: confettiColour(index, palette),
  }));

describe("confettiColour", () => {
  it("uses both colours of a two-colour fall equally", () => {
    const aqua = fall(["aqua", "violet"]).filter(
      (piece) => piece.colour === "aqua",
    );
    expect(aqua).toHaveLength(PIECES / 2);
  });

  it("paints a single-colour fall in that colour", () => {
    expect(new Set(fall(["violet"]).map((piece) => piece.colour))).toEqual(
      new Set(["violet"]),
    );
  });
});

describe("confettiShape", () => {
  it("cuts a little under half the fall into silhouettes, and uses all four", () => {
    const shapes = fall(["aqua"]).map((piece) => piece.shape);
    const cut = shapes.filter((shape) => SILHOUETTES.includes(shape));
    expect(cut.length).toBeGreaterThanOrEqual(PIECES / 3);
    expect(cut.length).toBeLessThanOrEqual(PIECES / 2);
    expect(new Set(cut)).toEqual(new Set(SILHOUETTES));
  });

  it("gives every colour every shape, so a colour is not a kind of piece", () => {
    for (const palette of [
      ["aqua", "violet"],
      ["a", "b", "c", "d"],
    ]) {
      const pieces = fall(palette);
      for (const colour of palette) {
        const worn = new Set(
          pieces
            .filter((piece) => piece.colour === colour)
            .map((piece) => piece.shape),
        );
        expect(worn.size).toBe(6);
      }
    }
  });
});
