# Diagnóstico de cortesías en Ventas por canal — 2026-12-07

El propietario consulta por qué la dona de Ventas por canal muestra Cortesías=0 después de activar un lote. Investigación únicamente de lectura; no se cambió fuente, ventas, permisos, QR ni producción.

## Causa confirmada en código

`src/lib/analytics.ts`, `orderGroups`: en órdenes con canal complimentary acumula entradas en `complimentary`; `quantity` se reserva para entradas vendidas, por lo que la fila de cortesías tiene quantity=0 aunque complimentary sea positivo. `src/components/analytics.tsx`, AnalyticsTable: para report=channels pasa metric=quantity a DonutChart. `src/components/analytics-charts.tsx` suma esa métrica para segmentos, leyenda y total. El error está en la representación de canales, no en la activación ni el cobro. Las columnas tabulares distinguen Entradas vendidas y Cortesías.

Una corrección posterior debería representar distribución de entradas emitidas por canal con una métrica que incluya quantity+complimentary, manteniendo ventas, cobros y cantidad vendida separados y sin añadir dinero a las cortesías. Probar total/segmento/porcentaje de una mezcla pagadas+cortesías y un evento solo de cortesías; conservar CSV y métricas financieras.

## Comprobación real de solo lectura

Consulta PostgreSQL con TLS/CA verificado en BEGIN READ ONLY, timeout y rollback; script privado `.local/check-courtesy-dashboard.ts`, resultado agregado `.local/courtesy-dashboard-readonly.json`. Para el evento indicado en la captura se encontraron50 preimpresas de cortesía:50 activadas,50 entradas vigentes,0 utilizadas,0 pendientes/bloqueadas y0 clasificadas como prueba. Todas las activadas enlazan órdenes confirmadas de canal complimentary incluidas en clasificación comercial normal. No se consultaron/imprimieron credenciales QR ni datos de clientes; no hubo escritura de negocio ni envío de mensajes. Es una comprobación puntual, no un total permanente ni prueba del filtro temporal concreto seleccionado en el navegador.

Estado: causa identificada y lotes verificados; reparación de gráfica y despliegue no realizados en esta consulta. No reactivar ni recrear boletas para corregir la visualización.

## Corrección posterior autorizada

El propietario solicita corregir los lugares necesarios y publicar. `newSalesRow` incorpora `total_tickets`, acumulado a partir de entradas emitidas tanto pagadas como de cortesía; las filas de evento calculan el mismo total. Se conserva `quantity` como vendidas y `complimentary` por separado, así como órdenes con cobro e importes. La dona de canales ahora representa `total_tickets`; tabla y CSV de agrupaciones muestran Entradas emitidas (histórico). La ayuda aclara que se trata de emisión histórica, incluidas anuladas, y que las cortesías no generan ventas/cobros. Pagos sigue representando dinero, evolución diaria sigue representando ventas y los rankings explícitos de vendidas conservan esa definición. No se incorporan reservas/preimpresas sin activar al total emitido.

Código: `src/lib/analytics.ts`, `src/components/analytics.tsx` y `src/app/api/analytics/route.ts`. Sin SQL, correcciones manuales de datos ni credenciales. La búsqueda de Gestión de una orden pendiente de la entrega anterior también se prepara para publicación; guía ORDER_PICKER.md.

Pruebas: `tests/analytics.test.ts` incluye mezcla pagadas/cortesías, solo cortesías, eventos/fechas/pruebas y conciliación de totales por agrupación sin alterar dinero. `tests/preprints.test.ts` comprueba que300 cortesías activadas por lote llegan a analítica con total300 y cobro0. `tests/e2e/analytics-courtesy.spec.ts` crea fixtures locales de lote, activa, contrasta API/dona/tabla/CSV y caso100% cortesías en móvil. No imprime ni toca datos reales. Resultados finales y publicación se registran después de verificar.

Validación local:298/298 unitarias en36archivos; nuevo caso de lote/dona/CSV y regresión de gestión de órdenes2/2, regresiones existentes de analítica3/3. Captura móvil ficticia `.local/courtesy-chart-mobile.png` inspeccionada: dos entradas pagadas y tres cortesías, total5 y porcentajes40/60; prueba adicional de100% cortesías aprobada. No se utilizaron imágenes ni credenciales de boletas reales. Lint/build de lanzamiento se completan antes de publicar.

Lint y build de producción, incluyendo TypeScript, aprobados sobre la fuente final. Sin migración ni cambios a las50 boletas reales comprobadas; esas entradas ya estaban emitidas correctamente. Publicación pendiente de confirmación del proveedor al preparar este registro.
