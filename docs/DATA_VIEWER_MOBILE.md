# Visual de datos y navegación móvil

Implementación del 2026-11-30, solicitada por el propietario. Rol interno `data_viewer`, etiqueta del producto **Visual de datos**. Acceso por evento, sin membresía general de organización. No se crean cuentas reales ni se envían invitaciones al ejecutar pruebas.

## Asignar una cuenta

En **Equipo y usuarios → Usuarios y permisos → Editar permisos de [persona]**, marcar **Visual de datos** para los eventos que podrá consultar y guardar. La casilla sustituye las otras asignaciones directas de ese evento en el editor. Para personas nuevas: **Invitar a tu equipo → Rol de la invitación → Visual de datos**, seleccionar uno o varios eventos. El usuario acepta con el correo confirmado; la invitación no concede acceso antes de su aceptación. Se reutilizan Supabase Auth y la cola de correo existentes.

Para que toda la cuenta tenga únicamente este modo, debe carecer de roles de trabajo en otros eventos, membresías administrativas de organización y permiso de administrador global. Los permisos heredados existentes se indican en el editor y no se retiran silenciosamente. Las asignaciones entre eventos son independientes: si una persona también es cajero de otro evento, conserva ese permiso en ese otro evento. Para convertir una cuenta operativa a consulta exclusiva, revisar y retirar esos accesos desde las herramientas administrativas autorizadas. No modificar los permisos del propietario para probar el rol.

Al iniciar sesión, una cuenta exclusivamente de consulta abre `/admin?event=<id>` con el primer evento asignado, según el orden de inicio de los eventos. El título muestra el evento. Puede cambiar de evento o consolidar únicamente sus eventos asignados y aplicar fechas, años, audiencia y comparaciones. Los filtros están plegados inicialmente para que los indicadores aparezcan antes en móvil. Tiene gráficas, ventas brutas/netas estimadas, entradas vendidas, disponibles, asistencia, localidades/fases, canales, cobros, audiencia y demás indicadores agregados de la vista general. CSV agregado disponible: descargar datos no modifica los eventos.

Menú exclusivo: **Vista general** y **Mi perfil**, más **Cerrar sesión**. Perfil permite modificar datos/foto/contraseña y mantiene las opciones personales existentes. En Mis permisos se indica el rol y sus eventos. Acceso directo a edición, equipo, taquilla, acceso o wallet se redirige a la vista general. La cabecera no ofrece crear eventos, administrar, órdenes operativas o QR.

## Autorización y datos

- `src/lib/service.ts`: permiso nuevo `analytics`, separado de `view` (este último permite documentos/consulta operativa de entradas). `dataViewerOnly` identifica cuentas de consulta exclusiva. El despacho de comandos rechaza cambios, ventas/compras, caja, impresión, check-in y autoasignación de permisos para estas cuentas; solo permite actualizar perfil propio y aceptar invitaciones verificadas. Los permisos originales protegen rutas/servicios separados de gestión, documentos y pagos.
- `src/lib/state.ts`: `permissions.analytics` y `viewer_only`, lista solo de eventos asignados en modo exclusivo. No envía órdenes, pagos, boletas, QR, equipo, auditoría ni entregas a esas cuentas. Perfil propio y metadatos del evento permanecen disponibles.
- `src/lib/analytics.ts`: consulta agregados únicamente de eventos autorizados por `app_private.can_event(id,'analytics')`. Seleccionar por API un UUID ajeno devuelve403; sin filtros consolida solo los eventos permitidos. Devuelve indicadores y desgloses, no credenciales ni datos individuales de compradores. No se altera el cálculo comercial existente.
- `supabase/migrations/020_data_viewer.sql`: amplía restricciones de roles/asignaciones/invitaciones; actualiza autorización de invitador; permiso SQL `analytics` y metadatos de eventos asignados, incluidos borradores. No concede `view`, `sell`, `manage` o `access` al rol. Las políticas de órdenes/boletas/cobros conservan sus condiciones anteriores. Funciones SECURITY DEFINER con search_path fijado y EXECUTE restringido. Conserva invitaciones históricas de comprador sin permitir crear nuevas.
- `validation.ts`, `team-editor.tsx`, `operations.tsx`, `invitations.ts`, `account.tsx`: alta/edición/invitación/aceptación/etiquetas. Un evento no combina una asignación directa de consulta con roles de operación en el editor; comandos de alta individual y aceptación rechazan esa combinación y remiten a Editar permisos. No se reemplazan permisos por aceptar una invitación.
- `landing-page.ts`, `components/app.tsx` y `analytics.tsx`: destino, pantallas visibles, filtros y menú del rol. Las restricciones de servidor son independientes de los enlaces ocultos.

Revocar la asignación impide nuevas solicitudes de análisis; no hay caché de autorización persistente en cliente. La información ya descargada por un usuario autorizado no se puede retirar de una captura/exportación. No se implementó monitoreo en tiempo real ni se modificaron los roles de cuentas existentes por migrar.

