# Global admin: sales, gifts and private QRs

Implemented December 6, 2026. Local source changes; no production deployment or real customer email was requested or performed in this task.

## Publication authorized — December 6

The owner now explicitly requests production deployment and test instructions. The release includes the global admin tools and direct assignment above. No new SQL migration or configuration is required. Production readiness was inspected with a private TLS-verified, read-only database transaction using the existing reserved configuration; target-account eligibility/auth column shape were checked without displaying secrets or saving personal data in this guide. Pending tickets were left unchanged for the owner's requested assignment test. Actual release SHA, hosting result and smoke outcomes are appended after verification.

The per-order **Entradas y titulares** table now separates **Canal y correo de compra**, **Cuenta titular actual**, and **Entrega pendiente** for every ticket. Online/taquilla/courtesy channel and original order email remain distinct from the current account holder. Pending gifts identify the original sender as temporary holder and show the intended recipient separately. Anonymous taquilla tickets show **Sin cuenta vinculada** even when the sale has a contact email; entering an email at taquilla never auto-links someone else's account. Global sales search also matches current holder name/email. All account/recipient fields remain in the admin-only detail endpoint; access-staff/public state is not expanded.

### Verified publication

Published main `88a178d3887aeff0a011c859a95d5fe2ac657510`, tree `45faaf0c1a66e419fe2fa4b323df057d9bfa0421`, identical to the validated local snapshot `5ad411ceda1e818f0c7916b3106516bd25941e25`. GitHub connector publication used a checked prior-head lease and no force; local main was fast-forwarded, source branch retained. Unrelated printer/preprint documentation changes were preserved. Vercel success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/7aeLUJHDeBJDupkCirLsKc9BZrPZ ; production domain https://pasecentral.app . No migration/configuration change.

Final source:281 unit tests/34 files,2 admin browser E2Es, lint, explicit typecheck and final production build passed. Includes a taquilla-email regression proving a contact address is not falsely reported as a linked account, plus global holder-email search in the browser.

Production smoke26/26: login/events, actual served bundle containing direct assignment/correction/renewal and ownership columns, preserved QZ progress and camera policy, production without demo/private anonymous data, admin metadata/QR authorization401, no-store responses, QR origin403, all four gift commands401 anonymously, mobile/desktop width and no browser JS errors. Private scripts/reports: `.local/smoke-admin-ticket-production.mjs`, `.local/admin-ticket-production-smoke.json` and `.local/admin-ticket-production-release.json`. No authenticated production mutation, QR disclosure, assignment, check-in, sale, refund or customer email was performed by the agent. These live read-only checks do not prove recipient inbox receipt; authenticated workflows were tested with local fixtures.

The owner's assignment scenario was checked read-only: three valid unused tickets in two pending gifts, intended existing account active/current-confirmed, declared age compatible, sufficient per-account allowance for all three. Exact identifiers are confined to private `.local/admin-gift-production-readonly.json` and eligibility report, not repository docs. An extra private SQL connection initially hit the session-pool capacity immediately after redeploy; a later retry completed with normal eligibility results. No connections were killed or database settings changed.

For the production test, refresh/sign in globally, open each of the two relevant orders, select the existing account in Direct assignment, record the verified reason/eligibility and confirm once per gift. Then inspect each ticket's current-holder column, no pending delivery, and the recipient's Mis entradas. QR email can first appear pending; check worker/provider status and actual inbox separately. Do not test by scanning/consuming the live QR. Original purchase/charge remains.

Remote GitHub Actions run47745323460/job146385685239 was still in progress at this publication note (lint/typecheck/unit passed; build then full browser/QZ stages pending). It is not declared successful here. Post-publication notes remain local to avoid a second deployment purely for documentation.

## Access and operation

### Direct assignment to an existing account (December 6 follow-up)

For an unaccepted gift, including one whose original destination has no account, use **Asignar a un usuario existente sin aceptación** in its order's admin gift card. Select an existing account by name/email, enter the support reason, attest the account/age check and press **Asignar entradas y enviar QR sin aceptación**. Expired unaccepted gifts are also eligible if current valid unused tickets still belong to the original sender and there is no later transfer history.

The selected account immediately owns normal usable tickets in **Mis entradas**, with no gift invitation or recipient-acceptance action. The original gift is revoked rather than falsely recorded as accepted by the recipient. This is a correction of ticket ownership attached to the existing paid sale, not a new purchase/charge: original buyer/financial snapshots remain intact. No new payment, extra inventory, ticket IDs or account is created.

