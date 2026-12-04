# Lectura QR con cámara en la web móvil — 2026-12-01

## Alcance y acceso

Solicitud del propietario: usar un celular normal para activar preimpresas y validar ingreso, únicamente en la versión móvil de la web. No es una APK. No cambia la operación por teclado/Enter del Honeywell ni el campo manual de PC.

Iniciar sesión con una cuenta operativa asignada al evento:

- **Taquilla → Preimpresas** (`/box-office?mode=preprints`): preparar efectivo con caja abierta o transferencia con referencia y verificación individual. Pulsar **Escanear con cámara**, permitir cámara y apuntar al QR. Una lectura utiliza la venta/activación existente. Esperar **Venta confirmada · boleta activada**. Imprimir no activa una boleta.
- **Taquilla → Venta con datos / correo**: la cámara consulta la boleta y llena el formulario. El operador todavía debe confirmar el cobro en el formulario existente.
- **Control de acceso** (`/access`): pulsar **Escanear con cámara** y apuntar al QR. El servidor identifica el evento según la credencial y aplica permisos, ventana y estado. Permitir el paso solo con **Ingreso autorizado**.

El botón aparece con ancho de ventana hasta 700 px, puntero táctil principal (`pointer: coarse`) y soporte de diálogo modal nativo. Un PC estrecho con ratón no recibe el botón. Al salir del rango móvil se cierra la cámara. Debe probarse la orientación elegida en el teléfono; paisaje por encima de 700 px no muestra el botón. En navegadores antiguos sin diálogo nativo permanece el campo lector existente.

Se requiere HTTPS, permiso de cámara del navegador y conexión al servidor. `localhost` sirve para la prueba automatizada; una IP LAN HTTP no permite probar cámara desde un teléfono normal. No existe aprobación offline. Compradores y cuentas de consulta no adquieren permisos operativos por tener una cámara.

## Implementación

- `src/components/camera-scan.tsx`: botón móvil y diálogo reutilizable. Apertura por clic explícito; no solicita cámara al cargar la página. Limpia resultados anteriores al abrir, muestra errores de permiso/cámara/red y permite reintentar. Cierra y libera cámara al leer, cancelar, desmontar, ocultar página o salir del rango móvil. Una desconexión detiene la cámara y muestra error.
- `src/lib/camera-scanner.ts`: carga diferida de ZXing, solicita vídeo trasero preferido sin audio, valida el formato de credencial existente y devuelve una sola lectura por apertura. Libera también permisos y controles que terminan de resolverse después del cierre. No navega enlaces contenidos en un QR ni registra su contenido.
- `src/components/preprint-quick-sale.tsx`, `preprints.tsx`, `operations.tsx`: conectan la lectura con las funciones existentes de venta, consulta y acceso. No hay endpoint, transacción, rol ni migración SQL nuevos. Se conservan claves de idempotencia para reintentar después de una respuesta perdida. La cámara no obliga a enfocar el campo de texto después de leer. En acceso, si el dispositivo conserva el valor inicial EDA51-01, la lectura por cámara se audita como Celular · cámara; una identificación personalizada se conserva.
- `src/app/camera-scan.css`, importado en `layout.tsx`: diálogo adaptable al teléfono y vista previa; no altera el layout de escritorio.
- `next.config.ts`: `camera=(self)` en documentos del espacio de aplicación. App Router conserva la política del documento al navegar desde login/catálogo: permitirla solo en la respuesta de `/access` impediría abrir cámara tras navegar sin recargar. El botón y getUserMedia se limitan al móvil y pantallas operativas; el navegador sigue exigiendo consentimiento. Microfono y geolocalización siguen bloqueados. Las páginas públicas comparten la misma navegación y permiten también el mismo origen; las respuestas API conservan `camera=()`.

Las imágenes se procesan localmente. Se envía únicamente la misma credencial que ya utiliza el campo lector; no se suben fotos ni vídeo. Las comprobaciones de permisos, caja, cobro, estado e ingreso único permanecen en servidor. Se rechazan QR con URL o formato ajeno, sin abrirlos.

## Dependencias y ejecución

