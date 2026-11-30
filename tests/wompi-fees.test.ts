import { describe, it, expect } from "vitest";
import { estimateWompiFeeCop } from "../src/lib/wompi-fees";
describe("estimacion Wompi con IVA sobre comision", () => {
  it.each([
    [0, 0],
    [1, 833],
    [10000, 1148],
    [20000, 1464],
    [30000, 1779],
    [45000, 2252],
    [100000, 3987],
  ])("importe %i -> comision %i COP", (amount, fee) =>
    expect(estimateWompiFeeCop(amount)).toBe(fee),
  );
  it("rechaza cantidades invalidas en vez de calcular importes imprecisos", () => {
    for (const amount of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() => estimateWompiFeeCop(amount)).toThrow("Invalid COP");
  });
  it("cargo fijo corresponde a transaccion: dos pagos cuestan mas que un solo pago conjunto", () =>
    expect(estimateWompiFeeCop(20000)).toBeLessThan(
      2 * estimateWompiFeeCop(10000),
    ));
});