Command `admin_gift_assign` is global-admin-only. It checks the target UUID against active profiles and, outside demo mode, the matching confirmed Supabase Auth email (including auth deletion/ban checks). An unverified account must confirm its normal account email; it does not need to accept the gift. Existing per-account active-ticket limits and declared age eligibility remain enforced. The administrator must explicitly attest eligibility; attendee demographic fields are cleared instead of inventing the recipient's consent or attributing the sender's data to them.

The command shares the existing event/ticket/transfer/queue transaction and race checks. It rejects accepted gifts, other transfer kinds, consumed/cancelled tickets, stale ownership, newer transfers, inactive/nonexistent accounts and messages already claimed by a worker. It rotates credentials/shared links, retires pending gift invitations and unsent purchase-for-gift notices, assigns the selected account, and rebuilds owner-scoped QR/PDF delivery. Prior sent emails cannot be recalled; old credentials cease to work. Repeating the same assignment fails after its source gift has been resolved, avoiding duplicate issuance. Administrative audit records target user ID, reason, quantity, prior status and eligibility attestation; no plaintext email/QR in metadata.

Follow-up verification:280 tests/34 files and2 browser E2Es passed, with lint and typecheck. New checks cover assignment without a new sale or acceptance, expired gifts, non-global roles, duplicate assignment, known underage/account limits/inactive targets, auth confirmation/email match, and mocked-provider QR/PDF delivery without invitation. The browser uses a nonexistent gift email, assigns to an existing customer and opens that customer's wallet/documents with no acceptance. Final production build, including TypeScript, passed. No migration/dependency/deployment or real customer delivery.

Sign in as a global administrator and open **Ventas y entradas** (`/admin/orders`). Search by buyer name/email, order ID, ticket number or security serial. Use **Mostrar compras de prueba** when needed. The global list includes archived events. Choose **Administrar venta** in an order row, or **Administrar transacciones, regalos y QR** under Gestionar una orden. Administrative links also appear in ticket-document views, including personal ownership/empty/error views.

`/admin/orders/[orderId]` shows the original purchase, payments/provider references, refunds, current ticket holders, all related gift/transfer records, email queue status and audit history. It does not rewrite the buyer identity or financial purchase snapshots.

- **Ver QR**: private, audited dialog for any ticket in the order, including gifts waiting for acceptance and used/cancelled tickets. Pending and invalid tickets display their restrictions. Inspecting a QR does not grant entry or make an invalid ticket valid. The general state/details response contains no QR credential; it is fetched only on demand as an image through a dedicated admin-only POST.
- **Corregir destinatario**: the separate invitation-based option; requires a reason and confirmation. All tickets in that delivery must be current/unused, including when the gift was accepted. Revokes the old transfer, rotates every affected QR and shared order link, reclaims tickets to the original sender and creates a new 7-day delivery to the corrected email. The new recipient must register if needed, confirm that email and accept with the existing age/profile/account-limit checks. Never impersonates recipient acceptance. Use direct assignment above when the account already exists and acceptance should be skipped. A delivery spanning multiple orders affects all its tickets; the UI confirmation states this.
- **Reenviar aviso de aceptación**: pending delivery only; sends the acceptance notice, with the original expiry unchanged. It does not send an entry QR before acceptance.
- **Reenviar QR al titular**: accepted delivery only; queues current owner-scoped QR/PDF documents for the confirmed current recipient. Does not rotate credentials by default.
- **Renovar QR y reenviar**: accepted delivery only; explicit invalidation of old QR/shared links, then fresh owner-scoped delivery. The delivery worker rebuilds attachments and preserves the existing retry queue.
- **Cancelar entrega y devolver al remitente**: returns pending/accepted current unused tickets to the original sender with renewed QRs. Records the prior transfer status, reason and ticket quantity. Not a refund.
- **Anular [boleta]**: retains the existing server-authorized cancellation, preserving the sale/financial history. Used tickets stay outside the basic cancellation/refund flow. Manual refunds remain under Gestionar una orden in Ventas del evento.

Changing an email field and pressing Resend is rejected with an instruction to use Correct recipient; it cannot silently send to a different address. Used tickets, expired/resolved deliveries, changed ownership, newer transfer histories and in-flight emails stop destructive gift mutations. Already-sent messages cannot be recalled, but the old QR and shared link are invalid after correction/renewal. Delivery status does not prove inbox receipt.

