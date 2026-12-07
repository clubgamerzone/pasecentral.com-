# Lotes de300 y cola QZ — 2026-12-03

El propietario autoriza ajustar impresión directa tras el429 al enviar75 boletas, ampliar lotes a300, comprobar y publicar. La corrección previa de documentos/PDF100 no resolvía firmas QZ. Esta entrega mantiene el límite del servidor y regula el cliente.

## Uso

En **Preimpresas → Crear lote**, introducir de1 a300 boletas. El límite de cupo disponible del evento/localidad sigue aplicando; crear reserva papel, no registra una venta. **Imprimir pendientes** conserva carga paginada y PDF completo. Se pueden imprimir y activar selecciones de hasta300, con confirmación de cobro y permisos existentes. La activación agrupada divide órdenes según el límite configurado por evento y el máximo interno100, dentro de una única transacción: un lote300 no permite saltarse un límite de10 por compra.

En impresión directa QZ, seleccionar boletas y pulsar Imprimir. El progreso muestra **Enviadas a QZ Tray: X de N**. La cola firma como máximo una solicitud cada1250ms (hasta48/min por pestaña); incluye consultas de impresora. Para100 envíos supone aproximadamente2min y para300 unos6min como mínimo si cada boleta requiere una firma y los demás pasos fueran instantáneos. Red, otras pestañas, preparación y dispositivo añaden tiempo. Mantener esta página abierta y el equipo despierto; no repetir clic, recargar ni navegar durante el envío. El navegador advierte al intentar cerrar/recargar mientras está activa la impresión. No hay reanudación automática después de cerrar la página.

Un429 de firma espera al menos61s, respeta Retry-After numérico hasta120s más margen y reintenta la misma solicitud hasta dos veces adicionales. Solo se repite la obtención de firma, antes de enviar al dispositivo. Los errores de red, permisos o respuesta inválida detienen el envío. No se repite automáticamente qz.print: una respuesta perdida podría corresponder a papel ya impreso.

Si se interrumpe un lote, se conserva el número de envíos aceptados por QZ y se trata la boleta en curso como incierta. Las anteriores quedan enviadas; la incierta requiere revisión; las posteriores se registran fallidas/no enviadas y quedan seleccionadas para una nueva solicitud después de resolver la revisión. La pantalla enumera las boletas que deben revisarse. Verificar esas boletas antes de confirmar Papel impreso y verificado o No se imprimió/cancelé. No confirmar todas si solo salió una parte; comparar números y resolver el resultado real antes de volver a seleccionar/reimprimir. El estado enviado nunca prueba salida física.

## Código y seguridad

- `src/lib/qz-signing-queue.ts`: cola secuencial de firmas compartida por la pestaña, reloj monótono, intervalo1250ms, timeout HTTP20s y reintento exclusivo429, sin persistir ni registrar solicitudes/QR. `QzPrintInterrupted` conserva el índice de la interrupción.
- `src/lib/printer.ts`: callback QZ toma una sola vez el JSON original de qz-signing-client; reintentos reutilizan ese contenido. Adaptador conserva un qz.print por boleta, mantiene orden y emite progreso; una interrupción no vuelve a enviar boletas.
- `src/components/buyer.tsx`: progreso, protección antes de cerrar, correspondencia trabajo↔boleta por ID (no por orden de RETURNING), registro separado de enviados/no enviados y revisión explícita del envío incierto. El navegador sigue teniendo su confirmación manual de impresión.
- `src/lib/validation.ts`, `src/components/preprints.tsx`: creación, activación seleccionada, solicitud y resultado de impresión preimpresa hasta300. El cuerpo máximo JSON sigue32KB; las listas de300 UUID caben. Compra pública, devolución por orden y límites financieros conservan sus límites actuales.
- `src/lib/preprints.ts`: límite interno de documento no paginado301, compatible con lote300; API sigue páginas privadas≤5/3MiB, sin aumentar payloads.
- `supabase/migrations/022_preprint_batches_300.sql`: sustituye solo preprint_batches_quantity_check por1–300. No cambia filas, RLS, roles, ordinal financiero100, cupos, precios ni QR de lotes existentes. Aplicar antes de publicar la UI300.

No se eleva el límite de firmas `/api/printing/sign`:60 solicitudes/60s por usuario; autorización, impresora permitida y validación de contenido permanecen iguales. Dos pestañas/equipos de la misma cuenta comparten presupuesto en servidor; pueden requerir esperas o detenerse tras agotar reintentos. Se recomienda un solo lote por puesto/cuenta a la vez.

