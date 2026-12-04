# Lotes grandes: impresión y activación

Solicitud del propietario: un lote real de 100 preimpresas de Retro Fest 1.0 no avanzaba al imprimir pendientes; necesita activar por lote y por boleta, y publicar la corrección. Autorización de despliegue explícita. No equivale a autorizar que el agente active o registre ventas sobre esas 100 boletas durante las comprobaciones.

## Diagnóstico contrastado

El POST anterior de `/api/preprints` reconstruía y renderizaba todo el lote en una sola respuesta. Cada diseño incluye dos mapas térmicos 560×320 codificados en hex:2×70×320×2=89.600 caracteres por boleta, casi 9 MB para 100, antes de PNG/QR/metadatos. Supera el límite de respuesta de 4,5 MB descrito en [Vercel](https://vercel.com/docs/errors/function_response_payload_too_large). También multiplica el tiempo de generación. El cliente anterior no mostraba progreso y dependía de completar esa respuesta.

Consulta SQL productiva exclusivamente READ ONLY confirmó un lote 100 con 100 pendientes/0 activadas, evento publicado y máximo 10 entradas por compra. No se extrajeron QR, credenciales ni datos de compradores. Por esa regla real, activar 100 no debe crear una orden de 100 ni cambiar el límite del evento.

## Uso

1. **Preimpresas → Lotes → Imprimir pendientes**: carga páginas de hasta 5 documentos y muestra `Preparando boletas: N de total`. Si una llamada falla o tarda más de 45 s, muestra error y **Reintentar preparación**. Impresión/PDF aparecen cuando está completo. No se registran ventas por preparar o imprimir.
2. **Descargar PDF**: para lotes o documentos grandes se ensambla en el navegador, con los diseños ya autorizados y cargados. Conserva una página por boleta, sin enviarlo como una respuesta gigante de la función. Muestra Preparando PDF y evita doble pulsación mientras se genera.
3. **Lotes → Activar pendientes (N)**, o **Detalle → Activar esta boleta**. El diálogo muestra selección, precio fijo del lote, total y número de órdenes. Elegir efectivo (caja propia abierta) o transferencia (referencia y verificación explícita del importe), confirmar cobro y activación. Cancelar no modifica nada.
4. Se preservan consecutivo, serial y QR físico; la activación habilita una entrada por boleta. No registra ingreso. Escaneo/activación individual existente en Taquilla permanece disponible.

Para un evento con máximo 10 por compra, 100 pendientes generan 10 órdenes de hasta 10, cada una con su importe/cobro asignado. La suma es el total mostrado, sin cobro adicional al comprador ni llamadas a una pasarela. Todo ocurre en **una transacción**: fallo en cualquier orden revierte órdenes, pagos, movimientos de caja, emisión y estados anteriores. La misma referencia de transferencia se registra en auditoría para las asignaciones del mismo cobro. No se infiere aprobación por una captura de pantalla.

El máximo de compra no se modifica y la capacidad sigue incluyendo reservas preimpresas. Se limita también el importe por orden al rango entero SQL. Reintentos de la misma solicitud retornan las mismas órdenes; otro intento sobre boletas activadas es rechazado. Asignaciones de vendedor, roles, evento publicado, caja y transferencia verificada siguen siendo obligatorios. No hay enlaces públicos nuevos para QR.

## Implementación

- `src/app/api/preprints/route.ts`: JSON paginado por `after_sequence`, límite 1–5, presupuesto 3 MiB por respuesta, no-store. Autorización del lote en cada página. El GET acepta `batch_id` opcional para obtener todos los identificadores pendientes del lote aunque no esté en el detalle de las últimas 1.000. Sin QR en ese inventario.
- `src/lib/preprints.ts`: `preprintDocument` con cursor estable por secuencia; activación seleccionada con IDs explícitos y bloqueo coherente evento/lote/boletas; agrupación de órdenes y marca idempotente en auditoría. No activa nuevas boletas que aparezcan después de abrir el diálogo. Conflictos de estado rechazan la selección.
- `src/app/api/tickets/route.ts`: mismo transporte acotado para órdenes activadas, incluida la reimpresión de lotes. Vista personal/preview y permisos de entrega se mantienen; filtros de titularidad se aplican antes de paginar. PDF de servidor grande devuelve indicación para usar la descarga completa del navegador; nunca entrega un PDF parcial silencioso.
- `src/components/buyer.tsx`: carga secuencial con AbortController, tiempo por llamada, progreso, errores y reintento, ensamblado PDF con pdf-lib existente. `print-options.tsx` carga imágenes de vista previa de forma diferida.
- `preprint-activation.tsx` y `preprints.tsx`: diálogo individual/lote, precio/total/órdenes, cobro y confirmación; apertura de caja existente. Lista y acciones por permisos existentes.
- `src/lib/preprint-sale.ts`: tamaño máximo de cada orden según límite del evento y rango monetario SQL; compartido entre servidor y aviso del diálogo.
- `src/lib/service.ts`: exclusión de las reservas exactas al convertirlas; emisión múltiple con QR/cifrado original mediante INSERT SQL de conjunto y mapeo por ordinal. No avanza el contador ya asignado al crear el papel.
- `preprint_print_request` bloquea las boletas seleccionadas en conjunto. `preprint_print_results` y `print_results` registran resultados propios de varios trabajos en una solicitud, con autorización, bloqueo, estados finales e idempotencia. Evita 100–200 llamadas y límites de frecuencia al confirmar lotes. Cliente distingue enviado de papel realmente verificado; los flujos antiguos de resultado individual permanecen compatibles.
- `validation.ts`, `audit-labels.ts`, `app.tsx` y `/api/commands`: comandos validados, etiquetas en español y resultados de impresión sin refrescar todo el estado. Funciones de documentos/comandos con duración máxima 60 s, páginas acotadas para no depender de una función larga.
- `supabase/migrations/021_preprint_batch_activation.sql`: extiende el guard de capacidad a una lista privada de reservas en conversión, conserva la variable anterior de activación individual; ordinal hasta 100 para lotes y un índice único sobre la clave idempotente de activación en auditoría. Sin cambios de estado de eventos, boletas o cuentas ni concesión de escrituras a clientes.

No hay librerías nuevas: Next 16.4.6, Zod, pg/PGlite, crypto, sharp/opentype/QR existentes y pdf-lib ya instalado. Guía local de route handlers de la versión Next instalada leída antes de editar. Los secretos de QR siguen en respuestas privadas POST autorizadas y memoria de la vista, nunca en el inventario, URL, documentación o logs.

## Verificación y operación

Pruebas en `tests/preprints.test.ts`: 100 sin duplicación/cambio de QR/cupo/numeración; impresión agrupada propia; rechazo a otro operador; límite de compra con varias órdenes; dos activaciones concurrentes; fallo forzado en la segunda orden que revierte todo y reintento posterior; caja/transferencia/bloqueo; paginación de 100 sin omisiones.

`tests/e2e/preprint-large-batch.spec.ts`: evento ficticio independiente con máximo 10, lote 100, error HTTP no JSON y reintento, 20 páginas de tamaño acotado, 100 documentos en pantalla, PDF 100 páginas, impresión de navegador simulada y confirmación en lote sin activar, activación individual+99 restantes, importe total 1.000.000 COP, 11 órdenes respetando 10, y lectura de la orden resultante con paginación. Diálogo de activación revisado en 390 px. No constituye prueba de salida física ni autoriza activar producción.

Comandos: `npm test`, `npm run lint`, `npm run typecheck`, `npm run test:e2e`, y `node node_modules/next/dist/bin/next build --webpack`. QA aislado en `.local/worktrees/preprint-batch-qa`, sin .env/credenciales y con junction a node_modules; no construir simultáneamente con Next dev del mismo worktree. Resultados, migración respaldada y SHA de despliegue se añaden al completar la entrega. Preparar 021 antes de publicar código de activación agrupada. Mantener sin alterar el lote real durante el smoke.

## Resultados y migración productiva

Validación local final: **252/252 unitarias** (31 archivos), **52/52 E2E** en ejecución completa (5,5 minutos), lint, tipos y build webpack aprobados. Caso nuevo100: carga acotada con reintento HTTP no JSON, PDF100 páginas, confirmación de100 trabajos sin vender, activación individual y99 en órdenes≤10, importe exacto y reimpresión de orden10. Los fallos previos del fixture se debieron a iniciar sin esperar login, publicar antes de los precios Ambos y una simulación de error consumida por StrictMode; se corrigió la preparación del ensayo, sin debilitar las comprobaciones financieras. Cambio posterior solo de nombre de captura para no sobrescribir la del flujo de escáner existente.

Generación privada de la primera página real bajo BEGIN READ ONLY:5 boletas de100 pendientes,1.275.565 bytes, presupuesto3.145.728 bytes. Se usó identidad del responsable ya autorizado mediante servicio interno para verificar lectura/renderizado, no un login de navegador ni una cuenta nueva. Ningún QR/token se imprimió o guardó; solo estadísticas. Script privado `.local/verify-real-preprint-page.mjs`, reporte `.local/preprint-real-page-verification.json`.

Por autorización explícita del propietario se aplicó **021_preprint_batch_activation.sql** a producción tras verificar esquema001–020. Respaldo AES-256-GCM de39 tablas y definiciones anteriores, releído y autenticado antes del DDL; comparación de todas las filas anteriores y políticas RLS intactas. Guard múltiple y compatibilidad individual, ordinal100 e índice idempotente comprobados. SHA256 SQL `3aa100e1eb1e1e1ef314b6d6a3899d56f6106523f83f64a321414d509cbc022a`. Copia privada `.local/backups/preprint-batch-production-1796159832754/before.enc`, script `.local/migrate-production-preprint-batch.mjs`, reporte `.local/preprint-batch-production-migration.json`. No se restaura información financiera sobre operaciones posteriores para revertir un esquema; conservar el respaldo y revisar su definición anterior si fuera necesario.

Después de migrar: lote real100, pendientes100, activadas0. Ninguna venta, pago, mensaje o activación real ejecutada por el agente. La publicación del código y smoke remoto se registran al completarse. La salida física de la impresora sigue requiriendo verificación del operador; la prueba de navegador usa window.print simulado, no prueba hardware.

## Despliegue y comprobación del dominio

Publicado commit `483c84341420c67799ef1c98429de9445b3cf9c7`, árbol `d0e5d9def29075e52f0214495d4a925219081efe`, idéntico a la fuente local preparada `b63af2c8a4dcb21263431d0f187654ee126ae7b3`. Envío mediante conector GitHub autenticado; main local actualizado por fast-forward conservando la rama fuente y QA. Vercel **success**: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/4DMwUF7FdUruFPAH8Ni8ZHh2sumT ; dominio https://pasecentral.app .

Smoke público **26/26**: login, navegación móvil/escritorio/marca y evento real conservados; artefactos desplegados con activación por selección, botones lote/individual, cursor, progreso/reintento y resultados agrupados; estado production sin demo/datos privados; inventario/documentos/activación/resultados de impresión rechazan peticiones sin sesión; cero errores de navegador. Evidencia privada `.local/preprint-production-smoke.json` y script `.local/smoke-preprint-production.mjs`.

Reconsulta productiva READ ONLY posterior al despliegue: **100 pendientes,0 activadas**, evento publicado y límite10 intacto. El agente no imprimió físicamente, no activó boletas, no creó ventas ni envió mensajes. No se usó un login real del operador para un ensayo HTTP autenticado: se verificó la página real mediante servicio interno READ ONLY, la interfaz completa en datos ficticios y el dominio/artefacto desplegado sin exponer QR. Captura exclusiva del diálogo móvil `test-results/preprint-batch-activation-mobile.png` revisada visualmente; reensayo del caso100 aprobado1/1 después de cambiar únicamente su nombre de captura para evitar colisión con la imagen del flujo de escáner.

Para usar la actualización, **recargar la página** antes de abrir Imprimir pendientes. No recrear ni borrar el lote para corregir la carga. Activar pendientes registra cobro real: el usuario debe confirmar el importe/método; el agente dejó las100 sin activar. CI main run46747470159/job143001094004 en curso; su cierre se añade al completarse. Estas notas posteriores quedan locales para continuidad, sin disparar otra publicación solo documental; el código, migración y documentación preparada están publicados.

### Cierre de publicación

CI de main **46747470159**, job **143001094004**, terminó **completed/success** para `483c84341420c67799ef1c98429de9445b3cf9c7`:252 unitarias,52 E2E, lint, tipos y build aprobados también en Linux. La instalación de Chromium tardó varios minutos; no fue un fallo de código. Vercel success y26/26 verificaciones públicas, migración021 y generación de página real privada READ ONLY aprobadas. No queda código ni migración de esta entrega por publicar. No se activaron boletas reales ni se hicieron cobros; última consulta conservó100 pendientes y0 activadas. La operación física posterior la realiza el usuario desde los nuevos botones con confirmación del cobro.

### Aclaración del límite de firmas QZ — 2026-12-03

El propietario pregunta si ya se pueden imprimir100 sin problemas después de haber recibido429 al enviar75. Revisada la fuente actual y main remoto a78fe4ffffcef0ce7152eb8c96140918339a780f: /api/printing/sign conserva rateLimit por usuario60 solicitudes/60s; connectQZPrinter firma también printers.find y QZTrayAdapter realiza qz.print por boleta. No se implementó espera/reintento automático para este límite. La paginación/preparación/PDF100 y el registro agrupado de resultados NO eliminan ese límite de firma. Por tanto no asegurar que100 impresiones directas QZ en una tanda rápida funcionen: pueden repetir429. La prueba E2E100 usa impresión de navegador simulada y PDF, no homologación física de QZ/impresora. Consulta explicativa sin cambios de lógica, límites, despliegue ni impresión real. Fuentes src/app/api/printing/sign/route.ts, src/lib/service.ts (rateLimit) y src/lib/printer.ts.

El propietario autorizó después implementar cola con esperas/reintentos y lotes300, comprobar y publicar. El estado vigente de esa entrega se documenta en docs/PREPRINT_300_PRINT_QUEUE.md; la aclaración anterior describe el código a78fe4f previo a ese ajuste.
