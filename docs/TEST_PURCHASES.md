# Compras de prueba sin borrar cobros ni boletas — 2026-11-28

## Uso

Ventas y entradas / gestión de evento → Ventas → Gestionar una orden → seleccionar compra → Marcar compra como prueba. Exclusivo del administrador global. Pide motivo y registra auditoría. Compras de prueba se ocultan por defecto en ventas comerciales y órdenes recientes; Mostrar compras de prueba permite consultarlas y Restaurar como venta comercial revierte clasificación sin emitir ni cobrar otra vez. La cuenta del comprador y sus entradas siguen disponibles.

Clasificar no es anular, reembolsar o borrar. No cambia estado/importes de la orden, pagos, referencias Wompi, caja, boletas, consecutivos, seriales o credenciales. QR válidos conservan validez y consumen aforo. No reutilizar esos cupos mientras existan entradas válidas. No es una opción para esconder cobros: todos se conservan en CSV Todos los pagos y en caja/auditoría.

## Análisis y reportes

Ventas, gráficas comerciales, fases/canales/localidades/operadores, audiencia y últimas órdenes excluyen is_test. Disponibilidad y ocupación se calculan con todas las órdenes operativas, incluyendo pruebas. Aviso de análisis indica cantidad excluida y despliega cobros de pruebas/cobros totales; no se denominan abonos bancarios. Cobros comerciales aprobados excluye pruebas; caja no se modifica.

CSV Ventas comerciales excluye pruebas; include_tests=1 permite exportarlas identificadas. CSV Todos los pagos conserva todas las transacciones del periodo e incluye is_test. Asistentes y pendientes/incidencias permanecen completos porque siguen existiendo boletas y responsabilidades operativas. No se eliminan entregas de correo ni se suprimen sus alertas por tratarse de una prueba.

## Implementación

- Migración017_test_order_classification.sql: orders.is_test boolean defaultfalse. Ninguna clasificación automática al migrar.
- validation.ts/service.ts: comando order_test_classification, permiso global en servidor, bloqueo de orden, actualización exclusiva de is_test, motivo en audit_logs. Repetir mismo valor es idempotente. Reversión auditable.
- state.ts: campo is_test en orden autorizada; sin más datos financieros/personales nuevos.
- analytics.ts: conjunto comercial excluye pruebas; conjunto operativo mantiene inventario. Cobros separados por clasificación con total conciliable.
- app.tsx/operations.tsx/analytics.tsx: acciones, filtro, etiqueta, dashboard y explicación de cobros; audit-labels.ts define códigos nuevos.
- /api/reports: ventas filtradas, pagos completos con clasificación, asistentes/incidencias sin eliminar boletas.

## Pruebas y estado

176pruebas/23archivos aprobadas; nuevo recorridoE2E1/1 permite marcar, ocultar, mostrar, imprimir y restaurar conservando una boleta. Pruebas SQL verifican restricciones global/RLS, auditoría/idempotencia, ventas que bajan y disponibilidad idéntica, pagos/movimientos/caja/tickets iguales, QR que aún permite ingreso, reversión sin duplicación y CSV comercial vs financiero. Lint/tipos/build aprobados; verificaciones finales en PROGRESS.md. No se hizo compra, devolución, anulación ni envío real.

Propietario identifica sus tres únicas compras confirmadas/boletas1,2,3 como pruebas. Inspección de producción solo lectura encontró3compras confirmadas de RetroFest con una boleta cada una:2pagosWompi aprobados y1taquilla aprobada. También existen intentos cancelado/vencido/pendiente sin boletas; no forman parte de esas tres compras. Guardado privado del conjunto exacto antes de cualquier escritura; ninguna clasificación ejecutada aún. Faltan autorización de publicación/migración y clasificación de esas3IDs, manteniendo cualquier nueva compra ajena fuera del conjunto.

## Operación y recuperación

Aplicar017 con respaldo cifrado y transacción; verificar filas previas iguales al retirar columna nuevafalse para comparar. Publicar cambios autorizados, luego clasificar únicamente las3compras exactas identificadas mediante execute y actor global. Comparar nuevamente pagos, caja, tickets y resto de orden para probar que solo cambió is_test y se agregó auditoría. Si hay discrepancia, transacción se revierte. Revertir clasificación usa el mismo comando confalse; no borrar historial financiero.

Durante esta tarea el takeover de Wompi seguía pendiente: no se hicieron llamadas CUA ni se modificó su configuración. La configuración de Carnavaleando permanece pendiente por separado.

## Decisión del propietario: mantener en desarrollo

El propietario eligió expresamente Dejarlo en desarrollo al solicitar publicación/migración/clasificación. No se aplicó017 a producción, no se publicaron estos cambios ni se modificaron las tres compras identificadas. Código local conservado en rama codex/test-purchase-classification (commitb20ba0e); main local vuelve a la referencia publicada para evitar inclusión accidental en otro despliegue. Pruebas se ejecutaron en PostgreSQL embebido aislado. Base conectada de desarrollo no migrada en esta tarea. No se afirma servidor LAN iniciado ni opción disponible en producción.