Sin dependencias nuevas: QZ Tray2.3.0, Next16.4.6, TypeScript, fetch y bibliotecas existentes. Contrato de firma consultado en [documentación oficial QZ](https://qz.io/docs/signing), además de node_modules/qz-tray/qz-tray.js. QZ envía por WebSocket solo después de resolver la firma; no se altera el timestamp/JSON entre intentos ni se expone la clave privada al cliente.

## Pruebas y ejecución

QA aislado `.local/worktrees/preprint-300-qa`, sin .env ni servicios reales, node_modules compartido por junction. No construir en paralelo al servidor Next del mismo checkout.

```powershell
npm run lint
npm run typecheck
npm test
npx playwright test
npx playwright test --config playwright.qz.config.ts
node node_modules/next/dist/bin/next build --webpack
```

Pruebas relevantes:

- `tests/qz-signing-queue.test.ts`:300 firmas concurrentes serializadas bajo48/min,429/Retry-After, agotamiento acotado y recuperación de cola, errores distintos de429/firma inválida sin reintento.
- `tests/printer-adapter.test.ts`:300 envíos simulados/progreso, fallo en segunda boleta sin repetir primera/segunda ni continuar, callback real de firma con digest/JSON y429 recuperado con reloj simulado.
- `tests/printing-sign.test.ts`: servidor conserva429 y Retry-After60 al superar60 firmas.
- `tests/preprints.test.ts`: crea300 idempotente, rechaza301 en validación/SQL, imprime300 sin vender y activa300 en tres órdenes≤100 conservando hashes/QR y pagos únicos. Se conserva el caso100 y las pruebas anteriores de concurrencia/rollback/permisos.
- `tests/e2e/preprint-large-batch.spec.ts`: carga300 por≥60 páginas acotadas, recuperación de error, PDF300 páginas, registro de impresión ficticia, activación individual+299 respetando límite10 (31 órdenes,3.000.000COP ficticios) y reimpresión de una orden10.
- `tests/e2e/qz-print-queue.spec.ts` y `playwright.qz.config.ts`: proyecto separado con impresora ficticia, SDK QZ real, firma/transportes simulados y reloj controlado. Ensaya429, fallo en segunda boleta, revisión individual confirmada/fallida y selección restante, sin repetir envíos. CI lo ejecuta después de los57 flujos normales; no habilita una impresora simulada en producción.

El ensayo dirigido de interfaz300 pasó1/1 en2,8min; los resultados finales de regresión, lint/tipos/build, migración y despliegue se añaden al completar la entrega. El primer ensayo unitario detectó el límite interno antiguo101 al consultar documentos sin paginación; se corrigió a301. No se ha probado salida física de100/300 ni se ha hecho una venta/activación real durante este trabajo. Los tiempos simulados de firma no homologan impresora, driver o papel.

## Migración y operación productiva

Procedimiento privado preparado `.local/migrate-production-preprint-300.mjs`: conexión TLS verificada a la misma producción documentada, historial esperado001–021, bloqueo breve solo de preprint_batches y copia AES-256-GCM de sus filas/constraints/RLS, releída y autenticada antes del DDL. Compara filas y políticas después, verifica máximo300 y ordinal100 preservado y registra022. No crea lotes de prueba ni activa entradas en producción. Credenciales obtenidas de configuración privada existente; nunca versionadas ni impresas. Reporte de aplicación, SHA y publicación se añaden al concluir.

Reversión: no reducir SQL a100 si ya existen lotes mayores. Preservar filas y QR; una corrección debe ser compatible con los nuevos lotes. No restaurar ventas/caja sobre operaciones posteriores ni borrar lotes para revertir esta entrega.

Migración022 aplicada a producción después de aprobar las pruebas SQL/unidad300 y el ensayo dirigido de interfaz. Respaldo cifrado `.local/backups/preprint-300-production-1796356910875/before.enc`, releído/verificado antes del ALTER. Reporte `.local/preprint-300-production-migration.json`: máximo300, ordinal financiero100 conservado, filas de lotes y RLS idénticas, cero escrituras de negocio. SHA256 SQL73935e850f7c6ba4a87b51bed555094230d93beecf7cf0fdbd670e9a18bab3a2. El código seguía pendiente de publicación al aplicar el cambio compatible con la versión anterior.

## Validación final de la fuente

**266/266 unitarias** (33 archivos), **57/57 E2E** completos en8,2min, lint/tipos y build webpack aprobados. Después de añadir confirmación individual del resultado parcial se repitieron **4/4** recorridos relacionados de preimpresas/puesto y **1/1 QZ** en navegador con SDK real y transporte simulado; build final aprobado sobre esa misma fuente. Archivos de código/pruebas comparados por hash con QA, idénticos. El caso QZ verifica el429 recuperado, solo dos envíos al fallar el segundo, un resultado enviado, revisión de dos boletas por separado y selección de las dos pendientes para reintentar conscientemente; lote sigue sin vender. No es una prueba de hardware.

Logs locales: `.local/worktrees/preprint-300-qa/preprint-300-unit-final.log`, `preprint-300-regression.log`, `preprint-300-qz-browser.log`, `preprint-300-final-related.log` y `preprint-300-build-final.log`. Advertencia preexistente del opcional lna en QZ, con fallback WebSocket usado correctamente en el ensayo. No se añade ese paquete ni se cambian drivers. Fuente y commit local se encuentran mediante `git log --all --grep="preprinted batches to 300"`; SHA de main/despliegue y smoke público se anotan al publicar.

Se contrastó también [PrintSocketClient.java](https://github.com/qzind/tray/blob/master/src/qz/ws/PrintSocketClient.java) y [Constants.java](https://github.com/qzind/tray/blob/master/src/qz/common/Constants.java) del proyecto oficial: validan el timestamp con VALID_SIGNING_PERIOD15min en la fuente consultada. Los reintentos de firma están acotados y no modifican el JSON; no se infiere de esta lectura una homologación de la versión instalada en cada puesto.

## Publicación verificada

Publicado main `b3f22ba181f9226305f1ddf97e0b42a1a82a338e`, árbol `0bafe228848779421dd00041bc6b977a67a1ba59` idéntico al snapshot local validado `f706275c9876df4fe92616e7a3a8362922ef5c13`. Envío por conector GitHub autenticado con comprobación del SHA anterior/sin force. Main remoto/local sincronizados y rama fuente conservada. Vercel **success**: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/GdVhdquy956CLRr57gtjhUVKwTsS ; dominio https://pasecentral.app . SQL022 ya aplicada y verificada según el apartado anterior.

Smoke público **27/27**: bundle real con máximo300, progreso/pausas/revisión por boleta, cámara y transporte paginado conservados; HTML/login/evento/marca y menú móvil/escritorio correctos; estado production sin demo/datos privados; firma/documentos/creación/impresión/activación/acceso sin sesión rechazados401; no-store y cero errores JavaScript. El primer comprobador buscaba una tilde literal que el minificador codificó como hexadecimal; inspeccionada la cadena pública y corregido únicamente el marcador del script, sin cambiar aplicación. Script privado `.local/smoke-preprint-300-production.mjs`, reporte `.local/preprint-300-production-smoke.json`.

CI del commit exacto run47264273484/job144810967564 sigue en curso al registrar la publicación; no se declara aprobado. La validación local final indicada arriba sí está concluida. No se hicieron lotes, ventas, activaciones, impresiones físicas ni mensajes reales por el agente. Recargar antes de crear/imprimir y mantener abierta la página mientras avanza la cola. Prueba física de100/300 sigue pendiente de ejecución con el puesto real.

Estas notas posteriores al despliegue se conservan localmente para continuidad sin disparar una segunda publicación solo documental. Para otros entornos Supabase, aplicar022 antes de crear lotes300; el QA demo la aplica automáticamente en su base ficticia.

### Consulta posterior: imprimir una boleta después de100 — 2026-12-04

El aviso ¿Qué ocurrió con la impresión? no es por sí mismo un error de impresora. Tickets conserva printJobs después del envío y deshabilita selección/nueva impresión mientras haya resultados pendientes, hasta registrar Papel impreso y verificado o No se imprimió/cancelé. Si las100 salieron correctamente, confirmar ese resultado libera el botón; luego seleccionar solo la boleta deseada para no repetir el lote. No confirmar papel que no salió. Si el operador ya confirmó100 y el aviso aparece después de enviar una nueva boleta, puede corresponder a esa nueva solicitud; no demuestra que haya salido físicamente y requiere revisar QZ/cola/error antes de atribuir causa. Fuente revisada src/components/buyer.tsx, guard printJobs.length y formulario de resultados; explicación sin cambios funcionales ni impresión real.

### Diagnóstico autorizado con una prueba — 2026-12-04

El propietario confirma que sí registró Papel impreso y solicita enviar una prueba. Desde su sesión Chrome existente en producción se abrió Configurar impresora y se pulsó una sola vez Imprimir una prueba sin validez. Usa POST /api/printing/sample y QZTrayAdapter existente: documento sintético PRUEBA DE IMPRESIÓN/SIN VALIDEZ DE INGRESO, sin orden, pago, boleta válida ni cambio de inventario. UI volvió a habilitar controles y mostró Prueba solicitada · comprueba el papel, sin error de envío. Captura de logs solo mostró aviso opcional LNA, no error429/firma; no se guardaron QR ni datos personales. Se dejó el resultado visible en la pestaña del usuario, sin marcar impresión física como verificada.

Lectura posterior con PrintManagement (`Get-Printer -Name <impresora configurada>` y `Get-PrintJob -PrinterName <misma impresora>`, solo metadatos de estado): STAR POS STAR-iF42 (ZPL203dpi), puerto USB002, PrinterStatus Error,47 trabajos.46 trabajos Normal y1 Error, Printing, Restarted, Retained. El más reciente ID102 aparece con TotalPages1/PagesPrinted0; ese contador no equivale a una inspección física. Este intento se aceptó por app/QZ pero hay un error concreto en la cola Windows/impresora. No se determinó todavía si la causa física es papel, tapa, cable/USB, equipo o driver. No se borró, canceló, reinició ni reenvió la cola, ni se cambió configuración. Requiere comprobar físicamente el puesto antes de volver a enviar; evitar acumular más solicitudes mientras persiste el error.

El propietario confirma después que la prueba no salió. Segunda lectura conserva47 trabajos: primero ID56 con Error/Printing/Restarted/Retained y0 páginas; últimos ID57/58 y prueba reciente102 pendientes. WorkOffline=false, interfaz USBPRINT en USB002 presente/StatusOK y servicio Spooler activo. Driver configurado iDPRT iF4(203dpi); no se cambió. Consulta acotada de PrintService/Admin sin diagnóstico específico recuperado para esta impresora. No atribuir causa concreta de hardware a los códigos genéricos: falta observar luces/mensaje, papel y tapa. No se volvió a enviar la muestra, ni se liberó/canceló la cola de boletas reales. No reintentar el trabajo56 automáticamente: al liberar cola podrían avanzar trabajos pendientes que requieren revisión del operador.

El propietario identifica la causa física: se agotó la cinta de transferencia, y después confirma su reemplazo. Lectura posterior al cambio conserva PrinterStatus Error,47 trabajos y primero56 en Error/Printing/Restarted/Retained; la cola no avanzó automáticamente y la muestra102 sigue pendiente. Antes de reanudar debe comprobarse que el equipo ya esté listo; reanudar el primero podría liberar también los47 pendientes, lo que supera el único envío diagnóstico solicitado. No se reinició/canceló/repriorizó ningún trabajo ni se envió otra muestra. Se solicita confirmar equipo listo y reanudación de los pendientes, explicando el alcance físico.

El propietario autoriza expresamente reanudar. Ejecutado Restart-PrintJob para el primer trabajo56, sin agregar nuevos. Tras10s persisten Error/47 y muestra102 pendiente. Win32_Printer.Resume de la cola concreta devuelve0 (solicitud aceptada), pero otra observación10s después sigue Error/47 sin avanzar. No repetir envíos ni declarar recuperación. Se evaluó reiniciar Spooler, pero hay otra cola POS-80C con1 trabajo; por esa razón no se reinició el servicio global ni se tocó esa cola. Falta confirmar luces/mensaje y cierre correcto del cabezal después del cambio de cinta. Historial físico/diagrama de botones en docs/PRINTER_STAR_IF42.md; no recalibrar, cambiar sensor/driver o borrar el trabajo atascado sin diagnóstico adicional.

### Prueba desde desarrollo después de vaciar la cola — 2026-12-04

El usuario informa que canceló los trabajos y pide una prueba desde dev. Se verificó STARPOS Normal/0 trabajos. Servidor local (sin cambiar .env.local): `APP_URL=http://localhost:3000 APP_MODE=demo APP_ENVIRONMENT=staging PASE_CONFIG_PROFILE=default PASE_DATA_DIR=printer-diagnostic-dev node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000 --webpack` (en PowerShell establecer estas variables solo en el proceso con `$env:...`). Carga certificados/clave QZ ya configurados en .env.local exclusivamente en servidor; no se copiaron ni imprimieron secretos. El APP_URL original apuntaba a LAN; se corrigió solo para este proceso para que originCheck acepte localhost. Datos en PGlite local ficticio, sin operar Supabase/producción.

Se inició Administración demo, se creó un único lote ficticio local de1 preimpresa sin activar para acceder a la vista que contiene Configurar impresora y se conectó QZ. Ese papel del lote no se imprimió: se pulsó Imprimir una prueba sin validez, que usa /api/printing/sample y documento sintético independiente. Una solicitud desde dev terminada sin error UI/QZ; lectura Windows Normal/0 trabajos después. **El propietario confirmó que salió físicamente la primera muestra de dev.** Esto verifica una muestra, no100/300 ni todos los formatos.

El usuario solicitó otra prueba y precisó que no es necesario crear un lote. Se reutilizó la misma vista/localfixture, recargó para reiniciar el bloqueo de muestra única por instancia y se pulsó una sola vez la prueba sintética. Segunda muestra solicitada/terminada sin error UI; queda pendiente su confirmación física por el usuario. No se crearon lotes adicionales ni se emitieron/activaron entradas reales. Se conservó la pestaña localhost con el resultado visible; sin cambio de código o despliegue.
