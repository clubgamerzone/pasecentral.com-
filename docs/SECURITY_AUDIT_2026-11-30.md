# Auditoría de seguridad — 30 de noviembre de 2026

## Alcance y estado

Solicitud del propietario: revisar fuerza bruta, API expuestas y riesgos para información y datos. Se revisó el árbol local existente (incluye cambios anteriores sin publicar), autenticación, rutas API, autorización de comandos, documentos/QR, cifrado, webhooks, impresión y migraciones/RLS. No se revirtieron trabajos previos. Correcciones locales, sin commit ni despliegue de esta entrega; no se modificó configuración cloud ni se hicieron cobros, envíos o ataques de carga en producción.

Una auditoría acotada no demuestra ausencia de todas las vulnerabilidades. Se distinguen problemas reproducidos, mejoras preventivas y controles externos todavía sin verificar.

## Problemas corregidos

| ID     | Prioridad          | Evidencia anterior e impacto                                                                                                                                                                                                                                                                                       | Corrección y ubicación                                                                                                                                                                                                                                                                                                                                |
| ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Media              | `/api/auth` limitaba por correo a 10/min; cambiar correo repartía los intentos sin presupuesto agregado de cliente. Los fallos de recuperación previos a identificar usuario tampoco consumían ese presupuesto.                                                                                                    | `src/lib/auth-throttle.ts` y `src/app/api/auth/route.ts`: antes de parsear/contactar Auth, 60/min y 300/15 min por cliente; 10/min y 30/15 min por cuenta normalizada. Incluye intentos fallidos. PostgreSQL comparte contadores entre instancias.                                                                                                    |
| SEC-02 | Media              | `jsonBody` leía todo el cuerpo antes de rechazarlo. Uploads dependían del tamaño declarado antes de `formData()`. La aplicación no acotaba por sí misma los bytes recibidos mientras leía.                                                                                                                         | `src/lib/http.ts`: lectura incremental, rechazo temprano y cancelación al exceder límite, incluso sin Content-Length o con valor falso. JSON mantiene 32.000 bytes; firma QZ conserva excepción 256.000. `formBody` usado en avatar (2 MB + sobrecarga), galería y arte (4 MB + sobrecarga); normalizadores mantienen límite individual y de píxeles. |
| SEC-03 | Baja               | `state()` consultaba transferencias recibidas por coincidencia de correo sin comprobar `email_verified`. La aceptación ya exigía identidad verificada; faltaba la misma condición en la lectura de metadatos. Reproducido a nivel del servicio; no se demostró una sesión no confirmada en el Supabase desplegado. | `src/lib/state.ts`: consulta por correo solo para identidad verificada; remitente conserva historial propio por UUID. No cambia propiedad ni QR.                                                                                                                                                                                                      |
| SEC-04 | Media              | La firma QZ comprobaba llamada y nombre de impresora, pero aceptaba formatos de datos y propiedades adicionales de destino. QZ permite archivos/URL y destinos de archivo/host. Requiere sesión con permiso de taquilla; no se ejecutó lectura real de archivos ni se imprimió.                                    | `/api/printing/sign`, `src/app/api/printing/sign/route.ts`: destino estricto por nombre y exactamente un bloque inline `raw/command/base64`, como envía `printer.ts`. Se rechazan file/host, lectura de archivos/URL y HTML. La firma todavía permite comandos crudos del cajero autorizado; no certifica autenticidad comercial de lo que imprime.   |
| SEC-05 | Moderada según npm | Auditoría inicial: 7 paquetes afectados por una cadena de dependencia de desarrollo, originada en minimatch (amplificación de glob / denegación de servicio). No se identificó exposición de esa dependencia a solicitudes web.                                                                                    | `npm audit fix --ignore-scripts`, sin `--force`: actualización compatible del lockfile, typescript-eslint 8.74.0 y minimatch corregido. Auditoría posterior sin alertas conocidas.                                                                                                                                                                    |

Mejoras adicionales: `next.config.ts` añade CSP de base (`base-uri 'self'; object-src 'none'; frame-ancestors 'none'`) y no-store para Auth. `errorResponse` añade no-store a errores de aplicación y Retry-After para límites. Esta CSP parcial no bloquea por sí sola todas las formas de XSS; una política de scripts con nonces exige otra integración y pruebas con Next y QZ.

### Identificación del cliente y límites

Solo se confía en `x-vercel-forwarded-for` cuando el entorno del servidor declara `VERCEL=1`. Se valida IP única y normaliza IPv6. Se ignoran X-Forwarded-For/X-Real-IP enviados arbitrariamente. Fuera de Vercel o sin IP válida se usa un presupuesto compartido conservador; antes de mover el hosting hay que implementar y probar un proxy confiable. No activar VERCEL=1 manualmente en un servidor accesible directamente.

