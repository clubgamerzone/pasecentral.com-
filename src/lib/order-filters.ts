export type OrderFilters = {
  channel: string;
  status: string;
  from: string;
  to: string;
  direction: "newest" | "oldest";
};
export const initialOrderFilters: OrderFilters = {
  channel: "",
  status: "",
  from: "",
  to: "",
  direction: "newest",
};
const colombiaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function orderDateInColombia(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = colombiaDate.formatToParts(date);
  return ["year", "month", "day"]
    .map((part) => parts.find((p) => p.type === part)!.value)
    .join("-");
}
export function filterOrders<T extends Record<string, unknown>>(
  orders: T[],
  filters: OrderFilters,
): T[] {
  if (filters.from && filters.to && filters.from > filters.to) return [];
  return orders
    .filter((order) => {
      if (filters.channel && order.channel !== filters.channel) return false;
      if (filters.status && order.status !== filters.status) return false;
      if (!filters.from && !filters.to) return true;
      const date = orderDateInColombia(String(order.created_at));
      return (
        !!date &&
        (!filters.from || date >= filters.from) &&
        (!filters.to || date <= filters.to)
      );
    })
    .sort((a, b) => {
      const difference =
        new Date(String(a.created_at)).getTime() -
        new Date(String(b.created_at)).getTime();
      return (filters.direction === "oldest" ? difference : -difference) || 0;
    });
}
