# Nitidez de boletas digitales — 2026-11-28

## Causa comprobada

`src/lib/ticket-layout.ts` producía un único PNG de560×640px, umbralizado a blanco/negro, para pantalla, PDF y salida térmica. `src/lib/pdf.ts` lo insertaba a70×80mm: unos203dpi. Al ampliar en pantalla o PDF se veían dientes de sierra y texto degradado. El documento es pequeño y los textos menores ya tienen pocos puntos en una impresora de203dpi. La fotografía de una impresión física adicional sigue siendo necesaria para distinguir pixelación del archivo de transferencia desigual de ribbon/material.

## Cambio local

Se conserva un único diseño y dos salidas:

- Digital:2240×2560px (aprox813dpi a70×80mm), rasterizado directamente desde contornos de letras a densidad288, sin umbral binario. QR dibujado mediante módulos geométricos, conservando la zona blanca y credencial. PNG con paleta16 tonos y sin dithering para contener peso conservando suavizado. Se usa en página, impresión de navegador y PDF de descarga/correo.
- Térmica ZPL: mismos560×640px, dos tramos560×320, umbral170, márgenes, alineación y ajustes anteriores. Comprobación SHA256 del fixture antes/después idéntica. No se modificó oscuridad, velocidad ni comandos físicos.
- `src/app/api/tickets/route.ts`: vista personal QR1080px en vez de360; renderizado de documentos secuencial para no multiplicar memoria de rasters grandes con todas las entradas simultáneamente. Se mantienen autorizaciones, límites y no-store.

No se amplía el bitmap antiguo: se renderizan de nuevo los trazos a alta resolución. PDF sigue siendo raster de alta resolución, no texto editable/vectorial ilimitado. El arte cargado por el organizador conserva el detalle disponible en su imagen original. No se regeneran ni reenvían mensajes ya entregados; los trabajos de correo congelados para reintento conservan su adjunto. No cambian QR/seriales/propiedad/validez. Sin dependencia ni migración nueva.

## Uso y reproducción

Abrir Mis entradas o documento de orden en desarrollo, descargar PDF y ampliar texto/QR; imprimir al100% y tamaño correcto si se ensaya. Tanto descarga como nuevos adjuntos pasan por `ticketPdf`, que conserva tamaño70×80mm y una página por entrada. Con QZ/STAR se siguen utilizando `layout.halves`; más píxeles digitales no incrementan la resolución física del equipo.

Comparación ficticia privada en `.local/ticket-quality/`: antes/después PNG y PDF, PDF renderizado con Poppler `pdftoppm -png -r 450 -singlefile`, y comparison.png (antes izquierda, después derecha). Generador `.local/ticket-quality-compare.ts`, invocado mediante `npx tsx .local/ticket-quality-compare.ts before|after`. No usar datos reales/credenciales QR para capturas públicas. Fixture sin arte:PNG10580→70459bytes, PDF10851→126376bytes; aumenta el peso para obtener nitidez. No prometer esos tamaños para todo arte/lote.

## Verificación

-153 pruebas de reglas/18archivos aprobadas; incluyen10 pruebas de impresión/adaptador, resolución2240×2560, grises en texto, QR completo comparado módulo por módulo (incluido margen), PDF con imagen de alta resolución y tamaño físico correcto, y raster térmico idéntico al previo.
-2 recorridos Playwright de cartera/permisos aprobados en copia demo aislada, sin operaciones en Supabase ni emails reales.
-Lint/tipos/build aprobados. PDFs antes/después renderizados y comparación visual revisada. No hay ensayo físico nuevo de impresión o Honeywell.

Estado: local, sin commit/push/despliegue de esta corrección. Producción conserva b1964de hasta publicación explícita. No se debe anunciar a compradores que sus adjuntos existentes cambiaron.

## Publicación verificada — 2026-11-28

Publicado en https://pasecentral.app mediante commit785a89f7b14c6a83b32698441ddec3665a3c53b1; Vercel success, despliegueAyNhdpENGpHXbRgkDd7eoWe3DDMZ. El estado «local» anterior describe la entrega previa a la autorización.

Se verificó la misma compra confirmada existente antes/después: imagen560×640→2240×2560 y PDF con imagen2240×2560; identificadores y credencial QR idénticos, raster térmico idéntico, misma cantidad de páginas. No se crearon compras/cuentas ni se enviaron mensajes. Consultas SQL solo lectura para localizar el documento y acceso protegido normal de la API, sin guardar enlaces/credenciales en documentación. Evidencia privada no sensible .local/ticket-quality-live/verified.json. No hubo ensayo físico adicional.

Las entradas compradas antes del despliegue obtienen la nueva imagen al abrir su documento o descargar nuevamente el PDF; QR y serial siguen válidos. Archivos ya descargados, impresiones previas, adjuntos recibidos y payloads congelados para reintento no se reemplazan automáticamente. Constancia posterior al despliegue guardada localmente para no iniciar otro despliegue únicamente documental.
