# Vista previa de eventos al compartir enlaces — 2026-11-28

## Uso

En Crear/Editar evento, sube la portada y guarda el nombre y descripción. Al compartir la URL pública /events/slug (también /eventos/slug), se emiten en servidor título, descripción resumida, canonical, Open Graph y Twitter summary_large_image. Aplica a eventos existentes y nuevos publicados, sin migración ni registro de cada evento en Facebook. Sin portada se genera imagen de marca con nombre del evento.

Imagen JPEG1200x630 desde la portada actual, con bandas para conservar todo el afiche si es vertical; no recorta nombres o fechas. El formato de la tarjeta final depende de cada red. No confundir esta imagen social con el arte de boleta ni con los QR. La URL de imagen incluye identificador de portada para que al cambiarla cambie la referencia de la imagen.

## Código y privacidad

- src/lib/event-sharing.ts: consulta mínima solo de eventos publicados y metadatos con URLs absolutas desde APP_URL; no usa estado administrativo, compradores ni credenciales.
- src/app/(platform)/[[...path]]/page.tsx: generateMetadata en ambas rutas públicas, sin modificar navegación cliente ni rutas privadas.
- src/app/api/events/[eventId]/social-image/route.ts: GET anónimo que revalida publicación, devuelve JPEG o404; bucket original sigue privado y RLS vigente. Usa sharp existente y contornos de la fuente existente para fallback. Sin proveedores, claves o cuentas nuevos.
- No se cambió la política robots global ni se hizo público un evento borrador/cancelado. Imagen no-store para revalidar estado; las redes pueden conservar sus propias copias. Facebook Sharing Debugger https://developers.facebook.com/tools/debug/ permite revisar el enlace; un resultado local no equivale a una prueba dentro de Facebook.

## Verificación

3 pruebas con PostgreSQL embebido y sharp: metadatos/URLs/cambio de portada/fallback, exclusión realSQL de borradores/cancelados/inexistentes, JPEG1200x630 y conservación de portada vertical. Playwright1/1: solicitud anónima con User-Agent facebookexternalhit recibe og:image y Twitter en el head inicial en /events y /eventos; imagen descargable sin sesión. Lint/tipos/build aprobados; la eliminación posterior de robots explícito conserva herencia global y fue incluida en E2E. Sin publicación aún; se requiere autorización según AGENTS.md. No se publicaron posts ni enviaron mensajes.

## Impresión observada antes de este cambio

Propietario confirmó dos partes completas y QR legible de la muestra QZ. Reportó zonas borrosas en el texto. No se modificó calibración, plantilla térmica ni driver en esta tarea. Nitidez física sigue pendiente; no declarar homologación completa.

## Publicación autorizada y verificación en producción

El propietario autorizó publicar. Commit4d35f3a608f1844c5c6b730e2d5c58b302e4958c; Vercel Production success ASmU6ybnur8ZpRo4N8oXNGtXTcWP. Solicitud sin cookies con User-Agent facebookexternalhit a https://pasecentral.app/events/retro-fest-1-0 confirmó200, og:title Retro Fest1.0, og:image en head inicial; GET anónimo de esa imagen respondió200 image/jpeg1200x630. No se creó una publicación de Facebook ni se asegura que una caché ya existente se refresque sola. Resultado local de inspección en .local/social-live-report.json; imagen pública de QA en .local/retrofest-social-live.jpg. No contiene entradas o QR.

Diagnóstico de captura del Sharing Debugger: propietario mostró lectura de hace6min con título genérico y og:image inferido. Nueva solicitud anónima a producción como facebookexternalhit confirmó título específico RetroFest y og:image explícito en head, imagen200JPEG1200x630. Evidencia apunta a lectura anterior de Facebook, no ausencia actual de etiqueta. Paso siguiente: Scrape Again en el debugger y comprobar hora actual; no se declara actualizada la caché de Meta sin observar nuevo rastreo. No se cambió código ni se crearon posts.

## Nombre del organizador en el título — 2026-11-28

Por solicitud del propietario, title/og:title/twitter:title ahora son Nombre del evento | Nombre de la organización. Consulta pública mínima une organizations.name; no usa llaves, secretos ni datos de cuenta Wompi. Ejemplo real: Retro Fest1.0 | Carnavaleando en el Hipodromo. El dominio/siteName continúa identificando Pase Central. Aplica automáticamente a cualquier evento publicado al crear o modificar su organización, sin migración ni configuración individual de red social.

Código event-sharing.ts; pruebasSQL de join y títuloOG/Twitter en event-sharing.test.ts, crawler anónimo en event-sharing.spec.ts.3pruebas dirigidas, lint/tipos/build aprobados; verificación E2E y producción registrada al terminar. Corrección incluida en autorización vigente de vistas previas. Control Wompi continúa pendiente de intervención manual del propietario; no se usó CUA durante ese bloqueo ni se activó su comercio.

Publicación del título con organización: commit26cf18de257e63334c844ccbbe615a68db709810, Vercel Production success4T99ZEMDzyfa8ffmLqU852p5K5Fn. Verificación anónima facebookexternalhit en RetroFest confirmó200 y og:title «Retro Fest1.0 | Carnavaleando en el Hipodromo», imagen200JPEG1200x630. E2E1/1 en ambas rutas aprobado. El Sharing Debugger necesita nuevo rastreo para reemplazar su copia anterior; no se automatizó Facebook ni se retomó Wompi bajo takeover pendiente.
