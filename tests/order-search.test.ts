import { expect, it } from "vitest";
import { orderMatchesSearch } from "../src/lib/order-search";
const order = {
  id: "order-demo-123",
  buyer_name: "Cliente Ficticio",
  buyer_email: "buyer@example.test",
};
const tickets = [
  {
    order_id: order.id,
    visible_number: "PC-DEMO-000145",
    security_serial: "SERIAL-DEMO-7",
    owner_user_id: "holder",
    credential: "SECRET-NOT-SEARCHABLE",
  },
  {
    order_id: "other-order",
    visible_number: "OTRO-EVENTO",
    security_serial: "OTHER-SERIAL",
  },
];
const people = [
  { id: "holder", name: "Titular Actual", email: "holder@example.test" },
];
it("busca parcialmente por comprador, correo, orden, boleta, serial y titular conservando mayúsculas y espacios", () => {
  for (const query of [
    "",
    " cliente ficticio ",
    "BUYER@",
    "DEMO-123",
    "000145",
    "serial-demo",
    "titular actual",
    "HOLDER@EXAMPLE.TEST",
  ])
    expect(orderMatchesSearch(order, query, tickets, people)).toBe(true);
});
it("no busca credenciales QR ni identificadores de otras órdenes", () => {
  for (const query of [
    "SECRET-NOT-SEARCHABLE",
    "OTRO-EVENTO",
    "OTHER-SERIAL",
    "no coincide",
  ])
    expect(orderMatchesSearch(order, query, tickets, people)).toBe(false);
});
