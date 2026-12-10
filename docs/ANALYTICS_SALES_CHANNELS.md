# Ventas desglosadas por Online y Taquilla

## Dónde verlo

Vista general (`/admin`) y Reportes (`/admin/reports`) comparten el mismo panel de análisis. La tarjeta Entradas vendidas muestra los conteos Online y Taquilla. En Ventas por fase, localidad, operador, categoría, evento y año, los gráficos muestran cantidades por canal; las tablas incorporan columnas Online y Taquilla. La tabla de evolución diaria también incluye ambas cantidades. Las exportaciones CSV de esas agrupaciones y del resumen tienen Vendidas Online y Vendidas Taquilla.

Las barras de cantidad se dividen en azul (Online) y verde (Taquilla), con leyenda y números visibles; no se depende únicamente del color. Los gráficos monetarios conservan su métrica y añaden cantidades por canal como contexto. La tabla horizontal se desplaza dentro de su contenedor en móvil sin ensanchar la página. Se conservan filtros, selección de años/eventos/fechas, consolidación de nombres y descarga autorizada.

## Qué significan los números

Se usa `orders.channel`: web es Online, box_office es Taquilla. No se infiere a partir de impresión, PDF, correo, WhatsApp o medio de pago. Una venta presencial entregada digitalmente permanece Taquilla; imprimir una compra web no la convierte en taquilla. No representa un conteo de papel físico usado.

Cada fila de ventas incluye `online_quantity` y `box_office_quantity`. Su suma equivale a `quantity` (o `summary.sold_tickets` en resumen). Cortesías se mantienen separadas y no aumentan vendidos Online/Taquilla. Se excluyen pruebas y órdenes pendientes/no confirmadas mediante las mismas reglas anteriores.

Se conserva la semántica histórica: los conteos de fase/localidad salen de cantidades compradas en líneas, incluidos cambios posteriores de estado; Vigentes es una columna distinta. Las agrupaciones por orden conservan la cantidad de entradas que ya utilizaban. No se reescriben ventas, estados, pagos ni auditorías. Los netos, comisiones, devoluciones y sus repartos no cambian. Ejemplo ficticio de una fase: cinco vendidas = dos Online + tres Taquilla, de las cuales cuatro podrían seguir vigentes.

La consolidación por nombre mantiene la separación previa por canal para fases globales; los nuevos conteos explicitan el reparto en cada fila, incluso si es un solo canal. Medios de pago continúan contando pagos (no boletas); audiencia y accesos conservan sus métricas propias. No se mezclan estas unidades.

## Implementación

- `src/lib/analytics.ts`: campos y acumulación en resumen, eventos, años, días, canales, operadores, categorías, fases y localidades/consolidaciones.
- `src/components/analytics.tsx`: tarjeta, columnas comunes, columnas de líneas/eventos y uso del panel compartido.
- `src/components/analytics-charts.tsx`: leyenda, cantidades visibles y segmentos proporcionales para barras de unidades; importes/otros gráficos conservados.
- `src/app/globals.css`: leyenda, colores y ajuste de cantidades en móvil.
- `src/app/api/analytics/route.ts`: CSV por agrupación y resumen, conservando sesión, permisos y no-store existentes.

No requiere migración, credenciales, dependencia nueva o modificación de datos. Se aplica a ventas anteriores usando su canal guardado. Los CSV y vistas se actualizan al ejecutar esta versión; no se alteran archivos descargados anteriormente.

## Pruebas y estado

`tests/analytics.test.ts`: fase compartida, suma de canales igual a vendidos en diez agrupaciones, filtros, pruebas, cortesías, histórico anulado y diferencia entre canal y medio/entrega. `tests/e2e/sales-channel-breakdown.spec.ts`: ambos paneles, conteos y segmentos, columnas/celdas, consolidación, móvil y encabezados de once exportaciones CSV. Las cifras de la prueba visual son ficticias, sin crear compras reales.

Comandos: `npx vitest run tests/analytics.test.ts`, `npm test`, `npx playwright test tests/e2e/sales-channel-breakdown.spec.ts tests/e2e/analytics.spec.ts tests/e2e/analytics-courtesy.spec.ts`, `npm run lint`, `npm run typecheck`, compilación webpack. Resultados finales en PROGRESS.md. Cambio local, sin publicación ni escrituras en producción por este trabajo.
