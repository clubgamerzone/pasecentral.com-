# Publicación autorizada — asistencia y netos

El propietario autorizó publicar todos los cambios pendientes el 9 de diciembre de 2026. Incluye asistencia posterior individual/en lote, dashboard compacto y netos estimados en gráficos/tablas/CSV, formato y confirmación de devolución, etiquetas de auditoría y documentación de operación. Las evidencias financieras individuales se conservan en `.local/private-documents/` y carpetas privadas; GitHub recibe únicamente guías sin importes o identificadores privados.

## Base de producción

Aplicada `024_post_event_attendance_indexes.sql`, con respaldo cifrado de las 40 tablas públicas de la base, escrito y descifrado antes del cambio. Solo añade dos índices de auditoría, uno único para solicitudes por evento. Comparación de historial de auditoría antes/después idéntica; RLS, políticas y grants existentes conservados (SELECT autenticado sujeto a RLS, sin nuevos permisos de escritura). No se registró asistencia real ni se modificaron órdenes/pagos como ensayo.

La primera aplicación se revirtió al detectar que una guarda exigía ausencia de todo grant, cuando el esquema vigente permite SELECT autenticado con RLS. Se inspeccionaron permisos reales y se repitió con comparación exacta antes/después, manteniendo la prohibición de grants de escritura. No se debilitó ningún permiso para completar la migración. Herramientas privadas `.local/migrate-attendance-production.mjs`, `.local/apply-attendance-production.mjs`; resultado `.local/attendance-production-migration.json`.

## Validación y acceso

Previo a publicación: 320 pruebas unitarias, cinco E2E de asistencia/analítica, lint, tipos y compilación webpack aprobados. La regresión completa detectó una expectativa CSV antigua de ventas brutas y dependencia de selección implícita de evento en cortesías; se corrigieron conservando las comprobaciones de importe cero y selección del evento adecuado. El escenario nuevo de asistencia archiva su fixture al terminar para no contaminar otros recorridos. Sin sleeps/reintentos arbitrarios ni cambios de autorización.

Asistencia: Control de acceso → Registrar asistencia posterior; también Mis eventos → evento → Ventas y entradas. Gestores autorizados, filtros y selección explícita de hasta 50 entradas por página, motivo y confirmación. Fecha real del registro y origen administrativo auditados; sin inventar hora de llegada ni cambiar ventas. Guía POST_EVENT_ATTENDANCE.md.

Dashboard: tres indicadores principales, sin comentarios secundarios ni bloque explicativo señalado. Los importes conservan la palabra estimadas y no se presentan como abonos bancarios. Guía NET_SALES_WOMPI.md. Las correcciones y limpieza de datos autorizadas anteriormente ya se habían ejecutado; publicar el código no vuelve a ejecutarlas ni devuelve cobros externos de prueba.

Registrar al completar el SHA publicado, resultados del CI/Vercel y comprobaciones de producción. La compilación exitosa no equivale por sí sola a un despliegue disponible. Sin ensayo de impresora/Honeywell real en esta publicación.

Regresión ampliada: primera ejecución completa, 62/66 aprobadas. Se corrigieron las dos expectativas descritas y otras dos dependencias de entorno/historial: el servidor E2E predeterminado ahora fuerza NEXT_PUBLIC_QZ_PRINTER vacío para no heredar la impresora real de `.env.local` (la suite QZ conserva su impresora simulada explícita), y Mis entradas comprueba todas las boletas propias entre próximas e historial. No se eliminan comprobaciones de propiedad ni de ausencia de cobros ficticios. Tres recorridos corregidos de cortesías/asistencia pasaron juntos; regresión completa final y CI se verifican al completar la publicación.

## Primer despliegue y corrección del selector de regresión

Publicado main `7a0dfc0b0b331995056d78e4e7cdc14dc41f4455`, árbol `0f694cc0d310d34fcd257c7939925f340904e904`, idéntico a la fuente local validada. Vercel success, despliegue `7yhPi7GFEuT8eNc8B7KTwc6LQ2PC`; dominio https://pasecentral.app. Comprobaciones HTTP/cliente 12/12 y lectura de datos reales: gestor autorizado consulta asistencia posterior, comprador denegado y credenciales ausentes del listado. Cero escrituras de negocio en estas comprobaciones. Navegador autenticado real no verificado: conexión de control no disponible; cobertura visual autenticada sigue siendo el E2E local.

Regresión local ampliada posterior: 65/66, con lectura de cámara simulada sin resultado; el caso pasó tres ejecuciones aisladas consecutivas sin cambios de código, sleeps o aumentos de timeout. QZ simulado 1/1 aprobado, sin impresión física. GitHub run48250166169: lint/tipos/320 unitarias/build aprobados; 65/66 E2E, incluida cámara. Falló únicamente order-filters porque `table tbody tr` contaba también la nueva tabla de asistencia. Corrección limitada a seleccionar semánticamente la tabla que contiene el encabezado Orden / comprador; conserva todos los conteos y verificaciones existentes. No modifica aplicación, permisos ni datos. El resultado del CI de la corrección se registra al completarse.
