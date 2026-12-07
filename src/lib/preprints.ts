import { isCourtesyPreprint } from "./preprint-kind";
import { preprintOrderSize } from "./preprint-sale";
import { createHash, randomUUID } from "node:crypto";
import type { DB, Tx, Row } from "./db";
import {
  audit,
  can,
  permit,
  one,
  fail,
  lockEvent,
  enough,
  createOrder,
  type Actor,
} from "./service";
import { token, hash, encrypt, decrypt } from "./crypto";
import { commands, type Command } from "./validation";

type PreprintCommand = Extract<Command, { action: `preprint_${string}` }>;
const lookupSql = `SELECT p.*,b.name AS batch_name,b.type_name,b.phase_name,b.pricing_phase_id,b.unit_price_cop,b.assigned_to
 FROM preprinted_tickets p JOIN preprint_batches b ON b.id=p.batch_id`;
async function allowed(tx: Tx, a: Actor, p: Row) {
  await permit(tx, a, p.event_id, "sell");
  if (
    p.assigned_to &&
    p.assigned_to !== a.id &&
    !(await can(tx, a, p.event_id, "manage"))
  )
    fail("Este lote está asignado a otro vendedor", 403);
}
async function assignee(tx: Tx, userId: string | null, eventId: string) {
  if (
    userId &&
    !(await can(tx, { id: userId, name: "Responsable" }, eventId, "sell"))
  )
    fail("El responsable debe tener permiso de taquilla en este evento");
  if (
    userId &&
    (await one(tx, "SELECT deleted_at FROM profiles WHERE id=$1", [userId]))
      .deleted_at
  )
    fail("La cuenta del responsable fue eliminada");
}
function activationMethod(batch: Row, method: string) {
  if ((method === "complimentary") !== isCourtesyPreprint(batch))
    fail(
      "El medio de activación no corresponde al lote. Usa Cortesía solo para lotes de cortesía",
      409,
    );
}
function safe(p: Row) {
  return {
    id: p.id,
    batch_id: p.batch_id,
    event_id: p.event_id,
    batch_name: p.batch_name,
    type_name: p.type_name,
    phase_name: p.phase_name,
    unit_price_cop: p.unit_price_cop,
    complimentary: isCourtesyPreprint(p),
    visible_number: p.visible_number,
    event_sequence: p.event_sequence,
    status: p.status,
  };
}
export async function preprintCommand(
  tx: Tx,
  a: Actor,
  c: PreprintCommand,
): Promise<Row> {
  if (c.action === "preprint_create") {
    await permit(tx, a, c.event_id, "manage");
    const e = await lockEvent(tx, c.event_id);
    if (
      (
        await tx.query(
          "SELECT 1 FROM retired_operation_keys WHERE kind='preprint_request' AND key_hash=$1",
          [hash(c.idempotency_key)],
        )
      ).rows.length
    )
      fail(
        "Este lote pertenece a una operación eliminada; prepara una solicitud nueva",
        410,
      );
    if (
      (
        await tx.query(
          "SELECT 1 FROM preprint_batch_deletions WHERE request_key=$1",
          [c.idempotency_key],
        )
      ).rows.length
    )
      fail(
        "Este lote fue eliminado. Prepara un lote nuevo con una solicitud nueva",
        410,
      );
    const prior = (
      await tx.query(
        "SELECT id,created_by,event_id FROM preprint_batches WHERE request_key=$1",
        [c.idempotency_key],
      )
    ).rows[0];
    if (prior) {
      if (prior.created_by !== a.id || prior.event_id !== c.event_id)
        fail("Solicitud ya utilizada", 409);
      return { batch_id: prior.id };
    }
    if (e.archived_at || !["draft", "published"].includes(e.status))
      fail("El evento no admite nuevos lotes");
    await assignee(tx, c.assigned_to, e.id);
    await enough(tx, e, [
      { ticket_type_id: c.ticket_type_id, quantity: c.quantity },
    ]);
    const t = await one(
      tx,
      "SELECT * FROM ticket_types WHERE id=$1 AND event_id=$2 AND active",
      [c.ticket_type_id, e.id],
    );
    if (!c.complimentary && !c.phase_id)
      fail("Selecciona una fase de taquilla");
    const phase = c.complimentary
      ? { id: null, name: "Cortesía", price_cop: 0 }
      : await one(
          tx,
          "SELECT * FROM pricing_phases WHERE id=$1 AND ticket_type_id=$2 AND channel IN ('box_office','both') AND active",
          [c.phase_id, t.id],
        );
    const batch = await one(
      tx,
      `INSERT INTO preprint_batches(event_id,ticket_type_id,name,type_name,phase_name,pricing_phase_id,unit_price_cop,quantity,assigned_to,created_by,request_key)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        e.id,
        t.id,
        c.name,
        t.name,
        phase.name,
        phase.id,
        phase.price_cop,
        c.quantity,
        c.assigned_to,
        a.id,
        c.idempotency_key,
      ],
    );
    const rows = Array.from({ length: c.quantity }, (_, i) => {
      const secret = token(),
        seq = e.next_sequence + i;
      return {
        id: randomUUID(),
        event_sequence: seq,
        visible_number: `PC-${String(e.id).slice(0, 8).toUpperCase()}-${String(seq).padStart(6, "0")}`,
        security_serial: token().slice(0, 16).toUpperCase(),
        credential_hash: hash(secret),
        credential_encrypted: encrypt(secret),
      };
    });
    await tx.query(
      `INSERT INTO preprinted_tickets(id,batch_id,event_id,ticket_type_id,event_sequence,visible_number,security_serial,credential_hash,credential_encrypted)
      SELECT x.id,$1,$2,$3,x.event_sequence,x.visible_number,x.security_serial,x.credential_hash,x.credential_encrypted
      FROM jsonb_to_recordset($4::jsonb) AS x(id uuid,event_sequence integer,visible_number text,security_serial text,credential_hash text,credential_encrypted text)`,
      [batch.id, e.id, t.id, JSON.stringify(rows)],
    );
    await tx.query(
      "UPDATE events SET next_sequence=next_sequence+$2 WHERE id=$1",
      [e.id, c.quantity],
    );
    await audit(tx, a, "preprint_batch_created", "preprint_batch", batch.id, {
      quantity: c.quantity,
      unit_price_cop: phase.price_cop,
      assigned_to: c.assigned_to,
    });
    return { batch_id: batch.id };
  }
  if (c.action === "preprint_block_selection") {
    await permit(tx, a, c.event_id, "manage");
    await lockEvent(tx, c.event_id);
    const rows = (
      await tx.query(
        "SELECT id,batch_id,status FROM preprinted_tickets WHERE event_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",
        [c.event_id, c.ticket_ids],
      )
    ).rows;
    if (rows.length !== c.ticket_ids.length)
      fail(
        "Hay boletas ajenas al evento o que ya no existen. Actualiza la selección",
        409,
      );
    if (rows.some((p) => p.status !== "stock"))
      fail(
        "Solo se desactivan boletas sin activar. La selección contiene boletas vendidas o desactivadas; actualiza el inventario",
        409,
      );
    await tx.query(
      "UPDATE preprinted_tickets SET status='blocked',blocked_by=$2,blocked_at=now(),block_reason=$3 WHERE id=ANY($1::uuid[])",
      [c.ticket_ids, a.id, c.reason],
    );
    for (const batchId of new Set(rows.map((p) => p.batch_id)))
      await audit(tx, a, "preprint_blocked", "preprint_batch", batchId, {
        quantity: rows.filter((p) => p.batch_id === batchId).length,
        reason: c.reason,
        ticket_ids: rows.filter((p) => p.batch_id === batchId).map((p) => p.id),
        selected: true,
      });
    return { blocked: rows.length };
  }
  if (c.action === "preprint_activate_selection") {
    const event = await lockEvent(tx, c.event_id);
    const batch = await one(
      tx,
      "SELECT * FROM preprint_batches WHERE id=$1 AND event_id=$2 FOR UPDATE",
      [c.batch_id, c.event_id],
    );
    await allowed(tx, a, batch);
    activationMethod(batch, c.method);
    if (isCourtesyPreprint(batch)) await permit(tx, a, c.event_id, "manage");
    const selected = (
      await tx.query(
        `${lookupSql} WHERE p.batch_id=$1 AND p.id=ANY($2::uuid[]) ORDER BY p.id FOR UPDATE OF p`,
        [batch.id, c.ticket_ids],
      )
    ).rows;
    if (selected.length !== c.ticket_ids.length)
      fail("Hay boletas que no pertenecen a este lote", 409);
    const prior = (
      await tx.query(
        "SELECT actor_id,entity_id,safe_metadata FROM audit_logs WHERE action='preprint_batch_activated' AND safe_metadata->>'request_key'=$1",
        [c.idempotency_key],
      )
    ).rows[0];
    if (prior) {
      const m = prior.safe_metadata;
      if (
        prior.actor_id !== a.id ||
        prior.entity_id !== batch.id ||
        m.ticket_ids.length !== selected.length ||
        m.ticket_ids.some((id: string) => !c.ticket_ids.includes(id))
      )
        fail("Solicitud de venta ya utilizada", 409);
      if (
        (
          await tx.query("SELECT id FROM orders WHERE id=ANY($1::uuid[])", [
            m.order_ids,
          ])
        ).rows.length !== m.order_ids.length
      )
        fail(
          "Esta operación fue retirada; revisa su historial y no vuelvas a cobrarla",
          410,
        );
      return {
        order_id: m.order_ids[0],
        order_ids: m.order_ids,
        quantity: selected.length,
        already_processed: true,
      };
    }
    if (selected.some((p) => p.status !== "stock"))
      fail(
        "Una boleta ya fue activada o está desactivada. Actualiza el inventario; no vuelvas a cobrarla.",
        409,
      );
    selected.sort((a, b) => a.event_sequence - b.event_sequence);
    const size = preprintOrderSize(
        event.max_tickets_per_order,
        batch.unit_price_cop,
      ),
      chunks: Row[][] = [];
    for (let i = 0; i < selected.length; i += size)
      chunks.push(selected.slice(i, i + size));
    const keys = chunks.map((_, index) => {
      if (!index) return c.idempotency_key;
      const bytes = createHash("sha256")
        .update(`preprint-sale:${c.idempotency_key}:${index}`)
        .digest()
        .subarray(0, 16);
      bytes[6] = (bytes[6] & 15) | 80;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = bytes.toString("hex");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    });
    if (
      (
        await tx.query(
          "SELECT 1 FROM orders WHERE idempotency_key=ANY($1::uuid[]) LIMIT 1",
          [keys],
        )
      ).rows.length
    )
      fail("Solicitud de venta ya utilizada", 409);
    const orderIds: string[] = [];
    for (let index = 0; index < chunks.length; index++) {
      const part = chunks[index],
        ids = part.map((p) => p.id);
      await tx.query("SELECT set_config('app.preprint_activations',$1,true)", [
        "{" + ids.join(",") + "}",
      ]);
      const sale: Extract<Command, { action: "sell" }> = {
        action: "sell",
        event_id: c.event_id,
        items: [
          { ticket_type_id: batch.ticket_type_id, quantity: part.length },
        ],
        method: c.method,
        reason: isCourtesyPreprint(batch)
          ? `Lote de cortesía: ${batch.name}`
          : undefined,
        reference: c.reference,
        verified: c.verified,
        idempotency_key: keys[index],
        demographics_consent: false,
      };
      const result = await createOrder(tx, a, sale, {
        ...batch,
        records: part,
      });
      orderIds.push(result.order_id);
      await tx.query(
        `UPDATE preprinted_tickets p SET status='activated',activated_ticket_id=t.id,activated_by=$2,activated_at=now()
        FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$3 AND p.id=ANY($1::uuid[]) AND t.credential_hash=p.credential_hash`,
        [ids, a.id, result.order_id],
      );
    }
    await audit(tx, a, "preprint_batch_activated", "preprint_batch", batch.id, {
      request_key: c.idempotency_key,
      order_id: orderIds[0],
      order_ids: orderIds,
      quantity: selected.length,
      total_cop: selected.length * batch.unit_price_cop,
      ticket_ids: c.ticket_ids,
    });
    return {
      order_id: orderIds[0],
      order_ids: orderIds,
      quantity: selected.length,
    };
  }
  if (c.action === "preprint_lookup" || c.action === "preprint_activate") {
    const initial = await one(tx, `${lookupSql} WHERE p.credential_hash=$1`, [
      hash(c.credential.replace(/^pc:/, "")),
    ]);
    await lockEvent(tx, initial.event_id);
    const p = await one(tx, `${lookupSql} WHERE p.id=$1 FOR UPDATE OF p,b`, [
      initial.id,
    ]);
    await allowed(tx, a, p);
    if (c.action === "preprint_lookup") return safe(p);
    activationMethod(p, c.method);
    if (isCourtesyPreprint(p)) await permit(tx, a, p.event_id, "manage");
    const metadata = {
      event_id: p.event_id,
      visible_number: p.visible_number,
      event_sequence: p.event_sequence,
      unit_price_cop: p.unit_price_cop,
      complimentary: isCourtesyPreprint(p),
      type_name: p.type_name,
    };
    if (p.status === "activated") {
      const original = await one(
        tx,
        "SELECT o.id,o.created_by,o.idempotency_key FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id WHERE t.id=$1",
        [p.activated_ticket_id],
      );
      if (
        original.created_by === a.id &&
        original.idempotency_key === c.idempotency_key
      )
        return { order_id: original.id, already_processed: true, ...metadata };
      fail("Esta boleta ya fue vendida y activada. No vuelvas a cobrarla", 409);
    }
    if (p.status !== "stock")
      fail("La boleta está bloqueada y no se puede activar", 409);
    // A different sale may never be mistaken for an activation by reusing its key.
    if (
      (
        await tx.query("SELECT 1 FROM orders WHERE idempotency_key=$1", [
          c.idempotency_key,
        ])
      ).rows.length
    )
      fail("Solicitud de venta ya utilizada", 409);
    const sale = commands.parse({
      ...c,
      action: "sell",
      reason: isCourtesyPreprint(p)
        ? `Lote de cortesía: ${p.batch_name}`
        : undefined,
      event_id: p.event_id,
      items: [{ ticket_type_id: p.ticket_type_id, quantity: 1 }],
      demographics_consent: false,
    });
    if (sale.action !== "sell") fail("Solicitud inválida");
    await tx.query("SELECT set_config('app.preprint_activation',$1,true)", [
      p.id,
    ]);
    const result = await createOrder(tx, a, sale, p);
    const ticket = await one(
      tx,
      "SELECT t.id FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
      [result.order_id],
    );
    await tx.query(
      "UPDATE preprinted_tickets SET status='activated',activated_ticket_id=$2,activated_by=$3,activated_at=now() WHERE id=$1",
      [p.id, ticket.id, a.id],
    );
    await audit(tx, a, "preprint_activated", "preprinted_ticket", p.id, {
      order_id: result.order_id,
    });
    return { ...result, ...metadata };
  }
  if (
    c.action === "preprint_block" ||
    c.action === "preprint_assign" ||
    c.action === "preprint_delete"
  ) {
    await permit(tx, a, c.event_id, "manage");
    await lockEvent(tx, c.event_id);
    const batch = await one(
      tx,
      "SELECT * FROM preprint_batches WHERE id=$1 AND event_id=$2 FOR UPDATE",
      [c.batch_id, c.event_id],
    );
    if (c.action === "preprint_delete") {
      const rows = (
        await tx.query(
          "SELECT id,status,visible_number,event_sequence FROM preprinted_tickets WHERE batch_id=$1 AND ($2::uuid IS NULL OR id=$2) ORDER BY id FOR UPDATE",
          [batch.id, c.ticket_id ?? null],
        )
      ).rows;
      if (!rows.length) fail("No hay boletas para eliminar", 404);
      if (rows.some((p) => p.status === "activated"))
        fail(
          "Hay boletas vendidas en esta selección. No se pueden eliminar: anúlalas desde Ventas y entradas",
          409,
        );
      // Copy only public identifiers into immutable audit; never retain their secret credential here.
      await audit(tx, a, "preprint_deleted", "preprint_batch", batch.id, {
        quantity: rows.length,
        ticket_id: c.ticket_id ?? null,
        numbers: rows.map((p) => p.visible_number),
        reason: c.reason,
      });
      await tx.query(
        "DELETE FROM preprinted_tickets WHERE id=ANY($1::uuid[])",
        [rows.map((p) => p.id)],
      );
      const remains = (
        await tx.query(
          "SELECT 1 FROM preprinted_tickets WHERE batch_id=$1 LIMIT 1",
          [batch.id],
        )
      ).rows.length;
      if (!remains) {
        await tx.query(
          "INSERT INTO preprint_batch_deletions(batch_id,request_key,event_id,created_by,deleted_by,reason) VALUES($1,$2,$3,$4,$5,$6)",
          [
            batch.id,
            batch.request_key,
            batch.event_id,
            batch.created_by,
            a.id,
            c.reason,
          ],
        );
        await tx.query("DELETE FROM preprint_batches WHERE id=$1", [batch.id]);
      }
      return { deleted: rows.length, batch_deleted: !remains };
    }
    if (c.action === "preprint_assign") {
      await assignee(tx, c.assigned_to, c.event_id);
      await tx.query("UPDATE preprint_batches SET assigned_to=$2 WHERE id=$1", [
        c.batch_id,
        c.assigned_to,
      ]);
      await audit(tx, a, "preprint_assigned", "preprint_batch", c.batch_id, {
        assigned_to: c.assigned_to,
      });
      return {};
    }
    const blocked = (
      await tx.query(
        `UPDATE preprinted_tickets SET status='blocked',blocked_by=$3,blocked_at=now(),block_reason=$4
      WHERE batch_id=$1 AND status='stock' AND ($2::uuid IS NULL OR id=$2) RETURNING id`,
        [c.batch_id, c.ticket_id ?? null, a.id, c.reason],
      )
    ).rows;
    if (!blocked.length)
      fail(
        "No hay boletas sin activar para bloquear. Las vendidas se anulan desde Ventas y entradas",
      );
    await audit(tx, a, "preprint_blocked", "preprint_batch", c.batch_id, {
      quantity: blocked.length,
      reason: c.reason,
      ticket_id: c.ticket_id ?? null,
    });
    return { blocked: blocked.length };
  }
  if (c.action === "preprint_print_request") {
    const rows = (
      await tx.query(
        `${lookupSql} WHERE p.id=ANY($1::uuid[]) ORDER BY p.event_id,p.id`,
        [c.ticket_ids],
      )
    ).rows;
    if (rows.length !== c.ticket_ids.length)
      fail("Boletas no encontradas", 404);
    for (const event of [...new Set(rows.map((p) => p.event_id))].sort())
      await lockEvent(tx, event);
    const locked = (
      await tx.query(
        `${lookupSql} WHERE p.id=ANY($1::uuid[]) ORDER BY p.event_id,p.id FOR UPDATE OF p,b`,
        [c.ticket_ids],
      )
    ).rows;
    for (const batch of [
      ...new Map(locked.map((p) => [p.batch_id, p])).values(),
    ])
      await allowed(tx, a, batch);
    if (locked.some((p) => p.status !== "stock"))
      fail(
        "Solo puedes imprimir boletas sin activar. Las vendidas se reimprimen desde su orden",
      );
    const jobs = (
      await tx.query(
        `INSERT INTO preprint_print_jobs(preprinted_ticket_id,operator_id,status,is_reprint,visible_number)
      SELECT p.id,$2,'requested',EXISTS(SELECT 1 FROM preprint_print_jobs j WHERE j.preprinted_ticket_id=p.id),p.visible_number
      FROM preprinted_tickets p WHERE p.id=ANY($1::uuid[]) RETURNING id AS job_id,preprinted_ticket_id`,
        [c.ticket_ids, a.id],
      )
    ).rows;
    await audit(
      tx,
      a,
      "preprint_print_requested",
      "preprint_batch",
      rows[0].batch_id,
      { quantity: jobs.length },
    );
    return { jobs };
  }
  if (c.action === "preprint_print_results") {
    const jobs = (
      await tx.query(
        "SELECT j.id,j.status,p.event_id FROM preprint_print_jobs j JOIN preprinted_tickets p ON p.id=j.preprinted_ticket_id WHERE j.id=ANY($1::uuid[]) AND j.operator_id=$2 ORDER BY j.id FOR UPDATE OF j",
        [c.job_ids, a.id],
      )
    ).rows;
    if (jobs.length !== c.job_ids.length)
      fail("Hay trabajos de impresión que no pertenecen a tu sesión", 403);
    for (const eventId of [...new Set(jobs.map((j) => j.event_id))])
      await permit(tx, a, eventId, "sell");
    if (
      jobs.some(
        (j) =>
          ["confirmed", "failed"].includes(j.status) && j.status !== c.status,
      )
    )
      fail("Hay trabajos de impresión terminados con otro resultado", 409);
    const changed = (
      await tx.query(
        "UPDATE preprint_print_jobs SET status=$2 WHERE id=ANY($1::uuid[]) AND status<>$2 RETURNING id",
        [c.job_ids, c.status],
      )
    ).rows;
    if (changed.length)
      await audit(
        tx,
        a,
        "preprint_print_results",
        "preprint_print_job",
        jobs[0].id,
        { quantity: changed.length, status: c.status, job_ids: c.job_ids },
      );
    return { quantity: jobs.length };
  }
  if (c.action === "preprint_print_result") {
    const j = await one(
      tx,
      "SELECT * FROM preprint_print_jobs WHERE id=$1 AND operator_id=$2 FOR UPDATE",
      [c.job_id, a.id],
    );
    if (["confirmed", "failed"].includes(j.status)) fail("Trabajo terminado");
    await tx.query("UPDATE preprint_print_jobs SET status=$2 WHERE id=$1", [
      j.id,
      c.status,
    ]);
    await audit(tx, a, "preprint_print_result", "preprint_print_job", j.id, {
      status: c.status,
    });
    return {};
  }
  return fail("Operación de preimpresión desconocida");
}

export async function preprintInventory(
  db: DB,
  a: Actor,
  eventId: string,
  batchId?: string,
) {
  return db.transaction(async (tx) => {
    await permit(tx, a, eventId, "sell");
    const manager = await can(tx, a, eventId, "manage");
    const batches = (
      await tx.query(
        `SELECT b.id,b.name,b.type_name,b.phase_name,b.pricing_phase_id,b.unit_price_cop,b.quantity,b.assigned_to,b.created_at,r.name AS assigned_name,
      count(*) FILTER(WHERE p.status='stock')::int AS stock,count(*) FILTER(WHERE p.status='blocked')::int AS blocked,
      count(*) FILTER(WHERE p.status='activated')::int AS activated,count(*) FILTER(WHERE t.status='used')::int AS used,
      min(p.event_sequence)::int AS first_sequence,max(p.event_sequence)::int AS last_sequence,(b.quantity-count(*))::int AS deleted_count
      FROM preprint_batches b JOIN preprinted_tickets p ON p.batch_id=b.id LEFT JOIN profiles r ON r.id=b.assigned_to LEFT JOIN tickets t ON t.id=p.activated_ticket_id
      WHERE b.event_id=$1 AND ($2::boolean OR b.assigned_to IS NULL OR b.assigned_to=$3)
      GROUP BY b.id,r.name ORDER BY b.created_at DESC`,
        [eventId, manager, a.id],
      )
    ).rows.map((b): Row => ({ ...b, complimentary: isCourtesyPreprint(b) }));
    const tickets = (
      await tx.query(
        `SELECT p.id,p.batch_id,p.event_sequence,p.visible_number,p.status,p.activated_at,p.blocked_at,
      t.status AS ticket_status,r.name AS activated_name FROM preprinted_tickets p JOIN preprint_batches b ON b.id=p.batch_id
      LEFT JOIN tickets t ON t.id=p.activated_ticket_id LEFT JOIN profiles r ON r.id=p.activated_by
      WHERE b.event_id=$1 AND ($2::boolean OR b.assigned_to IS NULL OR b.assigned_to=$3) AND ($4::uuid IS NULL OR b.id=$4) ORDER BY p.event_sequence DESC LIMIT 1000`,
        [eventId, manager, a.id, batchId ?? null],
      )
    ).rows;
    const sellers = manager
      ? (
          await tx.query(
            `SELECT p.id,p.name FROM profiles p WHERE p.deleted_at IS NULL AND
      (EXISTS(SELECT 1 FROM platform_admins g WHERE g.user_id=p.id) OR EXISTS(SELECT 1 FROM events e JOIN organization_members m ON m.organization_id=e.organization_id WHERE e.id=$1 AND m.user_id=p.id)
       OR EXISTS(SELECT 1 FROM event_staff s WHERE s.event_id=$1 AND s.user_id=p.id AND s.active AND s.role IN ('box_office','organizer'))) ORDER BY p.name`,
            [eventId],
          )
        ).rows
      : [];
    return { batches, tickets, sellers, manager };
  });
}
export async function preprintDocument(
  db: DB,
  a: Actor,
  batchId: string,
  page?: { after: number; limit: number },
) {
  return db.transaction(async (tx) => {
    const b = await one(tx, "SELECT * FROM preprint_batches WHERE id=$1", [
      batchId,
    ]);
    await allowed(tx, a, b);
    const event = await one(tx, "SELECT * FROM events WHERE id=$1", [
      b.event_id,
    ]);
    const art = (
      await tx.query(
        "SELECT image_png,caption FROM event_ticket_art WHERE event_id=$1",
        [event.id],
      )
    ).rows[0];
    if (art) {
      event.ticket_art_data_url = `data:image/png;base64,${Buffer.from(art.image_png).toString("base64")}`;
      event.ticket_art_caption = art.caption;
    }
    const tickets = (
      await tx.query(
        "SELECT * FROM preprinted_tickets WHERE batch_id=$1 AND status='stock' AND event_sequence>$2 ORDER BY event_sequence LIMIT $3",
        [b.id, page?.after ?? 0, page ? page.limit + 1 : 301],
      )
    ).rows.map((p) => ({
      ...safe({
        ...p,
        ...{
          type_name: b.type_name,
          phase_name: b.phase_name,
          pricing_phase_id: b.pricing_phase_id,
          unit_price_cop: b.unit_price_cop,
        },
      }),
      preprinted: true,
      security_serial: p.security_serial,
      credential: `pc:${decrypt(p.credential_encrypted)}`,
    }));
    const hasMore = !!page && tickets.length > page.limit;
    if (hasMore) tickets.pop();
    const total = (
      await one(
        tx,
        "SELECT count(*)::int AS n FROM preprinted_tickets WHERE batch_id=$1 AND status='stock'",
        [b.id],
      )
    ).n;
    return {
      total_pending: total,
      has_more: hasMore,
      next_after_sequence: hasMore ? tickets.at(-1)!.event_sequence : null,
      event,
      tickets,
      order: { id: b.id, status: "preprinted", total_cop: 0, buyer_name: null },
      share: "",
      batch_name: b.name,
      preprinted: true,
      can_delete_batch: !(
        await tx.query(
          "SELECT 1 FROM preprinted_tickets WHERE batch_id=$1 AND status='activated' LIMIT 1",
          [b.id],
        )
      ).rows.length,
    };
  });
}
