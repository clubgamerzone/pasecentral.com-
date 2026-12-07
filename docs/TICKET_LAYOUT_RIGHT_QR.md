# Datos a la izquierda y QR a la derecha — 2026-12-07

Solicitud: mover el valor y los demás datos del control superior a la izquierda y el QR a la derecha, y mostrar una imagen en el chat. Cambio local de la plantilla real compartida, sin publicación, operaciones de venta, renovación de credenciales ni envío a impresora.

## Diseño y ubicación

`src/lib/ticket-layout.ts`: conserva la composición70×80mm, con dos tramos70×40. Localidad, fase, precio histórico, rótulo LUGAR, recinto y dirección comienzan en x56; su columna ocupa270puntos. El bloque QR se mueve al espacio x352–528, con el mismo tamaño/módulos enteros y margen blanco de4módulos. Número visible/serial y talón inferior con arte, fecha/hora/lugar se conservan. El bitmap inferior del fixture es idéntico al previo al cambio.

`src/lib/ticket-font.ts`: parámetro opcional maxWidth en el render de contornos Noto Sans. Los textos del panel superior se eliden por ancho medido de glifos para que nombres/direcciones largos no invadan el QR. El precio conserva su tamaño y valor; las otras llamadas sin maxWidth no cambian. No depende de fuentes instaladas o servicios externos.

La plantilla compartida alimenta página, PDF, correo/descarga y bitmaps ZPL/ESC-POS existentes; no se cambia el transporte QZ ni sus ajustes/material. No hay SQL, dependencias nuevas ni rotación de tokens. Aplicar el cambio de código no implica que correos ya enviados se redibujen; las nuevas vistas/documentos usan la plantilla y el historial de entrega conserva sus documentos enviados.

## Vista previa reproducible

`scripts/render-ticket-layout-preview.ts` usa únicamente datos ficticios, un QR fijo sin validez y el arte existente `docs/design/retrofest-composicion-bw-v1.png`. La fecha, precio, recinto y serial son de muestra, no información de un evento real. No usa Supabase ni crea entradas.

```powershell
npx tsx scripts/render-ticket-layout-preview.ts
```

Resultados:

- `docs/design/boleta-datos-izquierda-qr-derecha.png`: imagen real2240×2560 del render digital.
- `docs/design/boleta-datos-izquierda-qr-derecha-preview.png`: presentación800×930 para revisar en el chat, claramente rotulada como muestra sin validez.

Bibliotecas existentes: sharp, qrcode y opentype.js; se reutilizan normalizeTicketArt/renderTicketLayout/ticketTextPath. La imagen de muestra no se generó con IA ni constituye una impresión física.

## Comprobaciones

`tests/printing.test.ts`: mismas dimensiones, dos formatos ZPL, reimpresión idéntica, PDF70×80, píxeles/margen QR en la nueva ubicación, mitad inferior comparada con su hash previo, márgenes del papel y rechazo de contenido inválido. Nuevo caso decodifica con ZXing el QR digital y el raster térmico reconstruido con textos izquierdos exageradamente anchos. `tests/ticket-font.test.ts` verifica el límite de ancho con píxeles reales. El primer ensayo de decodificación usó un buffer térmico RGB como si fuera luminancia; corregida exclusivamente la conversión a gris del fixture antes de pasarlo al lector.

Comando dirigido: `npx vitest run tests/printing.test.ts tests/ticket-font.test.ts tests/printer-adapter.test.ts tests/email-flows.test.ts`:25/25 aprobadas en4archivos. Lint, typecheck y build final Next16.4.6 aprobados. El render se inspeccionó visualmente. Validación de código/decoder no certifica lectura con un celular o Honeywell físico; se requiere una muestra en el papel/material real antes de operar grandes lotes. No se imprimió ni desplegó en este cambio.

## Publicación solicitada — 2026-12-07

El propietario aprueba la vista previa y solicita enviar a producción. Se prepara exclusivamente esta plantilla, límites de texto, pruebas, generador y muestras ficticias; se conservan los cambios previos publicados de administración y los pendientes documentales ajenos al rediseño. No hay SQL, cambios de credenciales o datos de negocio. Tras Vercel success se comprobará la imagen de una entrada existente mediante su endpoint privado y enlace vigente, comparando en memoria con el render local y decodificando su QR a la derecha; no se registran códigos, enlaces, imágenes reales ni datos del comprador. Resultado y SHA se documentan al concluir. Refrescar la vista o descargar un nuevo PDF para obtener el nuevo diseño; los archivos/correos ya generados no se redibujan automáticamente.

### Resultado de publicación

Publicado main `c162eb2facfc60747979986d072cdf9827a72f93`, árbol `038172cef2207745cca54edb4a424896cc6d8a9b` idéntico al snapshot local validado `8a25e0f7c5036be62ea951f1eb4160cb17a47aea`. Conector GitHub autenticado, comprobación del head anterior/sin force y verificación de SHA de ambos PNG ficticios. Main local sincronizado y rama fuente conservada; pendientes documentales de otras tareas preservados.

Vercel success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/4ixs8WrDxmoKv4Mi9Ln1GaVMuiur ; dominio https://pasecentral.app . Fuente final:283/283 unitarias en34archivos, lint, typecheck y build aprobados.

Verificación real del endpoint privado de documentos sobre una entrada existente: HTTP200/no-store, imagen PNG idéntica al render local validado, ambas mitades térmicas idénticas y ZXing decodifica el QR en la región derecha al mismo valor recibido, sin registrar ese valor. Consulta SQL de selección en transacción de solo lectura/TLS verificado; se cerró antes de consultar la app. No se usaron fixtures en producción, ni se generó venta, email, impresión, ingreso o credencial nueva. Arte, imágenes, enlaces secretos y datos reales se mantuvieron únicamente en memoria durante la comprobación. Resumen booleano privado `.local/right-qr-production-render.json`, script `.local/verify-right-qr-production.ts`.

Smoke público26/26 aprobado: políticas cámara/QZ y navegación administrativa anteriores conservadas, entorno production sin demo/filas privadas, autorizaciones de documentos admin/QR/comandos, no-store/origen, login/eventos y móvil/escritorio sin erroresJS. Script `.local/smoke-right-qr-public.mjs`, reporte `.local/right-qr-production-smoke.json`. CI remoto47890927076 seguía en curso al registrar este resultado; no se declara aprobado. Notas posteriores se conservan localmente sin disparar un segundo despliegue solo documental. Aún se requiere validar el nuevo reparto en papel/material real; estas pruebas no equivalen a impresión física.
