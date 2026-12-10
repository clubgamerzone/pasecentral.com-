# Corte de presentación de eliminaciones históricas

Solicitud del propietario del 10 de diciembre de 2026 tras la presentación al cliente: limpiar el listado de ventas individuales eliminadas del primer evento, conservando el registro de nuevas operaciones.

## Comportamiento y acceso

Reportes → Auditoría de operaciones deja de listar acciones `owner_delete_order` cuya fecha es anterior al corte de presentación. El filtro se aplica en servidor, antes de ordenar y limitar a 200 filas, para que otras operaciones no queden desplazadas por las eliminaciones antiguas.

El corte se captura una sola vez al aplicar la migración 025. No se calcula con now() en cada consulta ni se vuelve a mover al desplegar o ejecutar nuevamente el SQL. Las nuevas eliminaciones siguen apareciendo en el listado, incluidas operaciones nuevas sobre eventos anteriores. Es un corte temporal del historial existente, no una regla permanente que oculte todas las operaciones de un evento por su nombre o estado. No se ocultan otras clases de operación ni se amplían los eventos/usuarios consultables.

La vista habitual comparte este criterio para los administradores que ya podían consultar esos registros, incluido el propietario. Auditoría original en `audit_logs` permanece intacta; la sección privada Mantenimiento conserva su propio historial de respaldos y acciones. No se eliminan datos contables, boletas o auditorías para cambiar resultados. Los totales del cliente no cambian.

## Implementación

- `supabase/migrations/025_audit_reporting_baseline.sql`: tabla de una fila en esquema `app_private`; fecha de corte de eliminaciones. RLS habilitada, sin permisos para PUBLIC/anon/authenticated y sin RPC o ruta de edición. INSERT ON CONFLICT DO NOTHING mantiene el corte inicial. No modifica `audit_logs` ni sus políticas/grants.
- `src/lib/state.ts`: filtro adicional acotado a owner_delete_order y al corte; conserva el filtro previo de asistencia posterior y autorización de administrador o actor propio. Sin fila de configuración, no oculta eliminaciones por esta regla.
- `tests/audit-reporting.test.ts`: conservación exacta de filas originales, límite posterior al filtro, inclusión de nuevas operaciones y frontera exacta, permisos y reejecución sin mover el corte.
- `tests/e2e/owner-maintenance.spec.ts`: una eliminación nueva en un evento de ensayo permanece visible tanto en estado como en Reportes.

## Ambientes y despliegue

La migración 025 se aplicó únicamente a staging conectado con Wompi sandbox, con respaldo cifrado escrito y descifrado antes de aplicar. Se comparó la auditoría completa y sus grants antes/después, sin cambios. Evidencia privada `.local/audit-reporting-staging-result.json`; respaldo en `.local/backups/`. No se aplicó en producción ni se publicó código en esta entrega.

La base staging registraba migraciones 001–019 antes de este cambio. Se aplicó exclusivamente 025, que solo depende del esquema app_private existente; las 020–024 preexistentes quedaron pendientes y no se aplicaron incidentalmente. No se afirma que staging esté totalmente sincronizado. Los tests efímeros sí ejecutan la cadena completa. La fecha de staging es independiente de la que se capture posteriormente en producción.

Para publicar: autorización explícita, respaldar auditoría y schema_migrations, aplicar 025 en producción **antes** de servir la nueva versión, comprobar filas/grants/RLS intactos y corte persistido, después desplegar y verificar listado autenticado. No copiar la fecha de staging ni editar auditorías. El listado antiguo seguirá visible en producción hasta completar ese procedimiento.

## Verificación

Ejecutar `npx vitest run tests/audit-reporting.test.ts tests/state-permissions.test.ts tests/owner-maintenance.test.ts`, `npm test`, `npm run lint`, `npm run typecheck`, Playwright owner-maintenance y analytics, y build webpack. Resultados finales en PROGRESS.md. Las pruebas de borrado usan datos ficticios en bases efímeras, nunca compras reales.


## Publicación autorizada — 2026-12-10

El propietario autorizó publicar al quedar listo. Aplicada 025 en producción antes del despliegue, con respaldo cifrado verificado de auditorías, historial de migraciones y protecciones. Comparación exacta confirma filas de auditoría, RLS, grants y políticas originales intactos. Tabla de corte privada sin acceso de clientes; reejecución del SQL no cambia el corte. Sin escrituras de negocio ni eliminación de registros. Evidencia privada .local/audit-reporting-production-migration.json. Verificación previa: 329 reglas, cuatro recorridos E2E de analítica y recorrido de mantenimiento final, lint/tipos/build aprobados. Registrar commit y resultado del despliegue al completarlo.
