import { estimateWompiFeeCop, WOMPI_ESTIMATE_RATE } from "./wompi-fees";
import { z } from "zod";
import type { DB, Row } from "./db";
import { admin, fail, type Actor } from "./service";
import { ageBands, genders } from "./demographics";
export const analyticsFilters = z
  .object({
    event_ids: z.array(z.uuid()).max(100).default([]),
    year: z.coerce.number().int().min(1980).max(2200).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    audience: z.enum(["active", "used"]).default("active"),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    message: "La fecha inicial no puede ser posterior a la final",
  });
export type AnalyticsFilters = z.infer<typeof analyticsFilters>;
export function parseAnalyticsFilters(url: URL) {
  return analyticsFilters.parse({
    event_ids: (
      url.searchParams.get("events") ??
      url.searchParams.get("event") ??
      ""
    )
      .split(",")
      .filter(Boolean),
    year: url.searchParams.get("year") || undefined,
    from: url.searchParams.get("from") || undefined,
    to: url.searchParams.get("to") || undefined,
    audience: url.searchParams.get("audience") || "active",
  });
}
export function bogotaDay(value: string | Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export type AnalyticsDataset = {
  events: Row[];
  orders: Row[];
  items: Row[];
  tickets: Row[];
  payments: Row[];
  refunds: Row[];
  attempts: Row[];
  people: Row[];
  cash: Row[];
};
const confirmed = (o: Row) =>
  !!o.confirmed_at &&
  ["confirmed", "partially_refunded", "refunded"].includes(o.status);
const inPeriod = (value: string | Date | null, f: AnalyticsFilters) =>
  !!value &&
  (!f.from || bogotaDay(value) >= f.from) &&
  (!f.to || bogotaDay(value) <= f.to);
const sum = (rows: Row[], field: string) =>
  rows.reduce((n, r) => n + Number(r[field] ?? 0), 0);
const percent = (n: number, total: number) =>
  total ? Math.round((n / total) * 1000) / 10 : 0;
function newSalesRow(key: string, label: string) {
  return {
    key,
    label,
    orders: 0,
    quantity: 0,
    online_quantity: 0,
    box_office_quantity: 0,
    total_tickets: 0,
    active_tickets: 0,
    complimentary: 0,
    gross_cop: 0,
    refunds_cop: 0,
    net_cop: 0,
    estimated_net_sales_cop: 0,
    used: 0,
  };
}
// Largest-remainder allocation preserves integer COP totals for mixed-price orders.
function allocateCop(items: Row[], amount: number) {
  const total = items.reduce((n, i) => n + BigInt(i.line_total_cop), 0n);
  if (!total) return new Map<string, number>();
  const shares = items
    .map((i) => ({
      id: String(i.id),
      value: (BigInt(amount) * BigInt(i.line_total_cop)) / total,
      remainder: (BigInt(amount) * BigInt(i.line_total_cop)) % total,
    }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.id.localeCompare(b.id)
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  let rest = BigInt(amount) - shares.reduce((n, i) => n + i.value, 0n);
  return new Map(
    shares.map((i) => {
      const value = Number(i.value + (rest > 0n ? 1n : 0n));
      if (rest > 0n) rest--;
      return [i.id, value];
    }),
  );
}
export function buildAnalytics(
  d: AnalyticsDataset,
  input: unknown = {},
  now = new Date(),
) {
  const f = analyticsFilters.parse(input);
  const events = d.events.filter(
    (e) =>
      (!f.event_ids.length || f.event_ids.includes(e.id)) &&
      (!f.year || Number(bogotaDay(e.starts_at).slice(0, 4)) === f.year),
  );
  const eventById = new Map(events.map((e) => [e.id, e])),
    eventIds = new Set(eventById.keys());
  const operationalOrders = d.orders.filter((o) => eventIds.has(o.event_id));
  const testOrders = operationalOrders.filter(
    (o) => o.is_test && inPeriod(o.confirmed_at ?? o.created_at, f),
  );
  const testIds = new Set(testOrders.map((o) => o.id));
  const testApproved = d.payments.filter(
    (p) =>
      testIds.has(p.order_id) &&
      p.status === "approved" &&
      inPeriod(p.verified_at ?? p.created_at, f),
  );
  const allOrders = operationalOrders.filter((o) => !o.is_test),
    orders = allOrders.filter((o) =>
      inPeriod(o.confirmed_at ?? o.created_at, f),
    );
  const orderById = new Map(orders.map((o) => [o.id, o])),
    confirmedOrders = orders.filter(confirmed),
    paidOrders = confirmedOrders.filter((o) => o.channel !== "complimentary");
  const allOrderIds = new Set(allOrders.map((o) => o.id));
  const paidIds = new Set(paidOrders.map((o) => o.id)),
    confirmedIds = new Set(confirmedOrders.map((o) => o.id));
  const wompiSalesPayments = d.payments.filter(
    (p) =>
      paidIds.has(p.order_id) &&
      p.provider === "wompi" &&
      p.status === "approved" &&
      p.amount_cop > 0,
  );
  const feeByOrder = new Map<string, number>();
  for (const p of wompiSalesPayments)
    feeByOrder.set(
      p.order_id,
      (feeByOrder.get(p.order_id) ?? 0) + estimateWompiFeeCop(p.amount_cop),
    );
  const tickets = d.tickets.filter((t) => confirmedIds.has(t.order_id)),
    paidTickets = tickets.filter((t) => paidIds.has(t.order_id));
  const active = tickets.filter((t) => ["valid", "used"].includes(t.status)),
    admitted = tickets.filter((t) => t.used_at || t.status === "used");
  const admissionDenominator = tickets.filter(
    (t) => ["valid", "used"].includes(t.status) || t.used_at,
  ).length;
  const refunds = d.refunds.filter((r) => paidIds.has(r.order_id));
  function byOrder(rows: Row[]) {
    const index = new Map<string, Row[]>();
    for (const row of rows) {
      const group = index.get(row.order_id) ?? [];
      group.push(row);
      index.set(row.order_id, group);
    }
    return index;
  }
  const ticketsByOrder = byOrder(tickets),
    refundsByOrder = byOrder(refunds);
  const activeByItem = new Map<string, number>();
  for (const t of paidTickets)
    if (["valid", "used"].includes(t.status))
      activeByItem.set(
        t.order_item_id,
        (activeByItem.get(t.order_item_id) ?? 0) + 1,
      );
  const approved = d.payments.filter(
    (p) =>
      p.status === "approved" &&
      allOrderIds.has(p.order_id) &&
      inPeriod(p.verified_at ?? p.created_at, f),
  );
  const pending = orders.filter(
    (o) =>
      o.status === "pending_payment" &&
      new Date(o.reservation_expires_at) > now,
  );
  const web = orders.filter((o) => o.channel === "web");
  const eventRows = events
    .map((e) => {
      const paid = paidOrders.filter((o) => o.event_id === e.id),
        ids = new Set(paid.map((o) => o.id)),
        ownTickets = tickets.filter((t) => t.event_id === e.id);
      const committedIds = new Set(
        operationalOrders
          .filter(
            (o) =>
              o.event_id === e.id &&
              (["confirmed", "partially_refunded", "refunded"].includes(
                o.status,
              ) ||
                (o.status === "pending_payment" &&
                  new Date(o.reservation_expires_at) > now)),
          )
          .map((o) => o.id),
      );
      const committed =
        sum(
          d.items.filter((i) => committedIds.has(i.order_id)),
          "quantity",
        ) + (e.preprinted_reserved ?? 0);
      const gross = sum(paid, "total_cop"),
        ref = sum(
          refunds.filter((r) => ids.has(r.order_id)),
          "amount_cop",
        );
      return {
        ...newSalesRow(e.id, e.title),
        event_id: e.id,
        year: Number(bogotaDay(e.starts_at).slice(0, 4)),
        starts_at: e.starts_at,
        orders: paid.length,
        quantity: paidTickets.filter((t) => t.event_id === e.id).length,
        online_quantity: paidTickets.filter(
          (t) =>
            t.event_id === e.id && orderById.get(t.order_id)?.channel === "web",
        ).length,
        box_office_quantity: paidTickets.filter(
          (t) =>
            t.event_id === e.id &&
            orderById.get(t.order_id)?.channel === "box_office",
        ).length,
        total_tickets: ownTickets.length,
        active_tickets: ownTickets.filter((t) =>
          ["valid", "used"].includes(t.status),
        ).length,
        complimentary: ownTickets.filter((t) => !paidIds.has(t.order_id))
          .length,
        gross_cop: gross,
        refunds_cop: ref,
        net_cop: gross - ref,
        estimated_net_sales_cop:
          gross -
          ref -
          paid.reduce((n, o) => n + (feeByOrder.get(o.id) ?? 0), 0),
        used: ownTickets.filter((t) => t.used_at || t.status === "used").length,
        capacity: e.capacity,
        preprinted_reserved: e.preprinted_reserved ?? 0,
        available:
          e.capacity === null ? null : Math.max(0, e.capacity - committed),
        committed,
        occupancy: e.capacity === null ? null : percent(committed, e.capacity),
      };
    })
    .sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.estimated_net_sales_cop - a.estimated_net_sales_cop ||
        a.label.localeCompare(b.label, "es"),
    );
  function orderGroups(key: (o: Row) => string, label: (o: Row) => string) {
    const groups = new Map<string, ReturnType<typeof newSalesRow>>();
    for (const o of confirmedOrders) {
      const k = key(o),
        r = groups.get(k) ?? newSalesRow(k, label(o));
      groups.set(k, r);
      const own = ticketsByOrder.get(o.id) ?? [];
      r.total_tickets += own.length;
      r.active_tickets += own.filter((t) =>
        ["valid", "used"].includes(t.status),
      ).length;
      r.used += own.filter((t) => t.used_at || t.status === "used").length;
      if (o.channel === "complimentary") r.complimentary += own.length;
      else {
        r.orders++;
        r.quantity += own.length;
        if (o.channel === "web") r.online_quantity += own.length;
        if (o.channel === "box_office") r.box_office_quantity += own.length;
        r.gross_cop += o.total_cop;
        r.refunds_cop += sum(refundsByOrder.get(o.id) ?? [], "amount_cop");
        r.net_cop = r.gross_cop - r.refunds_cop;
        r.estimated_net_sales_cop +=
          o.total_cop -
          sum(refundsByOrder.get(o.id) ?? [], "amount_cop") -
          (feeByOrder.get(o.id) ?? 0);
      }
    }
    return [...groups.values()].sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.estimated_net_sales_cop - a.estimated_net_sales_cop ||
        a.label.localeCompare(b.label, "es"),
    );
  }
  const channelLabels: Record<string, string> = {
    web: "Online",
    box_office: "Taquilla",
    complimentary: "Cortesías",
  };
  const channels = orderGroups(
    (o) => o.channel,
    (o) => channelLabels[o.channel] ?? o.channel,
  );
  const operators = orderGroups(
    (o) => (o.channel === "web" ? "online" : o.created_by),
    (o) =>
      o.channel === "web"
        ? "Venta online"
        : (d.people.find((p) => p.id === o.created_by)?.name ??
          "Operador sin nombre"),
  );
  const categories = orderGroups(
    (o) => o.buyer_category || "none",
    (o) => o.buyer_category || "Sin categoría",
  );
  const years = orderGroups(
    (o) =>
      String(
        eventById.get(o.event_id)!.starts_at
          ? bogotaDay(eventById.get(o.event_id)!.starts_at).slice(0, 4)
          : "",
      ),
    (o) => bogotaDay(eventById.get(o.event_id)!.starts_at).slice(0, 4),
  ).sort((a, b) => a.key.localeCompare(b.key));
  for (const e of events) {
    const year = bogotaDay(e.starts_at).slice(0, 4);
    if (!years.some((y) => y.key === year)) years.push(newSalesRow(year, year));
  }
  years.sort((a, b) => a.key.localeCompare(b.key));
  const annual = years.map((y) => {
    const previous = years.find((r) => Number(r.key) === Number(y.key) - 1);
    return {
      ...y,
      events: events.filter((e) => bogotaDay(e.starts_at).startsWith(y.key))
        .length,
      change_percent:
        previous && previous.estimated_net_sales_cop > 0
          ? Math.round(
              ((y.estimated_net_sales_cop - previous.estimated_net_sales_cop) /
                previous.estimated_net_sales_cop) *
                1000,
            ) / 10
          : null,
    };
  });
  const timeline = orderGroups(
    (o) => bogotaDay(o.confirmed_at),
    (o) => bogotaDay(o.confirmed_at),
  ).sort((a, b) => a.key.localeCompare(b.key));
  const itemDeductions = new Map<string, number>();
  for (const o of paidOrders) {
    const items = d.items
      .filter((i) => i.order_id === o.id)
      .sort((a, b) => a.id.localeCompare(b.id));
    const weight = items.reduce((n, i) => n + BigInt(i.line_total_cop), 0n);
    if (!weight) continue;
    const deduction = BigInt(
      (feeByOrder.get(o.id) ?? 0) +
        sum(refundsByOrder.get(o.id) ?? [], "amount_cop"),
    );
    const shares = items.map((i) => {
      const product = deduction * BigInt(i.line_total_cop);
      return {
        id: i.id,
        amount: product / weight,
        remainder: product % weight,
      };
    });
    let rest = deduction - shares.reduce((n, i) => n + i.amount, 0n);
    shares.sort((a, b) =>
      a.remainder === b.remainder
        ? a.id.localeCompare(b.id)
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    for (const share of shares) {
      itemDeductions.set(
        share.id,
        Number(share.amount + (rest > 0n ? 1n : 0n)),
      );
      if (rest > 0n) rest--;
    }
  }
  function lineGroups(
    kind: "phases" | "types",
    global: boolean,
    splitChannel = false,
  ) {
    const groups = new Map<
      string,
      {
        key: string;
        label: string;
        event: string;
        channel: string;
        quantity: number;
        online_quantity: number;
        box_office_quantity: number;
        active_tickets: number;
        gross_cop: number;
        unit_price_min_cop: number;
        unit_price_max_cop: number;
        estimated_net_sales_cop: number;
      }
    >();
    for (const i of d.items.filter((i) => paidIds.has(i.order_id))) {
      const o = orderById.get(i.order_id)!,
        label = kind === "phases" ? i.phase_name : i.type_name;
      const unitPrice = Number(
        i.unit_price_cop ?? i.line_total_cop / i.quantity,
      );
      const baseKey = global
        ? `${label}|${kind === "phases" ? o.channel : ""}`
        : `${i.event_id}|${kind === "phases" ? i.pricing_phase_id : i.ticket_type_id}|${label}`;
      const k = splitChannel ? `${baseKey}|${o.channel}|${unitPrice}` : baseKey;
      const r = groups.get(k) ?? {
        key: k,
        label,
        event: global
          ? "Todos los eventos seleccionados"
          : eventById.get(i.event_id)!.title,
        channel:
          kind === "phases" || splitChannel
            ? channelLabels[o.channel]
            : "Todos",
        quantity: 0,
        online_quantity: 0,
        box_office_quantity: 0,
        active_tickets: 0,
        gross_cop: 0,
        unit_price_min_cop: unitPrice,
        unit_price_max_cop: unitPrice,
        estimated_net_sales_cop: 0,
      };
      r.unit_price_min_cop = Math.min(r.unit_price_min_cop, unitPrice);
      r.unit_price_max_cop = Math.max(r.unit_price_max_cop, unitPrice);
      r.quantity += i.quantity;
      if (o.channel === "web") r.online_quantity += i.quantity;
      if (o.channel === "box_office") r.box_office_quantity += i.quantity;
      if (kind === "phases" && r.channel !== channelLabels[o.channel])
        r.channel = "Online y taquilla";
      r.gross_cop += i.line_total_cop;
      r.estimated_net_sales_cop +=
        i.line_total_cop - (itemDeductions.get(i.id) ?? 0);
      r.active_tickets += activeByItem.get(i.id) ?? 0;
      groups.set(k, r);
    }
    return [...groups.values()].sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.estimated_net_sales_cop - a.estimated_net_sales_cop,
    );
  }
  const population = f.audience === "used" ? admitted : active;
  const gender = [...Object.entries(genders), ["unknown", "Sin dato"]].map(
    ([key, label]) => ({
      key,
      label,
      count: population.filter((t) => (t.gender ?? "unknown") === key).length,
      percent: percent(
        population.filter((t) => (t.gender ?? "unknown") === key).length,
        population.length,
      ),
    }),
  );
  const ages = [...Object.entries(ageBands), ["unknown", "Sin dato"]].map(
    ([key, label]) => ({
      key,
      label,
      count: population.filter((t) => (t.age_band ?? "unknown") === key).length,
      percent: percent(
        population.filter((t) => (t.age_band ?? "unknown") === key).length,
        population.length,
      ),
    }),
  );
  const methods = new Map<
    string,
    {
      key: string;
      label: string;
      payments: number;
      amount_cop: number;
      estimated_net_cop: number;
    }
  >();
  const methodLabels: Record<string, string> = {
    cash: "Efectivo",
    transfer: "Transferencia",
    checkout: "Online Wompi",
    complimentary: "Cortesía (sin cobro)",
  };
  for (const p of approved) {
    const r = methods.get(p.method) ?? {
      key: p.method,
      label: methodLabels[p.method] ?? p.method,
      payments: 0,
      amount_cop: 0,
      estimated_net_cop: 0,
    };
    r.payments++;
    r.amount_cop += p.amount_cop;
    r.estimated_net_cop +=
      p.amount_cop -
      (p.provider === "wompi" ? estimateWompiFeeCop(p.amount_cop) : 0);
    methods.set(p.method, r);
  }
  const approvedWompi = approved.filter((p) => p.provider === "wompi");
  const wompiPhases = new Map<string, Row>();
  const allById = new Map(allOrders.map((o) => [o.id, o]));
  for (const [orderId, payments] of byOrder(approvedWompi)) {
    const order = allById.get(orderId)!;
    if (!confirmed(order) || order.channel === "complimentary") continue;
    const items = d.items.filter((i) => i.order_id === orderId);
    const amounts = allocateCop(items, sum(payments, "amount_cop"));
    const fees = allocateCop(
      items,
      payments.reduce((n, p) => n + estimateWompiFeeCop(p.amount_cop), 0),
    );
    for (const item of items) {
      if (!amounts.has(item.id)) continue;
      const price = Number(
        item.unit_price_cop ?? item.line_total_cop / item.quantity,
      );
      const key = `${item.event_id}|${item.pricing_phase_id}|${item.phase_name}|${order.channel}|${price}`;
      const row = wompiPhases.get(key) ?? {
        key,
        label: item.phase_name,
        event: eventById.get(item.event_id)!.title,
        channel: channelLabels[order.channel],
        quantity: 0,
        unit_price_min_cop: price,
        unit_price_max_cop: price,
        gross_cop: 0,
        estimated_fee_cop: 0,
        estimated_net_cop: 0,
      };
      row.quantity += item.quantity;
      row.gross_cop += amounts.get(item.id)!;
      row.estimated_fee_cop += fees.get(item.id) ?? 0;
      row.estimated_net_cop = row.gross_cop - row.estimated_fee_cop;
      wompiPhases.set(key, row);
    }
  }
  const wompiGross = sum(approvedWompi, "amount_cop");
  const wompiFee = approvedWompi.reduce(
    (n, p) => n + estimateWompiFeeCop(p.amount_cop),
    0,
  );
  const usedAttempts = d.attempts.filter(
    (a) => eventIds.has(a.event_id) && inPeriod(a.attempted_at, f),
  );
  const rejections = Object.entries(
    usedAttempts.reduce<Record<string, number>>((out, a) => {
      const result = a.result;
      out[result] = (out[result] ?? 0) + 1;
      return out;
    }, {}),
  ).map(([key, count]) => ({ key, count }));
  const cash = d.cash.filter(
    (s) => eventIds.has(s.event_id) && s.closed_at && inPeriod(s.closed_at, f),
  );
  const gross = sum(paidOrders, "total_cop"),
    refunded = sum(refunds, "amount_cop");
  return {
    filters: f,
    events: eventRows,
    years: annual,
    timeline,
    channels,
    operators,
    categories,
    phases: lineGroups("phases", false),
    phase_channels: lineGroups("phases", false, true),
    global_phase_channels: lineGroups("phases", true, true),
    type_channels: lineGroups("types", false, true),
    global_type_channels: lineGroups("types", true, true),
    wompi_phases: [...wompiPhases.values()].sort(
      (a, b) => b.gross_cop - a.gross_cop,
    ),
    global_phases: lineGroups("phases", true),
    types: lineGroups("types", false),
    global_types: lineGroups("types", true),
    payments: [...methods.values()],
    gender,
    ages,
    rejections,
    summary: {
      test_orders: testOrders.length,
      test_approved_cop: sum(testApproved, "amount_cop"),
      total_approved_cop:
        sum(approved, "amount_cop") + sum(testApproved, "amount_cop"),
      events: events.length,
      paid_orders: paidOrders.length,
      sold_tickets: paidTickets.length,
      online_quantity: paidTickets.filter(
        (t) => orderById.get(t.order_id)?.channel === "web",
      ).length,
      box_office_quantity: paidTickets.filter(
        (t) => orderById.get(t.order_id)?.channel === "box_office",
      ).length,
      complimentary_tickets: tickets.length - paidTickets.length,
      active_tickets: active.length,
      cancelled_tickets: tickets.filter((t) => t.status === "cancelled").length,
      gross_cop: gross,
      refunds_cop: refunded,
      completed_refunds_cop: sum(
        refunds.filter((r) => r.status === "completed"),
        "amount_cop",
      ),
      net_cop: gross - refunded,
      estimated_wompi_fees_cop: [...feeByOrder.values()].reduce(
        (n, v) => n + v,
        0,
      ),
      estimated_net_sales_cop:
        gross - refunded - [...feeByOrder.values()].reduce((n, v) => n + v, 0),
      wompi_sales_transactions: wompiSalesPayments.length,
      wompi_fee_rate: WOMPI_ESTIMATE_RATE,
      approved_cop: sum(approved, "amount_cop"),
      wompi_approved_cop: wompiGross,
      wompi_estimated_fee_cop: wompiFee,
      wompi_estimated_net_cop: wompiGross - wompiFee,
      wompi_paid_tickets: sum([...wompiPhases.values()], "quantity"),
      wompi_unassigned_cop:
        wompiGross - sum([...wompiPhases.values()], "gross_cop"),
      estimated_net_approved_cop: [...methods.values()].reduce(
        (n, r) => n + r.estimated_net_cop,
        0,
      ),
      estimated_average_order_cop: paidOrders.length
        ? Math.round(
            (gross -
              refunded -
              [...feeByOrder.values()].reduce((n, v) => n + v, 0)) /
              paidOrders.length,
          )
        : 0,
      average_order_cop: paidOrders.length
        ? Math.round(gross / paidOrders.length)
        : 0,
      tickets_per_order: paidOrders.length
        ? Math.round((paidTickets.length / paidOrders.length) * 10) / 10
        : 0,
      used: admitted.length,
      attendance_percent: percent(admitted.length, admissionDenominator),
      available: eventRows.some((e) => e.capacity === null)
        ? null
        : eventRows.reduce((n, e) => n + (e.available ?? 0), 0),
      pending_orders: pending.length,
      pending_tickets: sum(
        d.items.filter((i) => pending.some((o) => o.id === i.order_id)),
        "quantity",
      ),
      expired_orders: orders.filter((o) => o.status === "expired").length,
      cancelled_orders: orders.filter((o) => o.status === "cancelled").length,
      review_orders: orders.filter((o) => o.status === "needs_review").length,
      web_confirmation_percent: percent(
        web.filter(confirmed).length,
        web.length,
      ),
      registered_buyers: new Set(
        paidOrders.filter((o) => o.buyer_user_id).map((o) => o.buyer_user_id),
      ).size,
      unlinked_orders: paidOrders.filter((o) => !o.buyer_user_id).length,
      population: population.length,
      gender_provided: population.filter((t) =>
        ["female", "male", "other"].includes(t.gender),
      ).length,
      age_provided: population.filter((t) => t.age_band).length,
      children: population.filter((t) => ["0_5", "6_12"].includes(t.age_band))
        .length,
      teenagers: population.filter((t) => t.age_band === "13_17").length,
      cash_difference_cop: sum(cash, "difference_cop"),
      closed_cash_sessions: cash.length,
    },
    generated_at: now.toISOString(),
  };
}
export async function analytics(db: DB, a: Actor, input: unknown = {}) {
  const f = analyticsFilters.parse(input);
  return db.transaction(async (tx) => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      a.id,
    ]);
    const managed = (
      await tx.query(
        "SELECT e.id,e.title,e.starts_at,e.capacity,e.status,(SELECT count(*)::int FROM preprinted_tickets p WHERE p.event_id=e.id AND p.status='stock') AS preprinted_reserved FROM events e WHERE app_private.can_event(e.id,'analytics') ORDER BY e.starts_at",
      )
    ).rows;
    if (
      !(await admin(tx, a)) &&
      !managed.length &&
      !(
        await tx.query("SELECT 1 FROM organization_members WHERE user_id=$1", [
          a.id,
        ])
      ).rows.length
    )
      fail("No tienes permiso para consultar análisis de ventas", 403);
    if (f.event_ids.some((id) => !managed.some((e) => e.id === id)))
      fail(
        "No tienes permiso para analizar alguno de los eventos seleccionados",
        403,
      );
    const ids = managed
      .filter(
        (e) =>
          (!f.event_ids.length || f.event_ids.includes(e.id)) &&
          (!f.year || Number(bogotaDay(e.starts_at).slice(0, 4)) === f.year),
      )
      .map((e) => e.id);
    const orders = (
      await tx.query(
        "SELECT id,event_id,status,channel,total_cop,created_at,confirmed_at,reservation_expires_at,buyer_user_id,created_by,buyer_category,is_test FROM orders WHERE event_id=ANY($1::uuid[])",
        [ids],
      )
    ).rows;
    const orderIds = orders.map((o) => o.id);
    const items = (
      await tx.query(
        "SELECT * FROM order_items WHERE order_id=ANY($1::uuid[])",
        [orderIds],
      )
    ).rows;
    const tickets = (
      await tx.query(
        "SELECT t.id,t.event_id,t.order_item_id,t.status,t.used_at,i.order_id,a.gender,a.age_band FROM tickets t JOIN order_items i ON i.id=t.order_item_id LEFT JOIN order_attendees a ON a.id=t.attendee_id WHERE t.event_id=ANY($1::uuid[])",
        [ids],
      )
    ).rows;
    const payments = (
      await tx.query(
        "SELECT id,order_id,provider,status,amount_cop,method,created_at,verified_at FROM payments WHERE order_id=ANY($1::uuid[])",
        [orderIds],
      )
    ).rows;
    const refunds = (
      await tx.query(
        "SELECT order_id,amount_cop,status,recorded_at,completed_at FROM refunds WHERE order_id=ANY($1::uuid[])",
        [orderIds],
      )
    ).rows;
    const attempts = (
      await tx.query(
        "SELECT c.event_id,c.result,c.attempted_at FROM check_in_attempts c WHERE c.event_id=ANY($1::uuid[])",
        [ids],
      )
    ).rows;
    const people = (
      await tx.query("SELECT id,name FROM profiles WHERE id=ANY($1::uuid[])", [
        orders.filter((o) => o.channel !== "web").map((o) => o.created_by),
      ])
    ).rows;
    const cash = (
      await tx.query(
        "SELECT event_id,closed_at,difference_cop FROM cash_sessions WHERE event_id=ANY($1::uuid[])",
        [ids],
      )
    ).rows;
    return buildAnalytics(
      {
        events: managed,
        orders,
        items,
        tickets,
        payments,
        refunds,
        attempts,
        people,
        cash,
      },
      f,
    );
  });
}
