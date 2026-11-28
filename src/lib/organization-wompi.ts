import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { Tx } from "./db";
import { admin, audit, fail, one, type Actor } from "./service";
import { encrypt, decrypt } from "./crypto";
import {
  environment,
  platformCredentials,
  type WompiCredentials,
} from "./wompi";

export const organizationWompiInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    display_name: z.string().trim().min(2).max(100),
    publicKey: z.string().trim().min(12).max(250),
    privateKey: z.string().trim().min(12).max(250),
    eventsSecret: z.string().trim().min(12).max(250),
    integritySecret: z.string().trim().min(12).max(250),
  }),
  z.object({
    action: z.literal("enable"),
    account_id: z.uuid(),
    webhook_configured: z.literal(true),
  }),
  z.object({ action: z.literal("pause") }),
]);
export async function permitOrganizationPayments(
  tx: Tx,
  actor: Actor,
  orgId: string,
) {
  const profile = await one(tx, "SELECT deleted_at FROM profiles WHERE id=$1", [
    actor.id,
  ]);
  if (profile.deleted_at) fail("Cuenta no disponible", 401);
  if (
    !(await admin(tx, actor)) &&
    !(
      await tx.query(
        "SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2",
        [orgId, actor.id],
      )
    ).rows.length
  )
    fail(
      "Solo administradores de esta organización pueden configurar sus pagos",
      403,
    );
  await one(tx, "SELECT id FROM organizations WHERE id=$1", [orgId]);
}
export function validateMerchantKeys(keys: WompiCredentials) {
  const env = environment();
  const expected = {
    publicKey: `pub_${env}_`,
    privateKey: `prv_${env}_`,
    eventsSecret: `${env}_events_`,
    integritySecret: `${env}_integrity_`,
  };
  for (const [name, prefix] of Object.entries(expected))
    if (!keys[name as keyof typeof expected].startsWith(prefix))
      fail(
        "Las cuatro llaves deben corresponder al mismo ambiente Wompi de este servidor",
      );
}
export async function accountCredentials(
  tx: Tx,
  id: string,
): Promise<WompiCredentials> {
  const row = await one(
    tx,
    "SELECT * FROM organization_wompi_accounts WHERE id=$1",
    [id],
  );
  if (row.environment !== environment())
    fail("Comercio Wompi de otro ambiente", 503);
  const data = JSON.parse(decrypt(row.encrypted_credentials));
  if (
    data.purpose !== "organization-wompi-v1" ||
    data.id !== id ||
    data.organization_id !== row.organization_id ||
    data.environment !== row.environment
  )
    fail("Configuración Wompi inválida", 503);
  return {
    ...data.keys,
    accountId: row.id,
    organizationId: row.organization_id,
    environment: row.environment,
  };
}
export async function orderWompi(tx: Tx, orderId: string) {
  const row = await one(
    tx,
    "SELECT p.wompi_account_id,e.organization_id FROM payments p JOIN orders o ON o.id=p.order_id JOIN events e ON e.id=o.event_id WHERE o.id=$1 AND p.provider='wompi'",
    [orderId],
  );
  if (!row.wompi_account_id) return platformCredentials();
  const keys = await accountCredentials(tx, row.wompi_account_id);
  if (keys.organizationId !== row.organization_id)
    fail("Comercio Wompi no corresponde a la organización", 503);
  return keys;
}
export async function organizationPaymentAccount(
  tx: Tx,
  orgId: string,
): Promise<string | null> {
  // Serialize reservation and configuration changes for this organization.
  await tx.query("SELECT id FROM organizations WHERE id=$1 FOR UPDATE", [
    orgId,
  ]);
  const settings = (
    await tx.query(
      "SELECT * FROM organization_wompi_settings WHERE organization_id=$1",
      [orgId],
    )
  ).rows[0];
  if (!settings || settings.mode === "disabled")
    fail("Esta organización aún no tiene habilitados los pagos online", 503);
  if (settings.mode === "platform") return null;
  const account = await one(
    tx,
    "SELECT organization_id,environment FROM organization_wompi_accounts WHERE id=$1",
    [settings.account_id],
  );
  if (
    account.organization_id !== orgId ||
    account.environment !== environment()
  )
    fail("Revisa el comercio Wompi de esta organización", 503);
  return settings.account_id;
}
export async function saveOrganizationWompi(
  tx: Tx,
  actor: Actor,
  orgId: string,
  input: unknown,
) {
  await permitOrganizationPayments(tx, actor, orgId);
  const command = organizationWompiInput.parse(input);
  await tx.query("SELECT id FROM organizations WHERE id=$1 FOR UPDATE", [
    orgId,
  ]);
  if (command.action === "save") {
    const { action: _action, display_name, ...keys } = command;
    void _action;
    validateMerchantKeys({ ...keys, environment: environment() });
    const id = randomUUID();
    const encrypted = encrypt(
      JSON.stringify({
        purpose: "organization-wompi-v1",
        id,
        organization_id: orgId,
        environment: environment(),
        keys,
      }),
    );
    await tx.query(
      "INSERT INTO organization_wompi_accounts(id,organization_id,environment,display_name,public_key,encrypted_credentials,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        id,
        orgId,
        environment(),
        display_name,
        keys.publicKey,
        encrypted,
        actor.id,
      ],
    );
    await tx.query(
      "INSERT INTO organization_wompi_settings(organization_id,mode,account_id) VALUES($1,'disabled',$2) ON CONFLICT(organization_id) DO UPDATE SET mode='disabled',account_id=$2",
      [orgId, id],
    );
    await audit(tx, actor, "organization_wompi_saved", "organization", orgId, {
      account_id: id,
      environment: environment(),
    });
  } else {
    const settings = await one(
      tx,
      "SELECT * FROM organization_wompi_settings WHERE organization_id=$1",
      [orgId],
    );
    if (command.action === "enable") {
      if (!settings.account_id) fail("Primero guarda las llaves del comercio");
      if (settings.account_id !== command.account_id)
        fail("La configuración cambió. Actualiza antes de activar", 409);
      const keys = await accountCredentials(tx, settings.account_id);
      if (keys.organizationId !== orgId)
        fail("Comercio de otra organización", 403);
    }
    await tx.query(
      "UPDATE organization_wompi_settings SET mode=$2 WHERE organization_id=$1",
      [orgId, command.action === "enable" ? "account" : "disabled"],
    );
    await audit(
      tx,
      actor,
      command.action === "enable"
        ? "organization_wompi_enabled"
        : "organization_wompi_paused",
      "organization",
      orgId,
    );
  }
  return { ok: true };
}