Los identificadores nuevos de cliente/correo se guardan como HMAC con SESSION_SECRET; no se añaden IP/correos crudos a `rate_limits`. La rotación de ese secreto reinicia de hecho las claves nuevas. Filas antiguas creadas por versiones anteriores pueden contener correo en texto y no se eliminaron automáticamente. Queda pendiente una política de retención/limpieza de contadores. Los límites son ventanas fijas; IP rotatorias y ataques distribuidos requieren protección de plataforma. El límite por cuenta es compartido por login, signup y forgot: un ataque dirigido puede provocar una espera temporal para la víctima.

## Verificación remota de solo lectura

Producción `https://pasecentral.app`, sin cookies ni credenciales, 11 GET en total, sin ráfagas ni escrituras:

- `/api/analytics`, `/api/reports`, `/api/preprints`, `/api/printing/certificate` y `/api/owner/maintenance`: 401.
- `/api/state`: 200 público esperado; actor ausente y cero órdenes, boletas, pagos, personas, personal, invitaciones y auditoría en la respuesta anónima revisada. Solo se imprimieron conteos, sin contenido personal.
- `/`: HTTPS con HSTS, X-Frame-Options DENY y caché privada/no-store; CSP ausente en el despliegue observado.
- `/.env` y `/.git/config`: 200 HTML del catch-all, no contenido de configuración. Se confirmó HTML y ausencia de marcadores de variables/configuración Git. El 200 no demuestra exposición de esos archivos; conviene devolver 404 para rutas desconocidas en una mejora de enrutamiento.

No se probaron contraseñas de usuarios, no se forzaron tokens ni se midió capacidad DDoS en producción. Estos resultados no equivalen a una prueba autenticada completa de todos los roles desplegados.

Staging Supabase, conexión PostgreSQL existente de `.env.local`: `scripts/audit-security-readonly.ts` abrió transacción `READ ONLY`, consultó solo catálogos y configuración de buckets, luego ROLLBACK. No ejecutó migraciones ni leyó filas de negocio. Resultado: 39 tablas públicas, todas con RLS; sin permisos de escritura a nivel de tabla para anon/authenticated; 12 columnas sensibles inspeccionadas sin permisos SELECT de navegador; buckets tickets/avatars/event-images privados; migraciones 001–019 presentes. No trasladar estas conclusiones automáticamente a producción: las credenciales live no están disponibles en este entorno local.

## Controles existentes revisados y límites

- Las escrituras de negocio pasan por comandos Zod, permisos en servidor y transacciones; RLS prohíbe escritura directa de navegador en las tablas revisadas. Existen pruebas de aislamiento entre eventos, permisos, concurrencia y revocación.
- Credenciales QR generadas con randomBytes(32), hash SHA-256 para buscar y AES-256-GCM para reconstrucción; no se usa el consecutivo como secreto. Documentos requieren titular, permiso de venta o enlace secreto; pruebas cubren transferencias y alcance personal de administrador.
- Webhooks Wompi verifican firma/ambiente y consultan la API autenticada antes de confirmar; importe, referencia, moneda, idempotencia y cupo se comprueban en servidor. La auditoría no disparó pagos reales ni webhooks contra producción.
- CSRF compara origen exacto en operaciones de navegador; no se confía en un ID de organización/evento enviado para conceder permisos. Worker exige secreto y modo demo/pagos ficticios están bloqueados en producción.
- `.env.example` es el único archivo `.env*` versionado detectado; `.local`, secretos y resultados de pruebas están excluidos del repositorio y del tracing configurado. Esto no es un análisis exhaustivo de secretos históricos en Git ni de artefactos remotos.

## Pendientes externos prioritarios

1. Publicar estas correcciones solo con autorización explícita y hacer smoke posterior del despliegue. Esta auditoría no publica.
2. Verificar en **Supabase producción**, Auth → protección contra abuso: límites efectivos, CAPTCHA para login/registro/recuperación, confirmación de correo y política de contraseñas. Auth tiene endpoints propios accesibles directamente: el límite de `/api/auth` no cubre una llamada directa al proveedor. CAPTCHA requiere conectar el widget/token en la aplicación antes de activarlo; activarlo sin integración puede impedir el acceso. No se verificó ni se cambió esta configuración.
3. Revisar el firewall de Vercel y protección de bots/rate limits antes de ejecutar funciones, especialmente autenticación, `/auth/confirm`, `/api/state`, imágenes sociales y webhooks. Conservar reintentos legítimos de Wompi y puestos que comparten IP; no aplicar un bloqueo global que impida operación. El limitador SQL no sustituye mitigación DDoS en el borde.
4. Repetir el script de catálogos en producción con su configuración segura, revisar usuarios/permisos reales, activar/verificar MFA para cuentas privilegiadas (la app no implementa aún un flujo MFA obligatorio), alertas de fallos y pruebas de recuperación de respaldo. Verificar protección de contraseñas filtradas según disponibilidad del proveedor.
5. Definir limpieza de rate_limits antiguos y monitorización sin guardar QR, credenciales, correos o IP crudos; ensayar fuerza bruta y carga en staging dedicado, con presupuesto de correo deshabilitado/controlado.