## Menú hamburguesa

`src/components/app.tsx` y `src/app/mobile-navigation.css`, importado después de estilos existentes en `layout.tsx`. Hasta700px, barra compacta con marca y botón Menú. Navegación plegada al iniciar, con controles `aria-expanded` y `aria-controls`. Abre todas las opciones autorizadas y cierre de sesión; cierra al elegir ruta o con Escape, devolviendo foco al botón. Es un desplegable dentro de la página, no un diálogo que requiera atrapar el foco. A320px oculta texto del botón para conservar ancho. Desde701px conserva sidebar de escritorio. Al imprimir se excluyen barra/menú/footer mediante las reglas existentes.

## Ejecución y comprobación

No hay dependencias nuevas. Se usa el stack instalado Next16.4.6, React19.3, PostgreSQL/PGlite, Zod, lucide-react y Vitest/Playwright. Antes de editar se leyó la guía local de la directiva use-client en `node_modules/next/dist/docs/`.

1. En desarrollo local/demo, `npm run dev`; la migración se aplica con el mecanismo local existente. Para nube, usar el procedimiento de migración respaldado descrito en README/guías cloud antes de publicar código que use el nuevo rol. No basta publicar frontend: requiere020 en la base destino.
2. `npx vitest run tests/data-viewer.test.ts tests/state-permissions.test.ts`: alcance entre fiestas, indicadores frente a administrador, bloqueo de comandos válidos, perfil, SQL/RLS con ventas reales ficticias, invitación verificada, revocación y permisos independientes.
3. `npx playwright test tests/e2e/data-viewer.spec.ts`: asignación mediante editor real, destino de login, menú exclusivo y general, navegación móvil/Escape, rutas manuales/API prohibidas, ancho320/390/768/1440 y capturas `test-results/data-viewer-*.png`.
4. Ejecutar `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` y build. No construir mientras Playwright/Next dev use el mismo directorio.

Las pruebas usan datos ficticios y no prueban hardware ni pagos reales. No se aplicó020 en Supabase ni se desplegó esta entrega a producción durante su implementación. Resultados finales y commit se registran al completar los controles.

## Resultado final de la entrega

Fuentes de la función: commit `85b4b04`; comprobaciones de esquema de permisos en pruebas `1dcd07c` y navegación de titularidad de regalos `bba3ee148c9afb3f1308187222c7ce45545e9050`. Rama principal de esta entrega `codex/data-viewer-mobile-menu`; QA aislado en `.local/worktrees/data-viewer-qa` (rama `codex/data-viewer-qa`, junction a node_modules, sin copiar .env ni credenciales).

- **246/246 unitarias**,31 archivos; incluye5 escenarios nuevos de Visual de datos y la comprobación de permisos del estado.
- **51/51 Playwright** en una ejecución completa final,4,8 minutos, sin retries configurados. Incluye el rol, ambos menús, roles existentes, regalos/transferencias, compra/taquilla, caja, preimpresas, impresión del navegador, perfiles/equipo y UI320/390/768/1440.
- Lint, tipos y **build webpack de producción aprobados**. Build en el worktree aislado antes de iniciar su Next dev. Sin cambios posteriores de código de aplicación respecto del build; los commits posteriores ajustan comprobaciones E2E y documentación. El aviso opcional preexistente lna de QZ no prueba ni invalida hardware; no se ensayó impresora/EDA51 física.
- Capturas de Vista general en `test-results/data-viewer-{320,390,768,1440}.png` del worktree; revisión visual del móvil y ancho verificado por navegador.

La primera batería del checkout principal terminó43/51: el double de taquilla carecía de analytics/viewer_only y la expectativa exacta del comprador omitía ambos campos (actualizados conservando denegación); la configuración QZ de .env.local difería del entorno reproducible; hubo carga inicial de UI y transición fría de regalos incompletas. En aislamiento,50/51 antes del ajuste de navegación de la prueba de regalos. Esta prueba ahora obtiene y valida el href real y abre el documento con carga completa para verificar titularidad persistida; conserva aceptación, transferencia, QR individual y resultado. La navegación cliente continúa probada en navigation.spec.ts y en el menú nuevo. No se atribuye una corrección productiva del flujo de regalos a este ajuste de prueba. Después, la ejecución completa final aprobó51/51.

Logs privados: raíz `.local/data-viewer-full-unit.log`, `.local/data-viewer-tests.log`; QA `.local/data-viewer-build.log`, `.local/data-viewer-final-e2e.log`. Las ejecuciones anteriores se conservan para diagnóstico. Repetición: comandos del apartado anterior, sin levantar dos Next dev/build contra el mismo directorio. No publicar resultados locales como validación cloud.

