# Google Search Console e indexación — 2026-12-08

## Propiedad y DNS

El propietario solicita verificar Google Search Console para atraer compradores y confirma propiedad de tipo **Dominio: pasecentral.app**. Este método usa TXT DNS, no una metaetiqueta HTML. Los nameservers públicos son ns1.vercel-dns.com y ns2.vercel-dns.com; panel del dominio en Vercel → Domains → pasecentral.app → DNS Records.

Se agregó un único registro TXT en la raíz (Name vacío/apex), TTL60, comentario Google Search Console, con el valor exacto proporcionado por el propietario. No se modificaron ALIAS, CAA, correo ni nameservers. En la pestaña de Search Console del usuario se pulsó VERIFY y Google mostró **Ownership verified**, método Domain name provider. Se abrió la propiedad `sc-domain:pasecentral.app`, con informes inicialmente procesando datos. Mantener el TXT: Google puede volver a comprobarlo. No se guardan en el repositorio cookies, datos de la cuenta Google o credenciales Vercel.

## Bloqueo encontrado y corrección

El layout raíz tenía noindex/nofollow global, heredado por las páginas públicas. Se conserva como valor seguro para rutas privadas; solo se sobrescribe en catálogo (`/`, `/events`, alias `/eventos`), detalle de evento publicado no archivado y `/quienes-somos`. La indexación se habilita únicamente con los ambientes APP_MODE/APP_ENVIRONMENT/WOMPI_ENV de producción, APP_URL=https://pasecentral.app y VERCEL_ENV de producción cuando esté definido. Preview, demo y staging conservan bloqueo.

- `src/lib/search-indexing.ts`: política pública, robots y sitemap. Sitemap consulta únicamente slug de eventos published no archivados; incluye catálogo y compañía, sin cuentas, órdenes, pagos, enlaces privados ni credenciales. No inventa lastmod.
- `src/app/robots.ts`: robots.txt dinámico con sitemap de producción; ensayo bloquea todo. Permite JS/CSS y recursos públicos necesarios para catálogo e imágenes. No bloquea las páginas privadas por robots para que Google pueda leer su noindex; sus controles de sesión/permisos/RLS siguen siendo la protección de datos.
- `src/app/sitemap.ts`: sitemap.xml dinámico; no conecta a DB si el entorno no es indexable.
- `src/app/(platform)/[[...path]]/page.tsx`: canonical del catálogo /events, título/descripción comerciales y robots público. La raíz y /eventos conservan navegación pero apuntan al catálogo canónico para evitar duplicados.
- `src/lib/event-sharing.ts`: metadata de eventos y exclusión de archivados; `quienes-somos/page.tsx` habilita el contenido corporativo público. Las rutas privadas heredan noindex; no se abre acceso administrativo ni se altera autenticación.

Sin migración, dependencias, cambios financieros, imágenes de clientes o solicitudes de boletas.

## Comprobación y uso de Search Console

Pruebas en `tests/search-indexing.test.ts`: producción frente a preview/demo/staging/dominio erróneo, sitemap sin privados/borradores/archivados y ensayo sin consulta DB. `tests/event-sharing.test.ts` cubre metadatos/imagen pública y archivados. `tests/e2e/search-indexing.spec.ts` verifica noindex en ensayo/privados, canonical y robots/sitemap de prueba.

Después del despliegue comprobar en HTTP real: páginas públicas index/follow, privadas noindex, robots200 con sitemap y XML200 con URLs exclusivamente públicas/canónicas. En Search Console → Sitemaps enviar `https://pasecentral.app/sitemap.xml`. Usar Inspección de URL para `/events` y solicitar indexación de la URL canónica. Verificación de propiedad, envío de sitemap y solicitud de indexación son hitos distintos; no significan que Google ya haya indexado o posicionado el sitio. No prometer posiciones, clientes o fecha de aparición.

Fuentes oficiales: https://support.google.com/webmasters/answer/9008080 (verificación), https://support.google.com/webmasters/answer/9012289 (inspección/solicitud; no garantiza indexación). APIs Next consultadas en node_modules/next/dist/docs sobre metadata, robots y sitemap. Resultados de validación/publicación y envío en Google se registran al terminar.

Validación local final:7/7 reglas dirigidas en2archivos,1/1 navegador, lint/typecheck/build de producción aprobados. Fixture antiguo de event-sharing se actualizó con archived_at para reflejar el esquema real y se añadió rechazo de archivados. DNS público consultado en resolver8.8.8.8 devuelve el TXT exacto después de la verificación mostrada por Google. Sin cambios de datos o permisos de aplicación.

## Resultado de publicación y pendiente en Google

Publicado en producción el commit a42f215ff3a4d776943679bdf5fb55fe18df3987, árbol 811922328c5042bb3d79212795c3c0b4a66026b3, idéntico a la fuente validada d3ec747754e49e5adf4d9ebbfc89fe3908267de0. Vercel informó success (7VAnwbFhk8xWVDmQqHVUYitnz8aH). Comprobación HTTP real:27/27 aprobadas en .local/search-console-production-checks.json; públicas indexables, privadas noindex, robots y sitemap XML200 y una URL de evento público. Cero escrituras de negocio. CI remoto48005400310 seguía en progreso en la última consulta; no se declara aprobado.

La propiedad de dominio sí quedó verificada por Google. El sitemap está publicado y declarado en robots.txt. No se confirmó el envío manual en Search Console ni una solicitud de indexación: al retomar Chrome falló la conexión de control de pestañas y la alternativa nativa presentó geometría de ventana inválida. No se continuó con clics sin ubicación verificable. Para terminar: propiedad pasecentral.app → Sitemaps → enviar https://pasecentral.app/sitemap.xml; después inspeccionar https://pasecentral.app/events → Solicitar indexación. No se afirma indexación ni posicionamiento en Google. Este registro posterior de resultados queda local, sin nuevo despliegue de solo documentación.
