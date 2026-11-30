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

## Publicación verificada — 2026-11-30

Publicado en https://pasecentral.app el commit d67c7c0bd038b3e446b5d753c3cb2e4a62056177, árbol 514f898d6cb9f602e97e74af48fd770b437d1695. Vercel de producción success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/5Fq1PqK9W8BWfQ81385WukP2uB6C (diferente del preview de la rama). Main remoto y checkout principal actualizados a ese SHA.

CI completo del mismo commit, antes de promover: run 46478289320, job 142058326918, success; 241/241 unitarias y 46/46 E2E, lint, tipos y build. Se validó la versión integrada conservando los arreglos/pruebas recientes de main; los fallos del checkout antiguo no se trasladan al resultado de esta versión. La ejecución automática adicional de main 46479503849, job 142062673060, seguía en curso al registrar esta nota; no se afirma concluida.

Smoke público posterior: 20/20 comprobaciones. Evento y login cargan; environment=production, demo=false; no datos privados en estado anónimo; cinco APIs privadas responden 401 y no-store; Auth rechaza origen ajeno 403/no-store; CSP nueva activa; bundle incluye Historial de entradas; sin errores JavaScript. No se inició sesión real ni se hicieron compras, envíos, migraciones o escrituras de negocio. UI autenticada/historial/transferencias cubiertos por E2E del commit exacto; hardware no probado.

RLS/buckets/migraciones de producción se comprobaron READ ONLY según esta guía. CAPTCHA, límites directos de Supabase Auth, MFA y firewall de Vercel siguen pendientes de verificación/configuración, sin inventar activación. Android se conserva como fuente DEV, sin APK productiva; Bre-B sigue investigación.

Evidencia privada: .local/full-production-release.json y .local/full-production-release-smoke.json; script .local/smoke-full-production-release.mjs. El checkout original se preservó sin cambios posteriores antes de actualizarlo: snapshot 47a85fb3d253191bdb1ef7a07802f8acff23c9ce y stash con mensaje Preserved original source already published in d67c7c0. No aplicar ese stash sobre main: contiene las fuentes anteriores ya integradas, no trabajo pendiente de publicación. Archivos .env y datos .local quedaron intactos.

Estas notas posteriores al despliegue se guardan localmente para continuidad sin disparar otra publicación solo documental; todo el código pendiente y la documentación preparada de la entrega sí se incluyeron en el commit publicado.
