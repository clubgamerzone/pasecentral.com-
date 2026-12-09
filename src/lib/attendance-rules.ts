import type { Row } from "./db";
import { walletEventCutoff } from "./wallet-history";

export function postEventAvailable(event: Row, now = Date.now()) {
  if (["draft", "cancelled"].includes(event.status)) return false;
  if (new Date(event.starts_at).getTime() > now) return false;
  if (event.status === "finished") return true;
  const ends = [event.ends_at, event.admission_ends_at]
    .filter(Boolean)
    .map((date) => new Date(date).getTime());
  const cutoff = ends.length
    ? Math.max(...ends)
    : walletEventCutoff({
        ...event,
        starts_at: new Date(event.starts_at).toISOString(),
      });
  return cutoff !== null && cutoff <= now;
}
