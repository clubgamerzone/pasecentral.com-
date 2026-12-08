# Reintentos Wompi y recuperación de orden — 2026-12-07

## Comportamiento

Una misma referencia de orden puede tener varios intentos Wompi. El servidor verifica firma del webhook, comercio, referencia e información autenticada de la API; no confirma a partir del retorno del navegador. Un intento ERROR/DECLINED/VOIDED no impide que otro intento APPROVED válido confirme posteriormente la orden, siempre que cumpla cupo, estado del evento y límites existentes.

`payments` continúa siendo el pago principal de la orden, usado por caja, analítica, reembolsos y permisos existentes. `wompi_payment_attempts` conserva los distintos ID/estado/importe del proveedor, incluido el intento fallido que antes ocupaba el pago principal. No se crea una segunda venta ni se suman intentos fallidos como cobros. La tabla está protegida con RLS y sin acceso de anon/authenticated; solo servidor autorizado la consulta.

- Un callback negativo, pendiente o repetido no degrada un pago ya aprobado ni vuelve a anular la orden.
- Una nueva aprobación después de un error puede confirmar y emitir una sola vez, con bloqueos de evento/orden/pago. Reutiliza el flujo normal de emisión y su cola persistente de entrega.
- Dos aprobaciones de ID diferentes conservan el segundo intento y marcan `requires_review`, sin emitir más entradas ni reemplazar el pago aprobado principal. Audita `payment_attempt_review`. El dinero adicional debe revisarse con el proveedor; no se devuelve automáticamente ni se incorpora silenciosamente a una venta duplicada.
- Órdenes ya emitidas/reparadas manualmente o devueltas no se reactivan con una nueva aprobación: se registra la incidencia para revisión. No se alteran los otros casos resueltos por el propietario.
- Sin cupo o ante límites/estado no válidos, se mantiene la incidencia de pago aprobado en `needs_review`, sin sobreventa.

## Archivos y acceso

- Migración `023_wompi_payment_attempts.sql`: tabla, índices, RLS/revocaciones y copia del intento que ya figure en cada pago Wompi. No altera filas canónicas de pagos ni órdenes.
- `src/lib/service.ts`: `recordWompiAttempt`, `flagWompiReview` y `settle`. ID único global, asociación al mismo pago/importe/moneda y aprobación sin degradación. Preserva intentos anteriores de instancias antiguas durante el despliegue.
- `src/lib/wompi-webhook.ts`: conserva verificación de firma/comercio/API y deduplicación transaccional; utiliza el settle corregido.
- `src/lib/admin-tickets.ts`, `src/components/admin-ticket-management.tsx`: Administrar venta → Transacciones y devoluciones → Intentos de pago Wompi. Historial y advertencia de aprobación adicional por revisar.
- `src/components/app.tsx`: errores/rechazos/anulaciones de pago se presentan como incidencia; no con color de aprobado. `audit-labels.ts` explica payment_attempt_review.

Para conciliación manual autorizada: Gestionar una orden → Conciliar Wompi → introducir el ID aprobado del proveedor. El botón ya admitía otro ID: el bloqueo estaba en settle. Solo gestores autorizados y con validación autenticada de referencia/comercio/importe pueden aplicar la conciliación. No editar directamente pagos ni crear una cortesía para suplir una compra cobrada.

## Pruebas

`tests/wompi-retries.test.ts`: fallo seguido de aprobación con otro ID, callbacks simultáneos/repetidos/fuera de orden, segunda aprobación independiente y auditoría idempotente, ID de otro pago, importe incorrecto, pago tardío sin cupo, backfill de instancia antigua, RLS y orden devuelta/reparada sin nueva emisión.

`tests/organization-wompi.test.ts`: webhook firmado del comercio original, consulta API y ERROR→APPROVED con otro ID; conserva selección del comercio y duplicados. `tests/e2e/admin-tickets.spec.ts`: historial de intentos visible y administración protegida, conservando entrega/regalos. Fixtures exclusivamente locales; ninguna prueba local contacta Wompi ni clientes reales.

Resultado previo:304/304 unitarias en37archivos y2/2 flujos de navegador aprobados; typecheck aprobado. Lint/build de lanzamiento en validación. No se añaden dependencias ni RPC públicas.

## Producción y recuperación autorizada

El propietario autoriza arreglar el caso actual y prevenir la recurrencia; informa de otro caso ya reparado que se preserva. Procedimiento privado:

1. Aplicar023 antes de desplegar código nuevo. Script `.local/migrate-wompi-attempts-production.mjs`: comprueba historial esperado, respaldo AES-GCM persistido y descifrado de verificación; bloqueo breve de pagos, backfill, comparación exacta de pagos anteriores, RLS y sin permisos de cliente. Se conserva el registro en schema_migrations.
2. Publicar la fuente validada, verificar Vercel y el dominio.
3. `.local/recover-wompi-approved-retry.ts` comprueba por GET Wompi el intento aprobado, mismo comercio/referencia/COP/importe; restringe la operación a la orden concreta autorizada, estado e intento anterior esperados y cantidad original. Preflight sin escritura; `--apply` realiza respaldo cifrado del estado previo y conciliación transaccional con servicio normal. Auditoría de conciliación de soporte autorizada por propietario. Si ya la recuperó un webhook, no vuelve a emitir ni crea otro trabajo de entrega.
4. Confirmar estado confirmed, pago principal approved asociado al ID correcto, cantidad exacta de entradas e historial ERROR+APPROVED. La cola normal se encarga del correo; no se realiza un envío ad hoc ni se afirma recepción en bandeja a partir de un estado del proveedor.

Credenciales solo en configuración privada existente, SQL por TLS con CA verificada, sin imprimir claves, correos de clientes, QR, PDF ni enlaces de entrega. Evidencia y respaldos únicamente en `.local` ignorado; nunca publicar esos scripts/datos. Resultado final y limitaciones se registran al concluir.

Migración023 aplicada a producción con respaldo cifrado verificado, backfill correcto, pagos canónicos exactamente intactos y RLS sin permisos de cliente. Evidencia `.local/wompi-attempts-production-migration.json`. Preflight privado vuelve a confirmar el pago aprobado en API Wompi y la orden objetivo en estado previo esperado, sin entradas/entrega; no se aplicó aún la conciliación al registrar este punto. Lint/build con TypeScript y pruebas previas aprobados; comprobación final refuerza también coincidencia contra el importe/moneda del pago canónico.

Validación de la fuente final:304/304 unitarias en37archivos,2/2 navegador administrativo, lint/typecheck/build aprobados. Preflight de recuperación sin escritura aprobado con el proveedor real. La023 debe aplicarse también en cualquier otro ambiente antes de desplegar esta fuente allí; este trabajo aplica únicamente producción y las bases locales de pruebas.
