# Configuración de impresión por puesto — 2026-11-28

## Diferencia entre pruebas locales y web

El botón web usa window.print en desarrollo y producción; no hay una prohibición por entorno en buyer.tsx/printer.ts. En el PC se confirmó que el diálogo Chrome tenía POS-80C y el diálogo de Windows sí ofrecía STAR POS STAR-iF42. La causa interna de la diferencia entre listas no se ha demostrado. Además, los ensayos físicos aceptados de TEST-019 se enviaron por Winspool/RAW desde scripts locales: no homologaron el diálogo Chrome ni un QZ real desde producción. No confundir esas evidencias.

Preferencias de papel y conexión se guardan en localStorage por origen/navegador. La configuración de un sitio LAN no se copia automáticamente al dominio público. Esto no afirma que Chrome almacene su destino por dominio; esa lista la controla el navegador.

No había proceso QZ activo y no se encontró el ejecutable en su ubicación estándar. La configuración local de dev y los archivos privados de preparación de producción no tenían nombre/certificado/clave QZ; en la UI pública observada tampoco aparecía el botón QZ. No se instaló software ni se cambiaron secretos/cloud.

## Mejora implementada localmente

En documento de orden o lote, para operador autorizado:

1. Panel Impresora de este puesto muestra Modo navegador o Impresión directa con el nombre autorizado.
2. Configurar impresora abre diálogo guiado: explica activación inicial, conexión del conector y alternativa manual. Sin configuración de nombre QZ, Conectar queda deshabilitado y se muestra la necesidad de activación; no simula detección.
3. Con nombre/firmas ya configurados, Conectar verifica QZ y busca la cola exacta autorizada, sin enviar papel. Solo después de éxito guarda modo/impresora en este navegador.
4. El botón habitual Imprimir seleccionadas utiliza el modo recordado. En modo directo comprueba conexión antes de crear trabajos y luego envía los rasters; un fallo no deriva silenciosamente a otra cola ni confirma impresión física.
5. Chrome continúa como alternativa explícita; la web no puede elegir su destino con window.print. El estado solicitado/enviado sigue separado de Papel impreso y verificado.

El tamaño de papel permanece visible; las instrucciones técnicas de Chrome se agrupan en Ayuda para imprimir desde el navegador. Referencias TEST-019 ya no ocupan la explicación principal del producto. Detección/temperatura/desplazamientos no se cambian.

## Archivos

- `src/components/printer-connection.tsx`: estado por navegador y diálogo; clave pasecentral.printer-connection.v1 almacena solo modo/nombre público, nunca QR/credenciales. No concede permisos al compartir un perfil de navegador.
- `src/components/buyer.tsx`: integración para operadores, preflight y botón primario según modo.
- `src/lib/printer.ts`: connectQZPrinter reutiliza firma/certificado, verifica el nombre de la cola y traduce conector cerrado a mensaje útil; no imprime durante conexión. Conserva validación de tickets y formatos.
- `src/components/print-options.tsx` y globals.css: ajustes y presentación adaptable.
- `tests/printer-adapter.test.ts`: cola exacta, conector cerrado, puesto sin activar, sin envíos al conectar.
- `tests/e2e/printer-setup.spec.ts`: diálogo en móvil, modo sin configurar honesto, selección manual recordada, solicitud de impresión/confirmación de cancelación/desbloqueo.

## Activación externa pendiente

Para impresión directa real hay que instalar/abrir QZ Tray en cada PC, configurar NEXT_PUBLIC_QZ_PRINTER, QZ_CERTIFICATE_PEM y QZ_PRIVATE_KEY_PEM (clave solo servidor), desplegar el código y autorizar/probar el puesto con la impresora/material reales. No hacer compras de licencia ni agregar certificados de confianza sin autorización. QZ puede solicitar autorización; suprimir avisos exige firma y certificado de confianza adecuado. Documentación primaria consultada: https://qz.io/docs/getting-started, https://qz.io/docs/signing y https://qz.io/docs/faq.

Esto no está instalado, activado ni probado físicamente todavía. No prometer impresión silenciosa por tener el panel o pasar pruebas simuladas. Conserva la corrección local de límites de firma documentada en PRINT_PRODUCTION_DIAGNOSIS_2026-11-28.md. Sin publicación de esta entrega; resultados en PROGRESS.md.

## Activación autorizada del puesto — 2026-11-28

El propietario autorizó instalación, secretos en Vercel, publicación y una sola prueba ficticia. Se instaló QZ Tray 2.3.0+1 desde la publicación oficial qzind/tray; firma Authenticode válida QZ Industries LLC y SHA256 contrastado con el digest de la publicación. Las observaciones anteriores de ausencia del conector describen el estado previo.

