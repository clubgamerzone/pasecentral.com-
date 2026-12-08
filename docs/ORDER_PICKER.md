# Búsqueda en Gestionar una orden — 2026-12-07

## Uso

En Ventas y entradas global (`/admin/orders`) o de un evento (`/admin/events/[id]/orders`), bajar a **Gestionar una orden** y escribir en **Buscar una orden para gestionar**. Reemplaza el desplegable de todas las órdenes por resultados seleccionables.

Admite coincidencias parciales sin distinguir mayúsculas, con espacios exteriores ignorados: cliente, correo de compra, ID de orden, número de boleta, serial visible, nombre/correo del titular actual de una boleta. No busca tokens QR, datos bancarios ni identificadores del proveedor de pago. La búsqueda superior conserva exactamente los campos y reglas anteriores mediante el mismo helper.

Los resultados muestran comprador/correo, identificador completo, evento, fecha, importe y estado. Pulsar **Gestionar esta orden** selecciona explícitamente la venta y abre las operaciones existentes, boletas y devolución. Escribir otra consulta o **Quitar selección** retira la selección y limpia boletas marcadas, importe, referencia y motivo de devolución en preparación; no se envía ningún comando por buscar o seleccionar.

Se respetan los filtros de ventas superiores, su búsqueda, evento activo y exclusión de compras de prueba. Si no aparece, revisar el dato o limpiar esos filtros. Solo se usan órdenes ya autorizadas del estado; no amplía permisos ni consulta eventos ajenos. Sin texto no se lista todo el inventario: aparece una ayuda. Con texto se muestran hasta20 resultados y **Mostrar más resultados** agrega otros20 sin perder coincidencias.

## Implementación

- `src/components/order-picker.tsx`: campo search, resultados y selección, estados vacíos, límite incremental y selección visible. Controles nativos utilizables con teclado y deshabilitados durante operaciones; identificadores/correos largos se ajustan al ancho.
- `src/lib/order-search.ts`: predicado compartido con búsqueda previa. Solo relaciones order_id/titular y campos autorizados, sin credencial.
- `src/components/operations.tsx`, `Orders`: retira select, conecta picker y limpia el borrador de devolución al cambiar selección. Acciones y autorización del servidor sin cambio.
- Sin dependencia, SQL, migración, endpoint nuevo o publicación. No cambia el perfil del comprador.

## Verificación

Pruebas en `tests/order-search.test.ts` cubren campos, búsqueda parcial y exclusión de secretos/otras órdenes; `tests/order-filters.test.ts` conserva filtros/fechas. Regresión `tests/e2e/test-order-classification.spec.ts` ahora selecciona por búsqueda en lugar de desplegable: localiza por cada identificador, selecciona, comprueba limpieza del borrador y conserva clasificación de prueba/restauración e impresión. `tests/e2e/order-filters.spec.ts` comprueba los filtros combinados y alcance móvil existentes. Fixtures exclusivamente locales, sin clientes/cobros reales.

Ejecutar `npx vitest run tests/order-search.test.ts tests/order-filters.test.ts`, `npx playwright test tests/e2e/test-order-classification.spec.ts tests/e2e/order-filters.spec.ts`, lint, tipos y build (sin dev simultáneo). Resultado final en PROGRESS. Código local; sin commit/despliegue en esta entrega.

Resultado final:4/4 reglas en2archivos y2/2 flujos de navegador aprobados; typecheck, lint y build de producción con TypeScript aprobados. Captura del selector móvil `.local/order-picker-mobile.png` inspeccionada, sin desborde horizontal y con resultados legibles. La regresión detectó que Field usa defaultValue en su input interno y dejaba texto visible desincronizado al limpiar la búsqueda; OrderPicker utiliza un input controlado dentro de Field, sin cambiar el componente compartido ni los demás formularios. Confirmado que el texto se vacía tras seleccionar, que se limpian borradores y que la clasificación/restauración conserva boletas. Sin datos reales ni producción.

Publicación posterior solicitada junto con la corrección del dashboard de cortesías. Se conserva este código validado, su búsqueda parcial y limpieza local; no se modifica el alcance ni se agrega búsqueda por ID de pago. Resultado final de publicación en ANALYTICS_COURTESY_DIAGNOSIS.md.

Publicado junto con el dashboard: main `e5cdd8428bc9617e5903111ada932f124cc69902`, Vercel success y smoke45/45; búsqueda presente en bundle público.298 unitarias y5 flujos de navegador locales aprobados, incluido selección/limpieza/clasificación de órdenes. Recargar para reemplazar el desplegable por Buscar una orden para gestionar. Las referencias previas a implementación solo local son históricas.
