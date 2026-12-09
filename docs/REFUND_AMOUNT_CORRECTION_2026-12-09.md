# Correccion auditada de un importe de devolucion

Procedimiento excepcional cuando el propietario confirma un error de captura de una devolucion ya recibida fuera de Pase Central. No envia dinero ni solicita reembolso al proveedor.

Inspeccionar READ ONLY orden, pago, devolucion, boletas y caja. Verificar propietario y valores anteriores/nuevos. En una transaccion: bloquear relaciones, validar estados exactos y ausencia de otras devoluciones, guardar y descifrar respaldo AES-GCM, corregir importe y movimiento asociado, actualizar orden y anexar auditorias manual_refund_amount_corrected y cash_refund_amount_corrected. Conservar QR anulados, pago original e historial. No alterar cierres conciliados. Verificar desde conexion nueva READ ONLY.

El resultado real, importes e identificadores se conservan en .local/private-documents/pre-release-2026-12-09/REFUND_AMOUNT_CORRECTION_2026-12-09.md y evidencia privada homonima. Herramienta puntual .local/correct-refund-60.mjs; no repetir ni convertir en consola financiera. Respaldos y configuracion de produccion permanecen privados.

Prevencion en src/components/operations.tsx: Ventas y entradas -> compra -> Registrar devolucion manual. MoneyInput muestra COP y la confirmacion indica importe y cantidad. No interpreta automaticamente un importe corto como miles. Anular QR no reembolsa. Etiquetas en src/lib/audit-labels.ts. No se crea un endpoint publico para esta correccion excepcional.
