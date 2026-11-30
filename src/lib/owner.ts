import type { Tx } from "./db";
import { admin, fail, type Actor } from "./service";
export async function ownerId(tx: Tx): Promise<string | null> {
  return (
    (await tx.query("SELECT user_id FROM platform_owner WHERE singleton"))
      .rows[0]?.user_id ?? null
  );
}
export async function isOwner(tx: Tx, actor: Actor | null) {
  if (!actor || !actor.email_verified || (await ownerId(tx)) !== actor.id)
    return false;
  const p = (
    await tx.query("SELECT deleted_at,suspended_at FROM profiles WHERE id=$1", [
      actor.id,
    ])
  ).rows[0];
  return !!p && !p.deleted_at && !p.suspended_at && (await admin(tx, actor));
}
export async function requireOwner(tx: Tx, actor: Actor) {
  if (!(await isOwner(tx, actor)))
    fail(
      "Solo la cuenta principal de Pase Central puede realizar esta operación",
      403,
    );
}