Firma RSA2048/SHA512 de solicitudes en servidor, certificado público de aplicación y raíz propia reconocida por QZ mediante authcert.override. Claves privadas se mantienen en .local/qz-signing y .env.local excluidos de Git; en Vercel jd's projects / pasecentral-demo se guardaron QZ_CERTIFICATE_PEM y QZ_PRIVATE_KEY_PEM como Secret, exclusivamente Production. NEXT_PUBLIC_QZ_PRINTER es Config público y coincide exactamente con la cola STAR instalada. No se compraron certificados/licencias; no se desactivó validación TLS. La raíz privada solo se conserva localmente para renovación. La clave/certificado tienen vencimiento y deben renovarse antes de expirar (fechas en informe privado de certificados). Cada PC adicional requiere instalación y confianza local propias; no copiar claves privadas al PC de un cajero.

Después del despliegue: abrir una orden/lote con permiso de venta → Configurar impresora → Conectar impresora. Si QZ muestra autorización inicial, el operador debe resolverla manualmente. Se conserva tamaño por navegador. Al configurar el puesto puede pulsarse Imprimir una prueba sin validez; genera un documento no persistido de dos partes, QR con prefijo PRUEBA-NO-VALIDA que no permite ingreso y valor cero. Endpoint POST /api/printing/sample exige origen, identidad, permiso sell y rate limit; no inserta órdenes, pagos ni tickets. No usar una entrada comprada para diagnosticar. Prueba solicitada no equivale a papel verificado; se bloquea repetición en esa sesión incluso si se pierde el acuse del conector.

QA: 165 pruebas/20 archivos; lint, TypeScript y build aprobados. Playwright de configuración 1/1 aprobado (modo manual, móvil, persistencia y cancelación). Advertencia webpack por módulo opcional lna de QZ2.3; compilación de producción Turbopack y recorrido funcionan. Pendiente al redactar: despliegue y confirmación física desde QZ; no extrapolar éxito RAW previo.

## Corrección del intercambio de firma — 2026-11-28

La primera conexión real del propietario mostró POST /api/printing/sign 400 JSON inválido. Causa confirmada en qz-tray.js2.3 (sendData/callSign): setSignaturePromise recibe SHA256hex(JSON), no JSON. La prueba anterior enviaba JSON directamente al endpoint y verificaba firma sobre texto crudo; no representaba el protocolo real y no demostraba homologación del conector.

Corrección: qz-signing-client.ts registra temporalmente JSON por su SHA256 mediante setSha256Type (Web Crypto, HTTPS), entrega al servidor el JSON exacto cuando QZ solicita firmar su digest y lo retira inmediatamente de memoria. El servidor mantiene autorización de llamada/cola y límites; calcula por sí mismo SHA256hex(JSON) y firma ese texto con RSA/SHA512, como verifica QZ. No se firma una huella opaca enviada por cliente ni se quitan controles. Cola acotada64, ninguna persistencia/log de contenido. Una petición desconocida exige reconectar. Sin cambios de papel, cortes, oscuridad ni credenciales de entradas.

Pruebas dirigidas8/8: transporte simulado, SHA256 real, firma verificada contra digest con RSA y rechazo de digest opaco/permisos/otra cola/origen, más documento de ensayo sin ventas. No confundir estas pruebas con salida física. Referencias: fuente fijada node_modules/qz-tray/qz-tray.js (setSha256Type/sendData) y https://qz.io/docs/signing, https://qz.io/api/qz.api. Continuar con una única prueba ficticia autorizada solo tras conexión correcta.

Segunda revisión real: QZ recibió la llamada printers.find ya firmada, sin400, pero su log mostró certificate:null. Causa: el callback async(resolve,reject) de certificado es interpretado por QZ2.3 como función async sin argumentos, de modo que se resolvía vacío. Se usa executor normal con cadena Promise y rejectOnFailure:true: un fallo de certificado bloquea conexión, no admite fallback anónimo. Regresión adicional verifica recepción exacta del certificado y rechazo de HTTP500.9pruebas dirigidas aprobadas, lint/tipos/build aprobados. No se envió papel durante la búsqueda de cola.

Verificación publicada: a397d76 corrigió digest y c38d660 corrigió certificado; despliegue AWNBLmxirFxJaki3W7CEfmCr7cDU Production success observado. En Chrome de operador se recargó la versión final y Conectar cerró el diálogo sin error. La UI conservó Impresión directa con cola STAR exacta. Se pulsó una sola vez Imprimir una prueba sin validez (documento ficticio doble); no hubo errores de consola nuevos y QZ registró Printing complete a13:23:04 Colombia. Cola Windows vacía después del envío. Esto prueba el flujo aplicación→firma→QZ→spooler, no legibilidad/alineación en papel: pendiente confirmación física del propietario. No se imprimieron entradas reales ni se crearon compras.
