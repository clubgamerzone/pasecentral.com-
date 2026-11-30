# Próximos eventos e historial de entradas

Implementación local del2026-11-28. Ruta: `/account/tickets` (Mis entradas), tanto para compradores como para personal que consulta sus boletas propias.

## Organización

- Próximos eventos: entradas propias sin usar/anular, con eventos próximos o todavía en curso. Orden por inicio más cercano; entradas de un mismo evento agrupadas por consecutivo. Transferencia pendiente conserva su aviso y no habilita QR.
- Historial de entradas: utilizadas, anuladas, eventos cancelados/finalizados o cuya fecha de cierre ya pasó. Primero los eventos más recientes. Muestra estado, nombre/fecha/lugar, localidad, consecutivo y hora de uso cuando existe. Permite consultar el documento existente sin cargar QR en las tarjetas del historial.
- El contador de bienvenida corresponde a próximas entradas disponibles, no a entradas históricas. Transferir entradas usa la lista próxima y vuelve a filtrar la selección antes de enviar, para no arrastrar casillas de una sección ya archivada.
- Historial de mis compras permanece aparte: son órdenes, que pueden contener varias entradas con estados diferentes.

## Regla horaria acordada

Entrada usada o anulada: historial inmediatamente al recibir el estado actualizado. Evento con status finished/cancelled: historial. Para el resto se usa fin del evento; si no existe, cierre de acceso. Si faltan ambos, el propietario eligió explícitamente mediodía del día siguiente al inicio en America/Bogota. Se calcula con fecha local colombiana, incluyendo cambios de mes/año; no con fecha UTC del inicio.

Este corte sirve solamente para organizar la vista. No escribe una fecha inventada en el evento, no anula entradas, no cambia precios/seriales/QR ni modifica las reglas de acceso. Una fecha desconocida se conserva en próximas para evitar archivar por datos ausentes. La vista recalcula cada30segundos y al recuperar foco; los cambios de estado dependen del refresco normal del servidor.

## Código

- `src/lib/wallet-history.ts`: datos de evento, corte, motivo de historial, partición y orden estables sin modificar tickets originales.
- `src/components/ticket-wallet.tsx`: secciones, tarjetas históricas, contador y transferencia de próximas.
- `src/components/ticket-carousel.tsx`: encabezado Próximos eventos. Se reinicia el carrusel si cambia su lista, evitando una posición fuera de rango al usar o archivar una entrada.
- `src/lib/state.ts`: las filas ya autorizadas incorporan ends_at, admission_ends_at y status del evento como metadatos. Así se conservan fechas/estado cuando un evento terminado deja de aparecer en el catálogo público. No amplía las filas ni permisos devueltos.
- `src/app/globals.css`: tarjetas y encabezados históricos adaptables, botón de consulta completo en móvil.

Sin migraciones, dependencias ni cambios de servidor externos. Exclusivo a entradas del titular; permisos y descarga personal conservan validación en servidor.

## Verificación

Pruebas unitarias `tests/wallet-history.test.ts`: usadas/anuladas/finalizados/cancelados, orden y consecutivos, eventos en curso, precedencia de fin/cierre, borde exacto de mediodía colombiano y cambio de año, fechas desconocidas y eventos fuera del catálogo. Prueba de navegador adicional en `tests/e2e/wallet.spec.ts`: cinco entradas demo con fechas/estados interceptados solo en el fixture; dos próximas ordenadas y tres históricas, sin QR/solicitudes de preview históricas, sin transferir históricas, consulta y ancho móvil/escritorio. No se escriben esos estados ficticios en Supabase.

Ejecución privada aislada: copiar src a `.local/quick-sale-app` (sin .env) y ejecutar `npx playwright test --config .local/playwright-web-regression.config.ts wallet.spec.ts accounts-transfers.spec.ts`; PGlite separado en puerto3100. Capturas temporales `test-results/wallet-history-390.png` y `wallet-history-1440.png`. Resultados exactos en PROGRESS.md. Sin nuevo ensayo físico ni operaciones de producción.

Estado: desarrollo local, pendiente de publicación explícita. No cambian boletas ni datos comprados al organizar su visualización.

## Publicado — 2026-11-30

El propietario autorizó publicar todo lo pendiente. Historial integrado y publicado en d67c7c0bd038b3e446b5d753c3cb2e4a62056177, pasecentral.app/account/tickets. CI del commit exacto: 241 unitarias y 46 E2E aprobados; revisión visual a 390/1440 px y prueba del historial en la batería completa. Smoke remoto confirma el cliente actualizado, sin sesión real de comprador ni datos de prueba productivos. Registro completo: docs/RELEASE_2026-11-30_ALL_PENDING.md. Sin migración o cambios en boletas/pagos.
