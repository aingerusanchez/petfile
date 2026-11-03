import { defaultWorkers } from "../accounts";

/**
 * El número de workers por defecto, que lo deciden tres techos.
 *
 * Se prueba aquí porque un número equivocado no lanza: o reintroduce la
 * carrera entre cuentas, o satura la máquina y lo cobra en otro sitio —
 * medido, una pasada de cada tres a cuatro workers, en tests distintos cada
 * vez.
 */
describe("defaultWorkers", () => {
  it("stops at the count the suite is known to survive", () => {
    // Esta máquina: 4 cuentas y 12 procesadores dan para 4, y cuatro perdían
    // una pasada de cada tres. El techo medido manda.
    expect(defaultWorkers(4, 12)).toBe(2);
    expect(defaultWorkers(8, 64)).toBe(2);
  });

  it("takes the accounts when they are the lower ceiling", () => {
    expect(defaultWorkers(1, 12)).toBe(1);
  });

  it("takes the machine when it is the lower ceiling", () => {
    // Dos hilos dan para uno; uno y cero no dan para ninguno, y aun así
    // tiene que correr. Es la diferencia entre una suite en serie que pasa y
    // una configuración que se niega a arrancar.
    expect(defaultWorkers(4, 2)).toBe(1);
    expect(defaultWorkers(4, 1)).toBe(1);
    expect(defaultWorkers(4, 0)).toBe(1);
    // Cuatro hilos sí dan para los dos establecidos.
    expect(defaultWorkers(4, 4)).toBe(2);
  });

  it("still asks for a worker when no account is configured", () => {
    // `configuredAccounts()` devuelve 0 en un checkout sin credenciales. La
    // suite falla luego, al firmar, con un mensaje que nombra la cuenta y la
    // variable — no aquí, con un cero que Playwright rechazaría sin explicar
    // nada.
    expect(defaultWorkers(0, 12)).toBe(1);
  });
});
