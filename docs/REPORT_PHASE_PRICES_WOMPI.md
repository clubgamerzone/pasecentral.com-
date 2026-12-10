# Reportes por precio, canal y cobros Wompi

Preparado en desarrollo el 10 de diciembre de 2026. No cambia pagos, boletas, caja ni auditorías guardadas. Sin migraciones, secretos o dependencias nuevas.

## Dónde verlo

Vista general y Reportes comparten `src/components/analytics.tsx`:

- La tercera tarjeta muestra **Cobros brutos Wompi**, el total tras comisión e IVA estimados y las boletas pagas asignables. Solo proveedor Wompi, cobros aprobados y órdenes comerciales; las compras marcadas de prueba siguen excluidas.
- Ventas por fase/localidad incorpora precio individual y bruto, conservando cantidades Online/Taquilla y netos. Un rango significa que existen varios precios históricos, no un precio promedio inventado.
- Nuevas tablas Ventas por fase y canal y Ventas por localidad y canal separan canal y precio aplicado en cada compra. Consolidar nombres iguales conserva esta separación. Los valores vienen del snapshot `order_items`, nunca de deducir tarifas por nombres como Preventa.
- Boletas pagadas con Wompi por fase muestra precio, canal, cantidad, bruto aprobado, comisión e IVA estimados y neto. Incluye una fila por evento/fase/canal/precio. Los cobros no asignables a una venta confirmada aparecen como aviso separado, sin inventar boletas.
- Cobros por medio de pago vuelve a mostrar bruto y neto. El gráfico muestra bruto; los importes netos quedan explícitos en la tabla.

## Definiciones y conciliación

Ventas por fase/canal conserva la cohorte de confirmación de ventas y el neto de ventas existente: bruto menos devoluciones registradas y comisión estimada. Wompi por fase y tarjeta usan la fecha de aprobación del pago. Una compra confirmada antes del filtro cuyo pago se apruebe dentro sí aparece en los cobros. Por eso ventas y cobros no son sinónimos.

Neto Wompi = importe aprobado menos comisión e IVA sobre esa comisión; no resta devoluciones ni equivale al depósito bancario. Tarifa estimada existente en `src/lib/wompi-fees.ts`; puede diferir de la liquidación real. El cargo fijo se aplica por transacción y se distribuye entre líneas mediante pesos proporcionales y resto mayor, con enteros COP y sin perder pesos. Dos pagos de una misma orden suman sus cargos e importes, pero no duplican la cantidad de boletas. Cortesías y cobros fallidos no se presentan como Wompi aprobado.

## Asistencia y auditoría

Los intentos accepted se agrupan como ingresos aceptados aunque fueran registrados administrativamente después. Se conservan fecha real de registro, motivo, operador y auditoría; no se fabrica una hora de llegada. Los reportes filtran por la fecha del intento, conservando su regla anterior. El panel de registro administrativo y su consulta detallada mantienen la trazabilidad.

`src/lib/state.ts` excluye `post_event_attendance` y `post_event_attendance_batch` del listado habitual de auditoría **antes del límite de 200**, permitiendo ver las demás operaciones. No se ejecuta DELETE ni UPDATE sobre `audit_logs`, y no cambian RLS, permisos o escrituras de auditoría. Los registros originales permanecen en la base protegida. Etiqueta legible Sin activar reemplaza el código not_activated en los gráficos.

## Implementación y pruebas

- `src/lib/analytics.ts`: precios, agrupaciones por canal/precio, reparto entero, Wompi por fecha de aprobación y agregación accepted.
- `src/app/api/analytics/route.ts`: CSV privado, nuevos reportes phase_channels/global_phase_channels/type_channels/global_type_channels/wompi_phases, bruto y precios; columnas mínimo/máximo numéricas en consolidaciones.
- `src/components/analytics.tsx`: tarjetas, tablas, formatos de precio/rango y etiquetas.
- `src/lib/state.ts`: filtro de presentación de auditoría.
- `tests/analytics.test.ts`: tarifas históricas, reparto de cargos, órdenes multifase, pagos repetidos, cohortes, pruebas/fallidos/incidencias y accesos.
- `tests/attendance.test.ts`: registros originales preservados, listado filtrado y otros movimientos visibles.
- `tests/e2e/wompi-phase-reports.spec.ts`: ambos paneles, bruto/neto/precios, detalle por canal, exportaciones y móvil, con datos ficticios.

Ejecución: `npm test`, `npm run lint`, `npm run typecheck`; Playwright con wompi-phase-reports, sales-channel-breakdown, analytics, analytics-courtesy y attendance. Compilación Next con webpack. Resultados finales en PROGRESS.md. El propietario autorizó publicar esta entrega el 10 de diciembre de 2026. Validación: 327/327 unitarias, 8/8 E2E y un recorrido visual final adicional aprobados; lint, tipos y build webpack aprobados. Estado del despliegue se registra al completarlo.
