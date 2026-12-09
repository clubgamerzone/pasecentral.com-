# Asistencia posterior individual y en lote

## Acceso y operación

Disponible en desarrollo en Control de acceso → Registrar asistencia posterior, y Mis eventos → evento → Ventas y entradas → Registrar asistencia posterior. Exclusivo de administradores globales y gestores de ese evento/organización; compradores, cajeros, personal de acceso y visualizadores no pueden usar esta corrección administrativa.

1. Seleccionar el evento finalizado. Sin cierre explícito se usa el mediodía de Colombia del día siguiente al inicio; con horarios explícitos deben haber terminado tanto el evento como el acceso. Un evento marcado finalizado permite corrección si ya inició. Borradores, cancelados y futuros no permiten registro.
2. Filtrar por Online, Taquilla o Cortesías; medio de pago; localidad; fase; estado; número, serial, comprador o correo. Los filtros históricos de localidad incluyen inactivas, rotuladas, porque pueden tener boletas vendidas anteriormente: no habilitan ventas.
3. Seleccionar entradas individualmente o todas las elegibles de la página (50). Cambiar filtros o página limpia la selección. No se aplica automáticamente a todos los resultados de una búsqueda.
4. Registrar asistencia abre un modal con evento y cantidad. Exige motivo de 10–500 caracteres y confirmar explícitamente que esas personas ingresaron.
5. El lote se confirma en una sola transacción. Si una boleta dejó de ser elegible, falla el conjunto completo y se debe actualizar. No modifica órdenes, precios, pagos, horarios ni entrega correos.

Se marcan utilizadas y used_at conserva la fecha actual del registro administrativo, NO una hora de llegada inventada. La consulta distingue «Registro posterior» de ingresos normales; auditoría conserva actor, fecha, motivo, origen y solicitud por boleta/lote. El gráfico de resultados distingue Asistencia posterior. Estas personas sí cuentan en asistencia total y audiencia utilizada; el filtro temporal de lecturas corresponde a cuándo se registró la corrección. No concede ingreso offline ni reabre puertas.

## Implementación

- `src/lib/attendance-rules.ts`: disponibilidad posterior y horarios opcionales.
- `src/lib/attendance.ts`: listado privado paginado, permisos, selección explícita, exclusión de pruebas/anuladas/devueltas/usadas/transferencia pendiente; bloqueo del evento y boletas; inserción de accesos y auditoría atómica; idempotencia con huella del conjunto/motivo. API admite hasta 200 UUID únicos; UI trabaja por página de 50.
- `src/lib/validation.ts` / `service.ts`: comando `post_event_attendance` mediante POST `/api/commands`, con protección de origen, sesión y límites existentes.
- `src/app/api/attendance/route.ts`: GET privado no-store, filtros validados y límite por actor. No expone QR ni credenciales.
- `src/components/attendance.tsx`, `operations.tsx`, `globals.css`: filtros, selección, modal accesible nativo y móvil; reintento conserva solicitud salvo cambio de motivo, doble envío bloqueado y consultas abortadas al cambiar filtros.
- `analytics.ts` y `components/analytics.tsx`: etiqueta separada del registro posterior, conservando resultado accepted para validadores existentes. Detección mediante auditoría individual de la misma transacción/operador/boleta; no confiar en nombres de dispositivo editables.
- `src/lib/audit-labels.ts`: códigos `post_event_attendance` y `post_event_attendance_batch` en español.
- `supabase/migrations/024_post_event_attendance_indexes.sql`: índices privados de auditoría para origen e idempotencia, sin nuevos grants/RPC ni cambios a entradas históricas. Aplicar mediante el proceso de migración con respaldo antes de publicar. No se aplicó en producción.

## Verificación y límites

Pruebas en `tests/attendance.test.ts`: autorización por evento, cuenta verificada, lotes atómicos, sin cambios de pagos, reintentos/huella, concurrencia, selección ajena/usada/anulada/de prueba, entrega pendiente, tamaño/motivo, rollback ante fallo de auditoría y filtros sin credenciales. Playwright `tests/e2e/attendance.spec.ts`: evento aislado, ventas Online/Taquilla, selección que se limpia, cancelar sin cambios, confirmar dos entradas, etiqueta de origen, móvil y permisos de API. Comandos: `npm test`, `npx playwright test tests/e2e/attendance.spec.ts tests/e2e/analytics.spec.ts`, `npm run lint`, `npm run typecheck`, build webpack. Resultado final en PROGRESS.md.

Sin nuevas dependencias ni cambios de RLS: reutiliza tablas privadas existentes y autorización servidor. No restaura entradas borradas ni permite corregir asistencia mediante un QR eliminado. No se ejecutó asistencia posterior sobre personas reales como prueba. Código local, sin commit ni publicación autorizada en esta entrega.

Actualización de publicación: el propietario autorizó publicar el conjunto completo. Migración024 aplicada con respaldo verificado, historial y permisos intactos; detalles y resultado de despliegue en RELEASE_2026-12-09_ATTENDANCE_NETS.md. La indicación local anterior describe la validación previa, no el estado final de la publicación.
