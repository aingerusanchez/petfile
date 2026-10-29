import { isPhotoUrlStale, PHOTO_URL_REFRESH_MARGIN_MS } from "../photos";

// Written out rather than imported: the TTL is deliberately not exported, so
// that nobody reaches for it to stretch it. If it ever changes, these cases
// say so.
const TTL = 60 * 60 * 1000;

describe("isPhotoUrlStale", () => {
  it("recién firmada no está caducada", () => {
    expect(isPhotoUrlStale(1_000, 1_000)).toBe(false);
  });

  it("a media hora aguanta", () => {
    expect(isPhotoUrlStale(0, TTL / 2)).toBe(false);
  });

  it("justo en el borde del margen todavía aguanta", () => {
    expect(isPhotoUrlStale(0, TTL - PHOTO_URL_REFRESH_MARGIN_MS)).toBe(false);
  });

  it("dentro del margen ya cuenta como caducada", () => {
    expect(isPhotoUrlStale(0, TTL - PHOTO_URL_REFRESH_MARGIN_MS + 1)).toBe(
      true,
    );
  });

  it("pasada la hora, caducada", () => {
    expect(isPhotoUrlStale(0, TTL + 1)).toBe(true);
  });

  it("un reloj que va hacia atrás no la da por buena para siempre", () => {
    expect(isPhotoUrlStale(TTL * 2, 0)).toBe(true);
  });

  it("una firma que falló (instante 0) se reintenta siempre", () => {
    expect(isPhotoUrlStale(0, Date.now())).toBe(true);
  });
});