## Ejecución y pruebas

Desde la raíz del repositorio:

```powershell
npm ci
npm audit
npm run lint
npm run typecheck
npm test
npm run build
npx playwright test tests/e2e/flows.spec.ts tests/e2e/ticket-art.spec.ts tests/e2e/accounts-transfers.spec.ts tests/e2e/team.spec.ts
npx tsx --env-file-if-exists=.env.local scripts/audit-security-readonly.ts
```

El último comando inspecciona **el entorno que selecciona la configuración**, no necesariamente producción. Usa las variables ya documentadas en README/config.ts; no requiere pegar claves en comandos ni imprimirlas. Si falla, solo muestra nombre/código de error. No desactivar TLS para hacerlo funcionar.

Pruebas nuevas: `tests/auth-throttle.test.ts` (rotación de correo, proxy no confiable, normalización IPv6, ventana larga, concurrencia y privacidad de claves), `tests/http-security.test.ts` (stream cortado, bytes UTF-8, multipart, CSRF y errores), ampliaciones de `auth-recovery.test.ts`, `accounts-transfers.test.ts` y `printing-sign.test.ts`. Se usan datos ficticios y base en memoria; ninguna prueba de abuso toca producción.

Resultados finales: **236/236 pruebas unitarias (28 archivos), lint, tipos y build aprobados; npm audit con cero alertas conocidas**. E2E inicial en copia aislada: 13/17 pasan. Perfil/foto pasa al repetir desde el directorio correcto (el fallo inicial era la ruta relativa del outbox). Tres recorridos siguen sin aprobar: dos esperan `.ticket` y encuentran cero; otro acepta la invitación y muestra el rol nuevo pero no navega de `/invite` a `/account/profile`. No se atribuye su causa completa a esta auditoría ni se declara una regresión E2E limpia. API/permisos/CSRF, venta/caja/acceso y arte de boleta pasan. La copia aislada evitó cerrar el servidor del usuario; Next/webpack mostró advertencias de la dependencia opcional `lna` de QZ. Detalles también en `docs/PROGRESS.md`.

Hardware QZ/impresora y EDA51 no probado en esta auditoría. El endpoint firma un raster real de prueba criptográficamente verificable; eso no demuestra impresión física.

## Fuentes oficiales consultadas

- [Supabase: límites de Auth](https://supabase.com/docs/guides/auth/rate-limits) y [CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha).
- [Supabase: contraseñas](https://supabase.com/docs/guides/auth/password-security).
- [Vercel: cabeceras de entrada e IP](https://vercel.com/docs/headers/request-headers).
- [Next.js: headers](https://nextjs.org/docs/pages/api-reference/config/next-config-js/headers); antes de editar se leyeron las guías instaladas `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` y `03-api-reference/05-config/01-next-config-js/headers.md`.
- [Aviso minimatch GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), identificado por npm audit.
- API QZ contrastada con el código/documentación del paquete fijado `node_modules/qz-tray/qz-tray.js`; compatible con el envío actual de `src/lib/printer.ts`. No se ejecutaron capacidades de archivos o red de QZ.

## Estado posterior: seguridad publicada y base productiva verificada

El propietario autorizó publicar seguridad y luego todo lo pendiente. Versión integrada d67c7c0bd038b3e446b5d753c3cb2e4a62056177 publicada en pasecentral.app con Vercel success; CSP observada en el dominio real y smoke 20/20. CI del commit exacto: 241 unitarias y 46 E2E aprobados, lint/tipos/build. Los fallos del checkout antiguo descritos arriba son históricos; no representan la validación de esta versión integrada.

También se obtuvo acceso de solo lectura a la base real mediante configuración privada ya existente: 39 tablas con RLS, 12 columnas sensibles sin SELECT de navegador, sin grants de escritura de tabla a navegador, tres buckets privados y migraciones 001–019. No se cambiaron filas, políticas o secretos. No equivale a verificar configuración de Supabase Auth, CAPTCHA, MFA ni firewall. Detalle operativo, SHA, respaldo del checkout y evidencias: docs/RELEASE_2026-11-30_ALL_PENDING.md.
