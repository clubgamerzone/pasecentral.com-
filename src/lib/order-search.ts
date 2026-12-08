import type { Row } from "./db";

// Only public ticket identifiers and identity data already authorized in state.
export function orderMatchesSearch(
  order: Row,
  query: string,
  tickets: Row[],
  people: Row[],
) {
  const term = query.trim().toLowerCase();
  return (
    !term ||
    [
      order.id,
      order.buyer_name,
      order.buyer_email,
      ...tickets
        .filter((t) => t.order_id === order.id)
        .flatMap((t) => [
          t.visible_number,
          t.security_serial,
          people.find((p) => p.id === t.owner_user_id)?.name,
          people.find((p) => p.id === t.owner_user_id)?.email,
        ]),
    ].some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(term),
    )
  );
}
