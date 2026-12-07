// Paid batches always snapshot a pricing phase; courtesy batches deliberately do not.
export function isCourtesyPreprint(batch: {
  pricing_phase_id?: unknown;
  unit_price_cop?: unknown;
  phase_name?: unknown;
}) {
  return (
    batch.pricing_phase_id === null &&
    batch.unit_price_cop === 0 &&
    batch.phase_name === "Cortesía"
  );
}
