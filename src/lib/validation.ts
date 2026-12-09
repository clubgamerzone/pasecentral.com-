import { z } from "zod";
import { gender, ageBand } from "./account-rules";
const id = z.string().uuid();
const money = z.coerce.number().int().min(0).max(100000000);
const text = z.string().trim().min(1).max(300);
const date = z.string().datetime({ offset: true });
const eventCapacity = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.coerce.number().int().min(1).max(1000000).nullable(),
);
const ticketLimit = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.coerce.number().int().min(1).max(1000000).nullable(),
);
const typeCapacity = (minimum: number) =>
  z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    z.coerce.number().int().min(minimum).max(1000000).nullable(),
  );
const items = z
  .array(
    z.object({
      ticket_type_id: id,
      quantity: z.coerce.number().int().min(1).max(20),
      attendees: z
        .array(
          z.object({
            gender: z
              .enum(["female", "male", "other", "prefer_not_to_say"])
              .nullable()
              .default(null),
            age_band: z
              .enum([
                "0_5",
                "6_12",
                "13_17",
                "18_24",
                "25_34",
                "35_44",
                "45_54",
                "55_64",
                "65_plus",
              ])
              .nullable()
              .default(null),
          }),
        )
        .max(20)
        .optional(),
    }),
  )
  .min(1)
  .max(10);
