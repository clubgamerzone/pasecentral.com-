# Publicación completa — 30 de noviembre de 2026

## Autorización y contenido

El propietario autorizó publicar seguridad y después amplió expresamente: «envia todo lo que tengamos para que todo esté up to date». Se integra todo el código/documentación pendiente con `origin/main` vigente, conservando las correcciones ya publicadas. Base productiva: `8a68a0a9da57e2404176a7f9eeef9ac17ac02768`. Snapshot original preservado: `47a85fb3d253191bdb1ef7a07802f8acff23c9ce`, rama `codex/full-source-20261130`.

Preparación en `.local/worktrees/full-production`, rama `codex/full-production-20261130`. La fusión conserva las pruebas y utilidades más recientes de main; se resuelven conflictos exclusivamente documentales conservando evidencia histórica y aclarando aquí el estado actual. No se publica el checkout antiguo encima de main ni se revierten las funciones ya operativas.

Novedades de la versión:

- Seguridad de autenticación, límites de cuerpos JSON/multipart, lectura de regalos, firma QZ y dependencias: `docs/SECURITY_AUDIT_2026-11-30.md`.
- Mis entradas (`/account/tickets`): separación de próximos eventos e historial, orden y reglas de transferencia de próximas, metadatos de evento para entradas fuera del catálogo: `docs/WALLET_HISTORY.md`.
- Documentación operativa y de investigación acumulada; Bre-B continúa siendo investigación y no una integración activa.
- Código fuente de la terminal Android DEV y guía quedan guardados en Git. La publicación web no compila, instala ni distribuye una APK de producción. No se afirma compatibilidad de hardware por guardar el código.

Mantenimiento del propietario, límites por evento, copia de imágenes y ventas netas ya presentes en main se conservan. No hay nuevas migraciones respecto de main; no se reinician ni limpian eventos, cuentas, caja o compras. No se hacen pagos ni correos de prueba en producción.

## Verificación de base productiva

Se reutilizó la conexión privada ya documentada por anteriores publicaciones, con certificado TLS y transacción `BEGIN READ ONLY`; el script del informe de seguridad consulta únicamente catálogos/configuración, no filas de negocio. Resultado real: 39 tablas públicas con RLS; ningún grant de escritura a nivel de tabla para anon/authenticated; 12 columnas de secretos/hashes/cifrado sin grant SELECT de navegador; buckets tickets/avatars/event-images privados; migraciones 001–019 presentes.

Script repetible público de metadatos: `scripts/audit-security-readonly.ts`. Adaptación privada que toma la configuración existente sin imprimirla: `.local/audit-full-production-release.ts` del checkout original. No se cambiaron secretos, roles ni políticas cloud. La revisión no confirma los límites de Supabase Auth, CAPTCHA, MFA o firewall de Vercel; esos pendientes del informe siguen separados del despliegue de código.

## Validación de la versión integrada

241/241 pruebas unitarias (30 archivos), lint, tipos y build webpack local aprobados. `npm audit`: cero alertas conocidas. El build local usa `node node_modules/next/dist/bin/next build --webpack` porque node_modules se comparte mediante junction; CI/Vercel instalan dependencias normales y usan `npm run build`.

Pruebas completas de navegador y despliegue: registrar el resultado final debajo cuando concluyan. Los fallos del ensayo anterior sobre el checkout antiguo no se consideran aprobados hasta completar esta repetición sobre la versión integrada.

Evidencia privada local: `.local/worktrees/full-production/.local/full-release-e2e.log` y `full-release-build.log`. No versionar .env, QR, enlaces de entrega, datos personales, keystores, binarios APK, bases demo ni artefactos de captura.

### Ensayo de navegador local de la versión completa

Primera batería: 45/46 recorridos aprobados. La consulta de una boleta de regalo falló por espera de la vista durante recompilaciones de Next/webpack; en la traza, aceptación y petición autorizada del documento respondieron 200. Repetido ese recorrido completo en un servidor de pruebas nuevo, con la misma versión: 1/1 aprobado, incluyendo aceptación, consulta y transferencia de vuelta. No se debilitó la prueba ni la autorización y no fue necesario cambiar la lógica de negocio. Invitación, compra, permisos/CSRF, caja/acceso, mantenimiento, límites e historial pasan. La comprobación remota completa del commit es la validación final antes de promover main.