Se fijan `@zxing/browser@0.1.5` y su peer `@zxing/library@0.21.3`, compatibles con Node 22.14 del proyecto. La versión browser 0.2.1 requiere library 0.23 y Node 24; no se eleva el requisito de Node para esta función. API contrastada en [repositorio oficial](https://github.com/zxing-js/browser) y declaraciones instaladas. Se usa `BrowserQRCodeReader.decodeFromStream` con limpieza del stream propio y controles del lector; no depende de BarcodeDetector.

El audit de instalación también detectó una alerta en la dependencia transitiva de desarrollo cross-spawn 7.0.6. Una actualización acotada del lockfile la lleva a 7.1.2. No se cambia QZ, impresión ni sus límites de firma. Resultado posterior de npm audit: cero vulnerabilidades reportadas, sin constituir garantía de ausencia de fallos.

Instalar con `npm ci`. Ejecutar `npm run dev` para desarrollo. No copiar `.env.local` al QA aislado: está conectado a servicios de staging. Para ejecutar flujos ficticios sin credenciales, usar un checkout/worktree de prueba sin archivos `.env`, instalar o enlazar node_modules y ejecutar secuencialmente:

```powershell
npm run typecheck
npm run lint
npm test
npx playwright test
npx next build --webpack
```

Servidor de vista previa iniciado el 2026-12-01 desde el repositorio principal con `node node_modules/next/dist/bin/next dev --hostname 0.0.0.0 --port 3000 --webpack`; carga el `.env.local` existente. Login verificado con HTTP200 en http://localhost:3000/login. En esta terminal npm absorbió el argumento adicional de webpack al ejecutar dev:lan; la invocación directa anterior confirma webpack. Para detenerlo, Ctrl+C en su proceso. Next puede regenerar next-env.d.ts al alternar dev/build. El acceso desde un teléfono por IP LAN HTTP solo sirve para revisar pantallas; la cámara del teléfono necesita HTTPS.

No ejecutar build y servidor Next de Playwright simultáneamente en el mismo checkout. La configuración Playwright inicia su servidor demo en 127.0.0.1:3100 con datos persistentes ficticios independientes. Para los nuevos casos: `npx playwright test tests/e2e/camera-scan.spec.ts`.

## Validación y prueba física pendiente

`tests/camera-scanner.test.ts`: seis casos de formato, errores, lectura única y limpieza, incluidos permiso o controles que resuelven después del cierre. `tests/e2e/camera-scan.spec.ts`: cinco escenarios Chromium con viewport táctil y vídeo de canvas, **decodificador ZXing real**, QR ficticios y transacciones demo. Cubren activación única, transferencia que requiere nueva verificación, entrada repetida/sin activar, respuesta de ingreso perdida y reintento idempotente, permiso denegado/cierre/desconexión, campo PC con Enter sin cámara, comprador sin operación y cabeceras. No sustituyen una cámara física ni un ensayo Honeywell.

Antes de publicar/usar en un evento, ensayar desde un sitio HTTPS de prueba con un Android y un iPhone reales, cuenta de taquilla/acceso asignada y boletas ficticias:

1. Confirmar que el botón solo aparece en móvil; PC y Honeywell mantienen lectura habitual.
2. Permitir/denegar cámara, cerrar/reabrir y cambiar de pestaña; comprobar que se apaga el indicador de uso.
3. Activar una preimpresa de prueba después de un cobro ficticio y confirmar su estado en servidor.
4. Leer en acceso: primera aceptación, segunda ya utilizada y otra pendiente rechazada.
5. Cortar red: nunca debe aparecer una aceptación nueva sin respuesta del servidor. Reintentar el mismo QR tras recuperar conexión.
6. Comprobar enfoque, brillo, distancia y lectura de papel real y QR en otra pantalla.

Estado: implementación local, sin despliegue ni cambios en datos de producción. No se han verificado teléfonos físicos, Safari/iOS, impresora ni Honeywell en esta entrega. Los resultados finales de regresión y build se anotan en PROGRESS.md. El commit se puede localizar con `git log --all --grep="mobile camera"`.

## Publicación autorizada — 2026-12-01

El propietario solicita expresamente enviar esta actualización a producción después de revisar el servidor de desarrollo. Se prepara la fuente validada5596c43 con sus notas de QA/operación, preservando main483c843 y sin incluir el next-env.d.ts regenerado por el servidor dev. No hay migración, cambio de credenciales, operación de venta ni envío a clientes. El resultado remoto, SHA definitivo y comprobaciones se añaden al concluir. El ensayo con cámaras físicas sigue pendiente y no se marca aprobado por publicar.

### Resultado de publicación

Publicado `a78fe4ffffcef0ce7152eb8c96140918339a780f` en main y https://pasecentral.app, árbol `a82882ac8d6d99d4b075df16f7f4db6bfa0857be` idéntico al snapshot local preparado `a769c06288c227fa2b5e50fc16aa12c0ee799dd9`. Envío mediante conector GitHub autenticado, actualización con comprobación del SHA anterior y sin force; main local sincronizado conservando la rama fuente. Vercel **success**: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/4mCP7oBUNnQd5gRb4jVM86hiAhZx . Este resultado posterior reemplaza el estado anterior de solo local para esta función.

Smoke público **30/30**: documentos HTML permiten cámara del mismo sitio por HTTPS, documento real con permiso de capacidad correcto, cámara sin solicitud automática al cargar login, bundle móvil/táctil y acciones existentes publicados, menú móvil/escritorio y evento público conservados, producción sin demo/datos privados, comandos de ingreso/activación sin sesión401, política API denegada, no-store y cero errores JavaScript. Script privado `.local/smoke-mobile-camera-production.mjs`, reporte `.local/mobile-camera-production-smoke.json`. No hubo sesión operativa real, ventas, activaciones, ingresos, mensajes ni DDL. No se reclama prueba de cámara física o scanner Honeywell; flujos autenticados cubiertos por el ensayo demo local. Recargar la página en el celular, iniciar sesión con asignación operativa y entrar a Taquilla o Control de acceso; permitir cámara tras pulsar el botón.

CI remoto del commit exacto: run46774958443/job143097924892 en curso al registrar esta nota; resultado final pendiente de comprobación. Estas notas posteriores se conservan para continuidad sin disparar otro despliegue puramente documental.
