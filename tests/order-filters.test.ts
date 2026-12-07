import { expect, it } from "vitest";
import {
  filterOrders,
  initialOrderFilters,
  orderDateInColombia,
} from "../src/lib/order-filters";

it("incluye los días completos de Colombia en ambos límites sin usar la zona del dispositivo", () => {
  const rows = [
    "2026-12-07T04:59:59.999Z",
    "2026-12-07T05:00:00.000Z",
    "2026-12-08T04:59:59.999Z",
    "2026-12-08T05:00:00.000Z",
  ].map((created_at, id) => ({
    id,
    created_at,
    channel: "web",
    status: "confirmed",
  }));
  expect(orderDateInColombia(rows[0].created_at)).toBe("2026-12-06");
  expect(
    filterOrders(rows, {
      ...initialOrderFilters,
      from: "2026-12-07",
      to: "2026-12-07",
    }).map((o) => o.id),
  ).toEqual([2, 1]);
  expect(
    filterOrders(rows, {
      ...initialOrderFilters,
      from: "2026-12-08",
      to: "2026-12-07",
    }),
  ).toEqual([]);
});

it("combina canal y estado y ordena por hora sin mutar los datos originales", () => {
  const rows = [
    {
      id: 1,
      created_at: "2026-12-07T06:00:00Z",
      channel: "web",
      status: "confirmed",
    },
    {
      id: 2,
      created_at: "2026-12-07T07:00:00Z",
      channel: "web",
      status: "pending_payment",
    },
    {
      id: 3,
      created_at: "2026-12-07T08:00:00Z",
      channel: "complimentary",
      status: "confirmed",
    },
  ];
  expect(
    filterOrders(rows, {
      ...initialOrderFilters,
      channel: "web",
      status: "confirmed",
    }).map((o) => o.id),
  ).toEqual([1]);
  expect(filterOrders(rows, initialOrderFilters).map((o) => o.id)).toEqual([
    3, 2, 1,
  ]);
  expect(
    filterOrders(rows, { ...initialOrderFilters, direction: "oldest" }).map(
      (o) => o.id,
    ),
  ).toEqual([1, 2, 3]);
  expect(rows.map((o) => o.id)).toEqual([1, 2, 3]);
});
