import { isIP } from "node:net";
import type { DB } from "./db";
import { sign } from "./crypto";
import { rateLimit } from "./service";

export function authClientKey(req: Request) {
  // Only Vercel's trusted ingress may supply this identity. Never trust arbitrary
  // X-Forwarded-For / X-Real-IP headers on a directly reachable Node server.
  const value =
    process.env.VERCEL === "1"
      ? req.headers.get("x-vercel-forwarded-for")?.trim()
      : undefined;
  const address =
    value && isIP(value)
      ? new URL(`http://${isIP(value) === 6 ? `[${value}]` : value}`).hostname
      : "shared-untrusted-ingress";
  return `auth-client:${sign(address)}`;
}

export async function throttleAuthClient(db: DB, req: Request) {
  const key = authClientKey(req);
  await rateLimit(db, key, 60);
  await rateLimit(db, `${key}:15m`, 300, 900);
}

export async function throttleAuthAccount(db: DB, email: string) {
  // A keyed digest avoids storing email addresses in rate_limits.
  const key = `auth-account:${sign(email.trim().toLowerCase())}`;
  await rateLimit(db, key, 10);
  await rateLimit(db, `${key}:15m`, 30, 900);
}
