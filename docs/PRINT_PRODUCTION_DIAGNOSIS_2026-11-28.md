# Impresión desde producción: diagnóstico del 2026-11-28

## Hallazgo del diálogo Chrome

El propietario informó que el diálogo aparece pero no sale papel y parece no detectar la impresora. Se comprobó sin imprimir: cola STAR instalada en USB002, driver iDPRT iF4 (203dpi), dispositivo USB presente/OK y Spooler activo. No había trabajos en la cola STAR. En la ventana real de producción de Chrome, el diálogo mostraba Destination=POS-80C, otra cola distinta de STAR POS STAR-iF42 (ZPL 203 dpi). El problema observado es selección del destino, no una prohibición general de producción ni ausencia física de detección USB.

Para probar: en Destination → See more destinations seleccionar STAR POS STAR-iF42 (ZPL 203 dpi); papel70×40mm, escala100%, sin márgenes/encabezados/pies. Si se canceló una solicitud anterior, en Pase Central elegir No se imprimió/cancelé para desbloquear la selección. Solo marcar Papel impreso y verificado después de comprobar el papel. Abrir/cerrar el diálogo o registrar un print_job no confirma salida física.

La app mantiene impresión de boletas vigentes para operadores con venta del evento; usadas/anuladas quedan bloqueadas. Dos solicitudes anteriores fallidas y una solicitada se observaron en producción durante este diagnóstico; no se modificaron sus estados, no se enviaron trabajos ni mensajes y no se cambiaron puerto/driver/configuración de material. No se publicó código.

Inspección Windows mediante habilidad computer-use, sky/UIA en node_repl, sin capturas de QR/documentos privados. Navegación por teclado a pestaña Pase Central y apertura de Ctrl+P. La selección automática de destino no se pudo confirmar por error del helper coordinate input geometry is unavailable; no se afirmó haber cambiado la selección. Se dejó abierto el diálogo para selección manual y se reinició la sesión del helper al terminar. No guardar índices efímeros de UI ni enlaces de entrega.

## Defecto independiente de firma QZ corregido localmente

Durante revisión de código se encontró que un ZPL doble genera unos120KB tras base64. La ruta `/api/printing/sign` limitaba request a25000caracteres y el lector general HTTP a32000bytes. Esto rechazaba el raster antes de firmarlo. No explica el caso comunicado del diálogo de Chrome: ese flujo usa window.print y no QZ. Además no había proceso QZ Tray activo en el PC.

- `src/lib/http.ts`: jsonBody(req,maxBytes=32000) conserva límite general; solo permite a cada ruta fijar un límite interno concreto.
- `src/app/api/printing/sign/route.ts`: excepción acotada a256000bytes y request200000caracteres, después de autenticar y comprobar permisos/rate limit; mantiene origen, llamadas permitidas e impresora autorizada.
- `tests/printing-sign.test.ts`: ZPL doble real de muestra supera límites antiguos, firma SHA512/RSA verificable, niega otro origen/operador sin permiso/otra impresora/otra llamada, conserva límite general y máximos de la excepción. No manda papel.

5 pruebas de firma/adaptador aprobadas. Resultados lint/tipos/build en PROGRESS.md. Cambio local, pendiente de autorización explícita para publicar; no instala ni configura QZ ni demuestra impresión física. La conexión al dispositivo y la configuración/firma QZ deben probarse separadamente antes de prometer salida directa.

## STAR ausente del destino Chrome: ruta Windows verificada (2026-11-28)

El propietario informó que STAR no aparecía en Destination. Se confirmó otra vez que la cola USB002/driver iDPRT estaba instalada y normal. En Chrome seguía Destination=POS-80C. Se abrió el diálogo del sistema mediante Ctrl+Shift+P desde la vista previa; apareció la ventana Google Chrome - Print (Windows Print, proceso explorer). En Printer se observó seleccionada STAR POS STAR-iF42 (ZPL203dpi). No se cambió driver, puerto, estado de trabajos ni configuración de seguridad, y no se pulsó Print.

Ruta práctica: desde la vista previa de Chrome pulsar Ctrl+Shift+P (impresión con diálogo del sistema), comprobar Printer=STAR y luego pulsar Print manualmente. Se dejó esa ventana abierta para el propietario; salida física y registro/calidad todavía pendientes de comprobar. Este hallazgo demuestra que Windows sí ofrece la impresora aunque la lista/destinos recientes de Chrome no la muestre. No se concluye avería ni se reinstala por ello.

Inspección mediante computer-use/sky, solo texto UIA, sin captura del QR; helper liberado al terminar. IDs de ventana/elementos son efímeros y no deben reutilizarse. No se guardan datos personales o documentos de la boleta en esta guía.