**Estado de publicación:** código y guía guardados en Git local; no se aplicó020 en Supabase, no se enviaron cambios a main remoto, no se crearon/asignaron cuentas reales ni se enviaron correos. Producción continúa con la versión anterior. Activación cloud pendiente de migración respaldada y despliegue autorizado; después comprobar una cuenta de consulta asignada y las denegaciones reales sin modificar eventos ni cobros.

## Publicación autorizada — 2026-11-30

El propietario autorizó expresamente aplicar la migración y desplegar esta entrega. Producción Supabase:020 aplicada en transacción, historial previo001–019 comprobado, respaldo cifrado AES-256-GCM guardado y releído/verificado antes de ejecutar DDL. Copia incluye39 tablas públicas y definiciones anteriores de funciones/restricciones/políticas; se compararon todas las filas anteriores tras migrar, excluyendo únicamente la nueva fila de schema_migrations. Resultado: datos anteriores sin cambios,2 funciones privilegiadas verificadas,6 tablas protegidas con RLS y sin escritura de navegador, función de invitador sin EXECUTE para clientes y análisis anónimo denegado. No se crearon cuentas, asignaron roles, realizaron pagos o enviaron mensajes.

Ejecución mediante pg con TLS y CA verificada, credenciales privadas existentes de producción (no copiadas al repo); script privado `.local/migrate-production-data-viewer.mjs`. Respaldo `.local/backups/data-viewer-production-1796077737633/before.enc`, reporte `.local/data-viewer-production-migration.json`, SHA256 SQL c970e6368ae5460c9172f94f71d15db5684672caaefaf96f59632dc3472ec327. No compartir el respaldo ni sus llaves; recuperación del esquema requiere leer las definiciones preservadas y revisar las asignaciones existentes, conservando operaciones posteriores. No restaurar filas financieras sobre datos actuales para revertir una migración de permisos.

Se prepara publicación de las mismas fuentes de aplicación que aprobaron246 unitarias,51 E2E, lint/tipos y build. Las notas que indicaban entrega local describen el estado previo a esta autorización. SHA remoto, despliegue y verificación pública final se registrarán al finalizar. No se necesita configurar proveedor ni nuevas variables para el rol o el menú.

## Despliegue productivo y smoke

Commit publicado `27cb1a0fa76400c1e7d5120d4338ee06caec10f2`, árbol `e12cd33eababc2914c3a0705be6a5eaa832e7317`, idéntico al de la fuente local preparada `4f53bf0fe01fa5e307db058709c487220523df5e` (mismos archivos de aplicación que pasaron build/E2E). Enviado por conector autenticado GitHub; main local actualizado por fast-forward, rama fuente y worktree QA conservados. Vercel success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/qMABpwArwr6645PSgtb7GYTJHkNG ; dominio https://pasecentral.app .

Smoke productivo39/39 aprobado: login200, hamburguesa compacta y plegada inicialmente, apertura/cierre/Escape/foco, cierre al navegar, anchos320/390/700 y sidebar701/1440, bundle con data_viewer/Visual de datos/viewer_only, estado production sin demo ni información privada, permisos anónimos vacíos y no-store,4 endpoints de análisis/CSV/reportes/mantenimiento401, comandos sin sesión401, login demo403, página corporativa preservada y cero errores del navegador. Revisada captura real del menú abierto390px. Script/evidencia privada `.local/smoke-data-viewer-production.mjs`, `.local/data-viewer-production-smoke.json` y `.local/data-viewer-production-menu-390.png`/mobile.png.

No se inició sesión con una cuenta real Visual de datos ni se asignó una para probar: el propietario no indicó una identidad/evento y se conservaron los permisos de todas las cuentas. La combinación rol→login→evento→API403 sí se verificó en desarrollo (E2E y SQL/RLS); en nube se verificaron migración/esquema, artefactos desplegados y accesos públicos sin crear datos ficticios. Para usarlo ahora, invitar o editar una cuenta desde Equipo y usuarios y asignar exclusivamente Visual de datos a sus eventos, revisando permisos heredados según esta guía.

CI adicional de main: run46527798502/job142233384074, en curso al guardar esta nota; cierre se registra abajo. No hubo compras, cuentas nuevas, cambios de rol ni mensajes. Las notas posteriores al despliegue se conservan localmente para continuidad sin repetir una publicación solo documental; las fuentes y documentación preparada sí están en el commit desplegado.

### Cierre del despliegue

GitHub Actions de main run46527798502/job142233384074 completado **success** para27cb1a0fa76400c1e7d5120d4338ee06caec10f2: lint, tipos,246 pruebas unitarias, build y51 E2E aprobados en Linux. Vercel success y39/39 comprobaciones públicas del dominio aprobadas. Migración020 aplicada y verificada; ninguna tarea de código, migración o despliegue de esta entrega permanece pendiente. El propietario puede asignar el rol por evento desde Equipo y usuarios; no se eligieron usuarios/eventos reales por él. Main local y remoto en el commit publicado, con estas dos notas posteriores conservadas localmente (DATA_VIEWER_MOBILE y PROGRESS).
