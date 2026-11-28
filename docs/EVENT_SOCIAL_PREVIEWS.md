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
