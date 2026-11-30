// Standard advanced aggregator rate, not a reconciliation of the merchant settlement.
// IVA applies to the commission (percentage + fixed fee), never to the whole sale.
export const WOMPI_ESTIMATE_RATE = {
  percent_basis_points: 265,
  fixed_cop: 700,
  vat_percent: 19,
} as const;
export function estimateWompiFeeCop(amountCop: number): number {
  if (!Number.isSafeInteger(amountCop) || amountCop < 0)
    throw new Error("Invalid COP amount");
  if (amountCop === 0) return 0;
  const commissionTimes10000 = BigInt(amountCop) * 265n + 700n * 10000n;
  // Round the complete fee, including IVA, once per transaction to the nearest COP.
  return Number((commissionTimes10000 * 119n + 500000n) / 1000000n);
}
