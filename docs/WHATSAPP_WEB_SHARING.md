# WhatsApp Web e imágenes de boletas — 2026-11-28

## Uso

En el documento de entradas, Compartir por WhatsApp Web abre exclusivamente web.whatsapp.com/send con mensaje y enlace protegido cuando el servidor lo permite. El usuario elige destinatario, revisa y envía. Nunca se envía automáticamente.

Si hay una sola boleta válida, intenta copiar su PNG original en ese mismo click; si la copia termina con éxito, pegar en chat con Ctrl+V. Si hay varias, usa Copiar imagen debajo de la boleta que quieras enviar; cada imagen contiene solo esa boleta. Descargar imagen permite adjuntarla desde Descargas cuando no se puede usar portapapeles. El enlace del botón general sigue dando acceso al documento autorizado completo; para enviar únicamente una boleta usa su PNG individual.

Se usa el PNG original de2240x2560 del documento, no una captura de la pantalla ni una miniatura. Conserva ambas partes y el QR de la misma entrada, sin emitir otra. El PDF continúa en Descargar PDF como alternativa. No se precarga ni se descarga PDF al abrir WhatsApp.

El menú de otras aplicaciones provenía de navigator.share. Se retiró por solicitud explícita; tampoco depende de navigator.canShare ni abre wa.me o whatsapp:. WhatsApp Web no adjunta automáticamente el archivo ni la aplicación verifica llegada al chat. La copia de imagen usa ClipboardItem image/png y clipboard.write, y solo anuncia éxito cuando la promesa se resuelve. Requiere HTTPS/navegador compatible y permiso; si falla, mensaje en español y alternativa de descarga. No prometer soporte en Chrome antiguo/EDA51 sin ensayo. Fuente API: https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/write.

## Código y permisos

- buyer.tsx: Web directo antes de esperas; intento de copia de una boleta válida; mensaje/ayuda; mantiene PDF opcional. No redirige a otras apps ni transmite un mensaje por sí mismo.
- whatsapp-web.ts: dominio fijo y texto codificado, sin teléfono/destinatario. Solo construye enlace de acceso cuando el servidor devuelve doc.share. Un titular transferido sin ese token no recibe un enlace público inventado. No guardar enlaces reales/QR en logs.
- ticket-image.ts: valida PNG dataURI, produce Blob sin fetch/await antes de clipboard.write; errores de permisos traducidos, descarga por BlobURL temporal revocada. No canvas/reducción de resolución, proveedor nuevo ni bucket público.
- ticket-image-actions.tsx/print-options.tsx: acciones individuales Copiar imagen/Descargar imagen únicamente para boleta normal válida; no aparecen en stock preimpreso ni usadas/anuladas; controles no-print. Las imágenes provienen del documento ya autorizado; se mantiene owner_only y filtrado de entradas.
- No modifica pagos, emisión, seriales, tokens, impresión física, selección de impresión o reimpresión. No confundir copiar imagen con copiar un archivoPDF al portapapeles.

## Verificación

Cinco pruebas de helpers: URLWeb/acentos/enlace preservado, sin link inventado, PNG válido/tipo, ausencia de HTTPS y permiso denegado sin falso éxito. E2E Chromium con portapapeles real: copia PNG2240x2560 y paste Ctrl+V produce archivo image/png; descargaPNG tiene mismas dimensiones; permiso denegado da error; PDF manual sigue válido. WhatsApp window.open se simula para verificar dominio/path y noopener,noreferrer sin abrir chat real ni enviar mensajes. Caso de una boleta comprueba intento de copia sin requestPDF. Lote preimpreso conserva exclusión. Captura móvil y resultados finales en PROGRESS.md.

Build Turbopack local no resuelve Next a través de junction fuera del worktree. Se usa comando directo node node_modules/next/dist/bin/next build --webpack para build local; Vercel usará dependencias normales y build estándar. npm local absorbe --webpack si se pasa a npm; por eso el binario directo. No se cambia next.config ni dependencias para ese detalle de entorno. Advertencia opcional lna de QZ preexistente.

Worktree .local/worktrees/whatsapp-web/rama codex/whatsapp-web comenzó en origin/main26cf18d. El propietario autorizó ahora publicar también la clasificación de compras de prueba, anteriormente pausada: se incorporará b20ba0e explícitamente. Historial/APK siguen fuera de esta entrega. No se usa CUA mientras siga pendiente takeover de Wompi; configurar ese comercio es tarea pendiente separada.