## Security and transaction boundaries

Global admin membership is read from `platform_admins` on the server, with active-profile checks. No supplied role/user/event grants authority. Organizers, cashiers, access staff, buyers, data viewers and anonymous callers do not inherit these admin controls. Personal wallet/email `owner_only` isolation is preserved, including when a recipient also holds an admin role. Do not remove the owner-only checks to solve administrative support requests.

Gift mutation runs inside the existing `execute` PostgreSQL transaction, locking events, tickets, transfer and queue records. Pending/failed notices are retired; an email already claimed by a worker causes a409 retry-later response. Unsent cached ticket emails for affected orders are retired and rebuilt for remaining valid current holders. Unaffected co-holders in the same order retain their own deliveries. Old recipients cannot receive cached live credentials after a successful mutation. Original ticket IDs, consecutive numbers, paid amounts, payments and capacity are preserved; credential versions advance.

The prior transfer row is retained as cancelled, with its earlier acceptance preserved in audit history and `previous_status` recorded on the administrative operation. A corrected delivery is a new row, linked by `replacement_transfer_id` in safe audit metadata. No hard deletion or automatic financial reversal.

Private endpoints use no-store responses, UUID validation, rate limiting, current session and server authorization. QR POST also applies the existing same-origin check. Admin-only metadata GET returns whitelisted fields; plaintext credentials are decrypted only for QR rendering on the server and are not logged. Audit events record reason/status/count/reference IDs, without adding recipient email or QR secrets to metadata. Existing RLS/revoked direct client access is unchanged. No SQL migration, new dependency, Supabase credential or cloud configuration is needed.

## Files

- `src/lib/admin-tickets.ts`: admin-only details, QR inspection and transactional correction/cancellation/resend.
- `src/lib/transfers.ts`: existing credential/link rotation helpers exported for reuse.
- `src/lib/validation.ts`, `src/lib/service.ts`: validated admin commands and dispatch.
- `src/lib/state.ts`: global admins also list archived-event orders/tickets; other roles retain their scopes.
- `src/app/api/admin/orders/[orderId]/route.ts`: private order metadata GET.
- `src/app/api/admin/tickets/[ticketId]/qr/route.ts`: audited QR image POST.
- `src/components/admin-ticket-management.tsx`: order detail, gift controls and modal QR view.
- `src/components/app.tsx`, `operations.tsx`, `buyer.tsx`: navigation/search and admin entry points.
- `src/lib/audit-labels.ts`: Spanish descriptions for the four new audit events.

## Verification

Final verification: `npm test` passed275 tests across34 files, including archived-event coverage. The focused service/admin/email suite also passed77 tests. Lint passed with no warnings, explicit typecheck passed, and the final production build (including its TypeScript phase) passed. The browser gift-management E2E passed1/1 with mobile viewport overflow check and screenshot review. The initial browser run completed the operation but lost its transient toast during source Fast Refresh; the final test asserts the persistent audit result instead, without source edits during the run.

New tests: `tests/admin-tickets.test.ts` exercises global/regular/anonymous permissions, no secret exposure in metadata/audit, preservation of personal ownership isolation, pending and accepted recipient correction, QR/share revocation, old/new recipient acceptance, cancel-back without payment changes, notice versus QR resend, explicit renewal and rollback on used tickets/stale ownership/in-flight mail. `tests/email-flows.test.ts` verifies the worker's renewed accepted gift sends only current holder PDFs/QRs through a mocked provider. `tests/e2e/admin-tickets.spec.ts` exercises the real local API/browser flow from gift purchase through admin QR preview, email correction, recipient acceptance and mobile QR renewal, with unauthorized API checks.

Use `npm test`, `npm run lint`, `npm run typecheck`, `node node_modules/next/dist/bin/next build`, and `npx playwright test tests/e2e/admin-tickets.spec.ts`. Playwright starts its own isolated demo PostgreSQL directory with fictitious accounts on port3100. Never run build concurrently with a dev server using the same `.next` directory. Test emails are mocked or local demo outbox files; no real buyer/recipient contacts or production data are used. Existing optional QZ `lna` webpack warning is unrelated.

No production mutation, migration, customer delivery, new deployment or check-in was performed. Production availability requires a separately authorized deployment. Verify a real accepted gift/delivery provider after release before claiming end-to-end inbox delivery.