export const commands = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("admin_gift_assign"),
    transfer_id: id,
    recipient_user_id: id,
    admission_age_confirmed: z.literal(true),
    reason: text.min(5),
  }),
  z.object({
    action: z.literal("admin_gift_correct"),
    transfer_id: id,
    recipient_email: z.email().max(254),
    reason: text.min(5),
  }),
  z.object({
    action: z.literal("admin_gift_cancel"),
    transfer_id: id,
    reason: text.min(5),
  }),
  z.object({
    action: z.literal("admin_gift_resend"),
    transfer_id: id,
    renew_qr: z.boolean().default(false),
    reason: text.min(5),
  }),
  z.object({
    action: z.literal("order_test_classification"),
    order_id: id,
    is_test: z.boolean(),
    reason: text,
  }),
  z.object({
    action: z.literal("organization_save"),
    organization_id: id.optional(),
    name: text,
  }),
  z.object({
    action: z.literal("transfer_create"),
    ticket_ids: z.array(id).min(1).max(100),
    recipient_email: z.email().max(254),
  }),
  z.object({
    action: z.literal("transfer_resolve"),
    transfer_id: id,
    accept: z.boolean(),
    admission_age_confirmed: z.boolean().default(false),
  }),
  z.object({ action: z.literal("transfer_cancel"), transfer_id: id }),
  z.object({
    action: z.literal("update_phase"),
    event_id: id,
    phase_id: id,
    name: text,
    channel: z.enum(["web", "box_office", "both"]),
    price_cop: money,
    starts_at: date,
    ends_at: date.nullable(),
  }),
  z.object({
    action: z.literal("update_event"),
    event_id: id,
    title: text,
    description: z.string().max(5000),
    venue_name: text,
    address: text,
    starts_at: date,
    ends_at: date.nullable().default(null),
    admission_starts_at: date,
    admission_ends_at: date.nullable().default(null),
    capacity: eventCapacity,
    max_tickets_per_order: ticketLimit.optional(),
    max_active_tickets_per_user: ticketLimit.optional(),
    minimum_age: z.coerce.number().int().min(0).max(100).default(18),
  }),
  z.object({
    action: z.literal("update_type"),
    event_id: id,
    ticket_type_id: id,
    name: text,
    capacity: typeCapacity(0),
  }),
  z.object({ action: z.literal("event_cover"), event_id: id, image_id: id }),
  z.object({
    action: z.literal("profile_update"),
    name: z.string().trim().min(1).max(150),
    phone: z.string().trim().max(30).default(""),
    bio: z.string().trim().max(1000).default(""),
    gender: gender.nullable().optional(),
    age_band: ageBand.nullable().optional(),
  }),
  z.object({
    action: z.literal("invite_create"),
    email: z.email().max(254),
    name: z.string().trim().min(1).max(150),
    role: z.enum([
      "platform_admin",
      "organizer",
      "box_office",
      "access_staff",
      "data_viewer",
    ]),
    include_access: z.boolean().default(false),
    event_ids: z.array(id).max(100).default([]),
  }),
  z.object({ action: z.literal("invite_resend"), invitation_id: id }),
  z.object({ action: z.literal("invite_revoke"), invitation_id: id }),
  z.object({ action: z.literal("invite_accept_pending"), invitation_id: id }),
  z.object({
    action: z.literal("invite_accept"),
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  }),
  z.object({
    action: z.literal("create_event"),
    organization_id: id,
    title: text,
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(100),
    description: z.string().max(5000),
    venue_name: text,
    address: text,
    starts_at: date,
    ends_at: date.nullable().default(null),
    admission_starts_at: date,
    admission_ends_at: date.nullable().default(null),
    capacity: eventCapacity,
    max_tickets_per_order: ticketLimit.default(null),
    max_active_tickets_per_user: ticketLimit.default(null),
    minimum_age: z.coerce.number().int().min(0).max(100).default(18),
  }),
  z.object({
    action: z.literal("event_status"),
    event_id: id,
    status: z.enum([
      "draft",
      "published",
      "sales_closed",
      "finished",
      "cancelled",
    ]),
  }),
  z.object({
    action: z.literal("add_type"),
    event_id: id,
    name: text,
    capacity: typeCapacity(1),
  }),
  z.object({
    action: z.literal("add_phase"),
    event_id: id,
    ticket_type_id: id,
    name: text,
    channel: z.enum(["web", "box_office", "both"]),
    price_cop: money,
    starts_at: date,
    ends_at: date.nullable(),
  }),
  z.object({
    action: z.literal("phase_active"),
    event_id: id,
    phase_id: id,
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("team_update"),
    user_id: id,
    name: z.string().trim().min(1).max(150).optional(),
    platform_admin: z.boolean().optional(),
    assignments: z
      .array(
        z.object({
          event_id: id,
          roles: z
            .array(
              z.enum([
                "organizer",
                "box_office",
                "access_staff",
                "data_viewer",
              ]),
            )
            .max(4)
            .refine(
              (roles) => !roles.includes("data_viewer") || roles.length === 1,
              "Visual de datos no se combina con permisos de trabajo en el mismo evento",
            ),
        }),
      )
      .max(100),
  }),
  z.object({
    action: z.literal("staff"),
    event_id: id,
    user_id: id,
    role: z.enum(["box_office", "access_staff", "organizer", "data_viewer"]),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("member"),
    organization_id: id,
    user_id: id,
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("reserve"),
    demographics_consent: z.boolean().default(false),
    is_gift: z.boolean().default(false),
    gift_email: z.email().max(254).optional(),
    admission_age_confirmed: z.boolean().default(false),
    event_id: id,
    items,
    buyer_name: text,
    buyer_email: z.email().max(254),
    buyer_phone: z.string().max(30).optional(),
    buyer_category: z.string().max(100).optional(),
    idempotency_key: id,
  }),
  z.object({
    action: z.literal("sell"),
    demographics_consent: z.boolean().default(false),
    event_id: id,
    items,
    buyer_name: z.string().max(300).optional(),
    buyer_email: z.union([z.email().max(254), z.literal("")]).optional(),
    buyer_phone: z.string().max(30).optional(),
    buyer_category: z.string().max(100).optional(),
    method: z.enum(["cash", "transfer", "complimentary"]),
    reference: z.string().max(300).optional(),
    verified: z.boolean().optional(),
    reason: z.string().max(500).optional(),
    idempotency_key: id,
  }),
  z.object({ action: z.literal("demo_payment"), order_id: id }),
  z.object({ action: z.literal("checkout"), order_id: id }),
  z.object({
    action: z.literal("reconcile"),
    order_id: id,
    transaction_id: text,
  }),
  z.object({
    action: z.literal("scan_auto"),
    credential: z.string().trim().min(1).max(1000),
    request_id: id,
    device_id: text,
    gate_label: text,
  }),
  z.object({
    action: z.literal("checkin"),
    event_id: id,
    credential: z.string().min(1).max(1000),
    request_id: id,
    device_id: text,
    gate_label: text,
  }),
  z.object({
    action: z.literal("manual_checkin"),
    event_id: id,
    ticket_id: id,
    request_id: id,
    device_id: text,
    gate_label: text,
    reason: z.string().min(5).max(500),
  }),
  z.object({
    action: z.literal("post_event_attendance"),
    event_id: id,
    ticket_ids: z
      .array(id)
      .min(1)
      .max(200)
      .refine((ids) => new Set(ids).size === ids.length, "No repitas boletas"),
    request_id: id,
    reason: z.string().trim().min(10).max(500),
  }),
  z.object({
    action: z.literal("cash_open"),
    event_id: id,
    opening_cash_cop: money,
  }),
  z.object({
    action: z.literal("cash_move"),
    event_id: id,
    session_id: id,
    type: z.enum(["in", "out"]),
    amount_cop: money,
    reason: text,
  }),
  z.object({
    action: z.literal("cash_close"),
    event_id: id,
    session_id: id,
    declared_cash_cop: money,
    notes: z.string().max(500),
  }),
  z.object({
    action: z.literal("cancel_ticket"),
    ticket_id: id,
    reason: z.string().min(5).max(500),
  }),
  z.object({
    action: z.literal("replace_ticket"),
    ticket_id: id,
    reason: z.string().min(5).max(500),
  }),
  z.object({
    action: z.literal("refund"),
    order_id: id,
    ticket_ids: z.array(id).max(100),
    amount_cop: money,
    reason: text,
    external_reference: text,
  }),
  z.object({ action: z.literal("resend"), order_id: id }),
  z.object({
    action: z.literal("preprint_create"),
    event_id: id,
    ticket_type_id: id,
    phase_id: id.optional(),
    complimentary: z.boolean().default(false),
    name: z.string().trim().min(1).max(100),
    quantity: z.coerce.number().int().min(1).max(300),
    assigned_to: id.nullable().default(null),
    idempotency_key: id,
  }),
  z.object({
    action: z.literal("preprint_lookup"),
    credential: z.string().trim().min(1).max(1000),
  }),
  z.object({
    action: z.literal("preprint_activate"),
    credential: z.string().trim().min(1).max(1000),
    method: z.enum(["cash", "transfer", "complimentary"]),
    reference: z.string().max(300).optional(),
    verified: z.boolean().default(false),
    buyer_name: z.string().max(300).optional(),
    buyer_email: z.union([z.email().max(254), z.literal("")]).optional(),
    buyer_phone: z.string().max(30).optional(),
    idempotency_key: id,
  }),
  z.object({
    action: z.literal("preprint_activate_selection"),
    event_id: id,
    batch_id: id,
    ticket_ids: z
      .array(id)
      .min(1)
      .max(300)
      .refine((ids) => new Set(ids).size === ids.length, "Boletas repetidas"),
    method: z.enum(["cash", "transfer", "complimentary"]),
    reference: z.string().trim().max(300).optional(),
    verified: z.boolean().default(false),
    confirmed: z.literal(true),
    idempotency_key: id,
  }),
  z.object({
    action: z.literal("preprint_block"),
    event_id: id,
    batch_id: id,
    ticket_id: id.optional(),
    reason: text,
  }),
  z.object({
    action: z.literal("preprint_block_selection"),
    event_id: id,
    ticket_ids: z
      .array(id)
      .min(1)
      .max(300)
      .refine((ids) => new Set(ids).size === ids.length, "Boletas repetidas"),
    reason: text,
    confirmed: z.literal(true),
  }),
  z.object({
    action: z.literal("preprint_assign"),
    event_id: id,
    batch_id: id,
    assigned_to: id.nullable(),
  }),
  z.object({
    action: z.literal("preprint_delete"),
    event_id: id,
    batch_id: id,
    ticket_id: id.optional(),
    reason: text,
    confirmed: z.literal(true),
  }),
  z.object({
    action: z.literal("preprint_print_request"),
    ticket_ids: z
      .array(id)
      .min(1)
      .max(300)
      .refine((ids) => new Set(ids).size === ids.length, "Entradas repetidas"),
  }),
  z.object({
    action: z.literal("preprint_print_results"),
    job_ids: z
      .array(id)
      .min(1)
      .max(300)
      .refine((ids) => new Set(ids).size === ids.length, "Trabajos repetidos"),
    status: z.enum(["submitted", "confirmed", "failed"]),
  }),
  z.object({
    action: z.literal("preprint_print_result"),
    job_id: id,
    status: z.enum(["submitted", "confirmed", "failed"]),
  }),
  z.object({ action: z.literal("revoke_share"), order_id: id }),
  z.object({ action: z.literal("print_request"), ticket_id: id }),
  z.object({
    action: z.literal("print_batch_request"),
    ticket_ids: z
      .array(id)
      .min(1)
      .max(500)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "No repitas entradas en la solicitud",
      ),
  }),
  z.object({
    action: z.literal("print_results"),
    job_ids: z
      .array(id)
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, "Trabajos repetidos"),
    status: z.enum(["submitted", "confirmed", "failed"]),
  }),
  z.object({
    action: z.literal("print_result"),
    job_id: id,
    status: z.enum(["submitted", "confirmed", "failed"]),
  }),
]);
export type Command = z.infer<typeof commands>;
