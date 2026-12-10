import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { memoryDb } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { state } from "../src/lib/state";

it("oculta solo eliminaciones anteriores al corte sin borrar auditoría, mantiene operaciones nuevas y permisos", async () => {
  const db = await memoryDb();
  try {
    await seed(db);
    const ids = {
      old: randomUUID(),
      newer: randomUUID(),
      normal: randomUUID(),
      otherActor: randomUUID(),
    };
    for (const [id, action, actor, offset] of [
      [ids.old, "owner_delete_order", USERS[0].id, "-1 hour"],
      [ids.newer, "owner_delete_order", USERS[0].id, "0 seconds"],
      [ids.normal, "box_office_sale", USERS[0].id, "-1 hour"],
      [ids.otherActor, "profile_updated", USERS[1].id, "1 second"],
    ]) {
      await db.query(
        `INSERT INTO audit_logs(id,actor_id,action,entity_type,entity_id,safe_metadata,created_at)
         SELECT $1,$2,$3,'order',$4,'{}'::jsonb,order_deletions_visible_from+$5::interval
         FROM app_private.audit_reporting_baseline`,
        [id, actor, action, randomUUID(), offset],
      );
    }
    const original = (await db.query("SELECT * FROM audit_logs ORDER BY id"))
      .rows;
    const displayed = await state(db, USERS[0]);
    expect(displayed.audit.map((row) => row.id)).not.toContain(ids.old);
    expect(displayed.audit.map((row) => row.id)).toEqual(
      expect.arrayContaining([ids.newer, ids.normal, ids.otherActor]),
    );
    const own = await state(db, USERS[1]);
    expect(own.audit.map((row) => row.id)).toContain(ids.otherActor);
    expect(own.audit.map((row) => row.id)).not.toContain(ids.newer);
    expect((await state(db, USERS[4])).audit).toEqual([]);
    expect((await state(db, null)).audit).toEqual([]);
    const baseline = (
      await db.query("SELECT * FROM app_private.audit_reporting_baseline")
    ).rows;
    await db.exec!(
      await readFile(
        "supabase/migrations/025_audit_reporting_baseline.sql",
        "utf8",
      ),
    );
    expect(
      (await db.query("SELECT * FROM app_private.audit_reporting_baseline"))
        .rows,
    ).toEqual(baseline);
    expect((await state(db, USERS[0])).audit.map((row) => row.id)).toContain(
      ids.newer,
    );
    expect(
      (await db.query("SELECT * FROM audit_logs ORDER BY id")).rows,
    ).toEqual(original);
    // The new private setting is never exposed through authenticated browser SQL.
    await db.query("SET ROLE authenticated");
    await expect(
      db.query("SELECT * FROM app_private.audit_reporting_baseline"),
    ).rejects.toThrow(/permission denied/);
    await db.query("RESET ROLE");
  } finally {
    await (db as typeof db & { close(): Promise<void> }).close();
  }
});

it("aplica el filtro antes del límite para no dejar el historial vacío por eliminaciones antiguas", async () => {
  const db = await memoryDb();
  try {
    await seed(db);
    await db.query(
      `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,safe_metadata,created_at)
       SELECT $1,'owner_delete_order','order',gen_random_uuid(),'{}'::jsonb,
       b.order_deletions_visible_from-interval '1 second'
       FROM app_private.audit_reporting_baseline b CROSS JOIN generate_series(1,210)`,
      [USERS[0].id],
    );
    const id = randomUUID();
    await db.query(
      `INSERT INTO audit_logs(id,actor_id,action,entity_type,safe_metadata,created_at)
       SELECT $1,$2,'box_office_sale','order','{}'::jsonb,
       order_deletions_visible_from-interval '2 seconds' FROM app_private.audit_reporting_baseline`,
      [id, USERS[0].id],
    );
    expect((await state(db, USERS[0])).audit.map((row) => row.id)).toContain(
      id,
    );
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM audit_logs WHERE action='owner_delete_order'",
        )
      ).rows[0].n,
    ).toBe(210);
  } finally {
    await (db as typeof db & { close(): Promise<void> }).close();
  }
});
