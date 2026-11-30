import { describe, it, expect } from "vitest";
import {
  partitionWalletTickets,
  walletEventCutoff,
  walletHistoryReason,
} from "../src/lib/wallet-history";
const now = Date.parse("2026-12-08T22:00:00Z");
const event = {
  id: "current",
  starts_at: "2026-12-08T19:00:00Z",
  status: "published",
};
const t = (id: string, eventId: string, status = "valid", sequence = 1) => ({
  id,
  event_id: eventId,
  status,
  event_sequence: sequence,
});
describe("historial de entradas", () => {
  it("separa usadas, anuladas y eventos terminados, sin modificar tickets", () => {
    const events = [
      event,
      { id: "old", starts_at: "2026-12-01T19:00:00Z" },
      { id: "finished", status: "finished", starts_at: "2026-12-20T19:00:00Z" },
      { id: "cancelled", status: "cancelled" },
    ];
    const tickets = [
      t("next", "current"),
      t("used", "current", "used"),
      t("void", "current", "cancelled"),
      t("old", "old"),
      t("done", "finished"),
      t("cancelled-event", "cancelled"),
    ];
    const original = JSON.stringify(tickets);
    const result = partitionWalletTickets(tickets, events, now);
    expect(result.upcoming.map((t) => t.id)).toEqual(["next"]);
    expect(result.history).toHaveLength(5);
    expect(JSON.stringify(tickets)).toBe(original);
  });
  it("ordena próximos por fecha cercana y agrupa consecutivos del mismo evento", () => {
    const events = [
      { id: "late", starts_at: "2026-12-20T19:00:00Z" },
      { id: "soon", starts_at: "2026-12-09T19:00:00Z" },
      event,
    ];
    const result = partitionWalletTickets(
      [
        t("late", "late"),
        t("second", "soon", "valid", 2),
        t("first", "soon"),
        t("ongoing", "current"),
      ],
      events,
      now,
    );
    expect(result.upcoming.map((t) => t.id)).toEqual([
      "ongoing",
      "first",
      "second",
      "late",
    ]);
  });
  it("usa fin explícito, luego cierre de acceso y no archiva el evento en cuanto empieza", () => {
    expect(walletHistoryReason(t("live", "current"), [event], now)).toBeNull();
    expect(
      walletEventCutoff({
        ...event,
        ends_at: "2026-12-09T08:00:00Z",
        admission_ends_at: "2026-12-09T06:00:00Z",
      }),
    ).toBe(Date.parse("2026-12-09T08:00:00Z"));
    expect(
      walletEventCutoff({
        ...event,
        admission_ends_at: "2026-12-09T06:00:00Z",
      }),
    ).toBe(Date.parse("2026-12-09T06:00:00Z"));
  });
  it("sin fin ni cierre archiva exactamente al mediodía siguiente de Colombia", () => {
    const cutoff = Date.parse("2026-12-09T17:00:00Z");
    expect(walletEventCutoff(event)).toBe(cutoff);
    expect(
      walletHistoryReason(t("x", "current"), [event], cutoff - 1),
    ).toBeNull();
    expect(walletHistoryReason(t("x", "current"), [event], cutoff)).toBe(
      "Evento pasado",
    );
    expect(walletEventCutoff({ starts_at: "2027-01-01T04:30:00Z" })).toBe(
      Date.parse("2027-01-01T17:00:00Z"),
    );
  });
  it("usa metadatos del ticket para eventos que ya no están en el catálogo y conserva fechas desconocidas", () => {
    const ticket = {
      ...t("old", "hidden"),
      event_starts_at: "2026-11-01T19:00:00Z",
      event_status: "published",
    };
    expect(
      partitionWalletTickets(
        [ticket, t("unknown", "unknown")],
        [],
        now,
      ).history.map((t) => t.id),
    ).toEqual(["old"]);
    expect(
      partitionWalletTickets(
        [ticket, t("unknown", "unknown")],
        [],
        now,
      ).upcoming.map((t) => t.id),
    ).toEqual(["unknown"]);
  });
  it("historial muestra primero eventos recientes y las transferencias pendientes siguen sin habilitar QR", () => {
    const tickets = [
      { ...t("pending", "current"), transfer_pending: true },
      t("older", "old"),
      t("used", "current", "used"),
    ];
    const result = partitionWalletTickets(
      tickets,
      [event, { id: "old", starts_at: "2026-11-01T19:00:00Z" }],
      now,
    );
    expect(result.upcoming.map((t) => t.id)).toEqual(["pending"]);
    expect(result.history.map((t) => t.id)).toEqual(["used", "older"]);
  });
});
