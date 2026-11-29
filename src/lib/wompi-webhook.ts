import { NextResponse } from "next/server";
import { database } from "@/lib/db";
import { verifyWebhook, transaction } from "@/lib/wompi";
import { settle, fail } from "@/lib/service";
import { jsonBody, errorResponse } from "@/lib/http";
import { orderWompi } from "@/lib/organization-wompi";
import { one } from "@/lib/service";
import { z } from "zod";
import { hash } from "./crypto";
export async function receiveWompi(
  req: Request,
  accountId?: string,
  organizationId?: string,
) {
  try {
    const db = await database();
    const body = await jsonBody(req);
    // Reference is only an untrusted routing hint. It cannot approve a payment:
    // the selected order's secret and authenticated provider response must agree.
    const hint = z
      .object({
        data: z.object({
          transaction: z.object({ reference: z.string().startsWith("PC-") }),
        }),
      })
      .parse(body).data.transaction.reference;
    const orderId = z.uuid().parse(hint.slice(3));
    // Acknowledging a retired reference never approves a payment or issues a ticket.
    if (
      (
        await db.query(
          "SELECT 1 FROM retired_operation_keys WHERE kind='payment_reference' AND key_hash=$1",
          [hash(hint)],
        )
      ).rows.length
    )
      return NextResponse.json({ received: true });
    const payment = await one(
      db,
      "SELECT p.wompi_account_id,e.organization_id FROM payments p JOIN orders o ON o.id=p.order_id JOIN events e ON e.id=o.event_id WHERE p.order_id=$1 AND p.provider='wompi'",
      [orderId],
    );
    const routeOrg =
      organizationId ??
      (accountId
        ? (
            await one(
              db,
              "SELECT organization_id FROM organization_wompi_accounts WHERE id=$1",
              [accountId],
            )
          ).organization_id
        : null);
    if (
      routeOrg
        ? payment.organization_id !== routeOrg
        : !!payment.wompi_account_id
    )
      fail("El pago pertenece a otro comercio", 401);
    const credentials = await orderWompi(db, orderId);
    const event = verifyWebhook(body, credentials.eventsSecret);
    // Reference/currency are not necessarily signed by Wompi. Always reconcile with its authenticated API.
    const p = await transaction(event.data.transaction.id, credentials);
    if (p.reference !== hint)
      fail("Referencia Wompi no coincide con la orden", 401);
    const result = await db.transaction(async (tx) => {
      if (
        (
          await tx.query(
            "SELECT 1 FROM retired_operation_keys WHERE kind='payment_reference' AND key_hash=$1",
            [hash(hint)],
          )
        ).rows.length
      )
        return { received: true };
      const current = await one(
        tx,
        "SELECT p.wompi_account_id,e.organization_id FROM payments p JOIN orders o ON o.id=p.order_id JOIN events e ON e.id=o.event_id WHERE p.order_id=$1 AND p.provider='wompi'",
        [orderId],
      );
      if (
        current.wompi_account_id !== payment.wompi_account_id ||
        current.organization_id !== payment.organization_id
      )
        fail("El pago pertenece a otro comercio", 401);
      const key = payment.wompi_account_id
        ? `${payment.wompi_account_id}:${p.id}:${p.status}`
        : `${p.id}:${p.status}`;
      const inserted = await tx.query(
        "INSERT INTO payment_webhook_events(provider,deduplication_key,processing_status) VALUES('wompi',$1,'processing') ON CONFLICT DO NOTHING RETURNING id",
        [key],
      );
      if (!inserted.rows.length) return { duplicate: true };
      const r = await settle(tx, {
        orderId,
        transactionId: p.id,
        amount: p.amount_in_cents,
        currency: p.currency,
        status: p.status,
      });
      await tx.query(
        "UPDATE payment_webhook_events SET processing_status='processed',processed_at=now() WHERE deduplication_key=$1",
        [key],
      );
      return r;
    });
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
