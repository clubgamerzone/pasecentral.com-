# Preimpresas: activar o desactivar una selección — 2026-12-07

## Operación

Boletas preimpresas (`/box-office/preprints`) → evento → **Detalle de boletas**. Filtrar por lote y/o buscar número/lote; marcar las casillas individuales o **Seleccionar pendientes visibles**. Máximo300 boletas, solo pendientes/sin venta. Se muestra el contador y existe **Limpiar selección**. Cambiar evento/filtro/búsqueda o actualizar inventario limpia la selección para evitar operar boletas ocultas de otra vista.

- **Activar seleccionadas (N)** abre el cobro existente, con precio congelado del lote y confirmación de importe/caja/transferencia. Deben pertenecer al mismo lote; una selección de varios lotes muestra explicación y deshabilita ese botón. Registra solo las ventas seleccionadas, conserva QR/números y mantiene la división transaccional de órdenes por límite del evento.
- **Desactivar seleccionadas (N)** está disponible para gestores del evento/administración. Abre revisión con cantidad, motivo y confirmación de que es definitiva. Puede abarcar varios lotes del mismo evento. Bloquea exactamente esos IDs, libera únicamente su cupo y conserva auditoría/impresión. No crea ventas ni devuelve dinero.
- Usadas, vendidas, anuladas o desactivadas no se pueden marcar. Las ventas ya activadas se anulan/devuelven por el flujo financiero de Ventas y entradas. No se incorpora una reactivación de boletas desactivadas definitivamente.

El listado general conserva su límite1000; al elegir lote se consulta el endpoint con batch_id para cargar sus filas aunque sea anterior a las últimas1000 del evento. Seleccionar visibles actúa solo sobre las pendientes que se muestran, nunca sobre filas no cargadas. Si hay más de300, filtrar o marcar individualmente hasta el máximo. Activación y desactivación por lote/individual existentes se conservan.

## Implementación

- `src/components/preprints.tsx`: casillas, filtros, selección y acciones; impide activar mezcla de lotes y reutiliza el diálogo transaccional. Los resultados de un refresh antiguo se descartan al cambiar evento/filtro.
- `src/components/preprint-activation.tsx`: título explícito **Activar boletas seleccionadas** para el nuevo acceso. El comando sigue siendo preprint_activate_selection.
- `src/components/preprint-actions.tsx`: target.ticketIds, revisión de desactivación seleccionada; no permite cerrar con Escape mientras envía.
- `src/lib/validation.ts`: preprint_block_selection con evento,1–300UUID únicos, motivo y confirmed=true.
- `src/lib/service.ts`: dispatch existente autenticado/limitado.
- `src/lib/preprints.ts`: permiso manage, bloqueo de evento y filas ordenadas, validación de pertenencia/estado de TODA la selección antes de actualizar. Una fila vendida/ajena/eliminada impide cualquier cambio parcial. Usa estado blocked y auditoría preprint_blocked por lote, con IDs/cantidad/motivo sin credenciales QR.

Sin migración, dependencias, cambios de credenciales ni operación sobre datos reales. Activación sigue con permisos de venta/asignación del lote; desactivación requiere gestionar el evento. Servidor valida aunque se manipulen las casillas o el JSON.

## Verificación

Pruebas en `tests/preprints.test.ts`: subconjunto entre varios lotes, cupo exacto, cero ventas al bloquear, permisos, evento ajeno/ID ausente y rollback, venta previa en selección, límite300/duplicados/confirmación y activación no consecutiva de2 entre5 con cobro exacto/QR preservado. `tests/e2e/preprint-selection.spec.ts` verifica desde UI activación de una parte, desactivación de otra, deshabilitado de vendidas/bloqueadas, selección de varios lotes, limpiar/filtro/búsqueda y ancho móvil. Usa únicamente fixtures DEMO y pago/impresión de desarrollo; no contacta proveedores reales ni imprime.

Ejecutar `npx vitest run tests/preprints.test.ts`, `npx playwright test tests/e2e/preprint-selection.spec.ts`, lint, typecheck y build (sin dev simultáneo en el mismo checkout). Resultados finales en PROGRESS. Código local; esta solicitud no incluye publicar ni activar/desactivar boletas de producción.

Verificado: 25/25 pruebas dirigidas y 288/288 de la suite completa (34 archivos); nuevo flujo de navegador aprobado en escritorio/móvil y regresión de preimpresas aprobada. Lint y build de producción, incluyendo TypeScript, aprobados. Sin migración ni dependencias nuevas; no se ejecutó impresión física. Captura ficticia local: `.local/preprint-selection-mobile.png`. El aviso opcional de QZ Tray sobre `lna` durante dev no impidió los flujos de navegador.

Publicación posterior autorizada junto con lotes de cortesía: main `2ab5e499a8b5c33a5916754bb5eb1aacab397c21`, Vercel success y smoke32/32 en pasecentral.app. Validación combinada292/292 unitarias, navegador, lint y build aprobados. Las referencias anteriores a código local son históricas. Evidencia y límites en PREPRINT_COURTESY.md; no hubo operaciones sobre boletas reales.
