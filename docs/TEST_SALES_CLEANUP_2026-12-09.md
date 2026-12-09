# Limpieza autorizada de ventas de prueba — 2026-12-09

El propietario solicitó eliminar las ventas de prueba anteriores. La lectura de producción identificó exactamente cuatro órdenes de Retro Fest marcadas `is_test=true`, cada una con una boleta válida sin uso y sin accesos aceptados: dos online Wompi, una transferencia manual y una efectivo. No se seleccionó ninguna venta comercial por cantidad o falta de asistencia.

## Ejecución y verificación

Mantenimiento asistido transaccional con identidad principal verificada, bloqueos, validación de IDs/pagos/importe/marca de prueba/estado, cuatro respaldos AES-GCM escritos y descifrados, referencias retiradas y cuatro auditorías `owner_delete_order`. Reutiliza `selectionSnapshot` y `applySelection` de `src/lib/maintenance-selection.ts` con tablas de planes/respaldos existentes. Las cuatro órdenes, boletas y registros dependientes de operación se retiraron; auditoría y respaldo permanecen.

La venta de efectivo estaba en caja cerrada: se trató como mantenimiento asistido para esta prueba expresamente identificada, conservando una copia íntegra del cierre en respaldo y dejando inalterados los importes declarados, esperados y diferencia histórica de `cash_sessions`. Su movimiento de pago de prueba se retiró con la orden; por ello el cierre histórico guardado no debe reinterpretarse como recálculo de movimientos restantes. La excepción se registra en el motivo/auditoría, no se habilita por la UI general ni cambia sus guardas.

Comparación antes/después dentro de la transacción: todos los pagos de órdenes comerciales y todas las filas de caja del evento permanecen iguales. Verificación posterior en conexión independiente READ ONLY: cuatro órdenes ausentes y cuatro respaldos descifrados que conservan cuatro entradas sin uso, cero accesos aceptados y sus importes originales. No hubo devolución en Wompi: los dos cobros de prueba reales permanecen en el proveedor y en evidencia privada. La eliminación local no recupera dinero ni cambia la conciliación del comercio. Estas compras ya estaban excluidas de métricas comerciales.

Herramientas privadas: `.local/inspect-test-sales.mjs`, `.local/remove-identified-test-sales.ts` (`npx tsx`) y `.local/verify-test-cleanup.ts` (`npx tsx`). Evidencia en `.local/test-sales-cleanup/`, sin publicar identificadores, correos, claves o documentos privados. No se tocó ninguna otra organización/evento, usuario, configuración, pago comercial o reembolso. Sin emails, transferencias externas, cambios de código publicados o despliegue.

## Simplificación visual local

En `src/components/analytics.tsx` se retiraron el desglose «Cómo calculamos las ventas netas», el botón de indicadores extra, el bloque de avisos agregados/guía de colores señalado y los comentarios grises/etiquetas secundarias de las tarjetas. Quedan tres indicadores: Ventas netas estimadas, Entradas vendidas y Cobros netos estimados. Se conserva «estimadas» en el título para no confundir tarifa estándar con liquidación bancaria. Cálculos y registros no cambian al quitar texto; detalles de caja/pagos/incidencias siguen disponibles en sus pantallas y exportaciones autorizadas. Pruebas E2E de analítica actualizadas a la nueva UI y origen de asistencia posterior.

La limpieza de datos sí se ejecutó en producción por autorización del propietario. El rediseño del dashboard y la asistencia posterior siguen locales; no se publicaron.
