import { defaultWorkers } from "../accounts";

/**
 * El número de workers por defecto, que lo deciden dos techos.
 *
 * Se prueba aquí porque un número equivocado no lanza: o reintroduce la
 * carrera entre cuentas, o satura una máquina pequeña y lo paga en los 17
 * tests que miden fotogramas, que fallan de forma intermitente y en sitios
 * sin relación con la causa.
 */
describe("defaultWorkers", () => {
  it("takes the accounts when they are the lower ceiling", () => {
    // Esta máquina: 12 procesadores lógicos dan para 6, pero solo hay 4
    // cuentas.
    expect(defaultWorkers(4, 12)).toBe(4);
  });

  it("takes the machine when it is the lower ceiling", () => {
    // Un runner de CI de 4 hilos con las mismas 4 cuentas.
    expect(defaultWorkers(4, 4)).toBe(2);
  });

  it("runs in series on a runner too small to share", () => {
    // Dos hilos dan para uno; uno y cero no dan para ninguno, y aun así
    // tiene que correr. Es la diferencia entre una suite en serie que pasa
    // y una configuración que se niega a arrancar.
    expect(defaultWorkers(4, 2)).toBe(1);
    expect(defaultWorkers(4, 1)).toBe(1);
    expect(defaultWorkers(4, 0)).toBe(1);
  });

  it("never exceeds one account per worker, whatever the box", () => {
    // El techo que protege los datos no cede ante una máquina grande.
    expect(defaultWorkers(1, 64)).toBe(1);
    expect(defaultWorkers(2, 64)).toBe(2);
  });

  it("still asks for a worker when no account is configured", () => {
    // `configuredAccounts()` devuelve 0 en un checkout sin credenciales. La
    // suite falla luego, al firmar, con un mensaje que nombra la variable —
    // no aquí, con un cero que Playwright rechazaría sin explicar nada.
    expect(defaultWorkers(0, 12)).toBe(1);
  });
});
