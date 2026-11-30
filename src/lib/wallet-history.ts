import type { Row } from "./db";

export function walletEvent(ticket: Row, events: Row[]): Row {
  return (
    events.find((event) => event.id === ticket.event_id) ?? {
      id: ticket.event_id,
      title: ticket.event_title,
      starts_at: ticket.event_starts_at,
      ends_at: ticket.event_ends_at,
      admission_ends_at: ticket.event_admission_ends_at,
      status: ticket.event_status,
      venue_name: ticket.event_venue_name,
    }
  );
}
function timestamp(value: unknown) {
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}
/** Display-only cutoff, never used to authorize a QR or modify an event. */
export function walletEventCutoff(event: Row) {
  const explicit =
    timestamp(event.ends_at) ?? timestamp(event.admission_ends_at);
  if (explicit !== null) return explicit;
  const starts = timestamp(event.starts_at);
  if (starts === null) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(starts);
  const part = (name: string) =>
    Number(parts.find((p) => p.type === name)!.value);
  // 12:00 Colombia = 17:00 UTC. Date.UTC handles month/year boundaries.
  return Date.UTC(part("year"), part("month") - 1, part("day") + 1, 17);
}
export function walletHistoryReason(
  ticket: Row,
  events: Row[],
  now: number,
): string | null {
  if (ticket.status === "used") return "Entrada utilizada";
  if (ticket.status === "cancelled") return "Entrada anulada";
  const event = walletEvent(ticket, events);
  if (event.status === "cancelled") return "Evento cancelado";
  if (event.status === "finished") return "Evento finalizado";
  const cutoff = walletEventCutoff(event);
  return cutoff !== null && cutoff <= now ? "Evento pasado" : null;
}
export function partitionWalletTickets(
  tickets: Row[],
  events: Row[],
  now: number,
) {
  const upcoming: Row[] = [],
    history: Row[] = [];
  for (const ticket of tickets)
    (walletHistoryReason(ticket, events, now) ? history : upcoming).push(
      ticket,
    );
  const start = (ticket: Row) =>
    timestamp(walletEvent(ticket, events).starts_at);
  const tie = (a: Row, b: Row) =>
    String(a.event_id).localeCompare(String(b.event_id)) ||
    Number(a.event_sequence ?? 0) - Number(b.event_sequence ?? 0) ||
    String(a.id).localeCompare(String(b.id));
  upcoming.sort(
    (a, b) => (start(a) ?? Infinity) - (start(b) ?? Infinity) || tie(a, b),
  );
  history.sort(
    (a, b) => (start(b) ?? -Infinity) - (start(a) ?? -Infinity) || tie(a, b),
  );
  return { upcoming, history };
}
