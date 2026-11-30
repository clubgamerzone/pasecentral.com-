# Fiabilidad de E2E y permisos: 2026-11-28

## Evidencia y causas confirmadas

GitHub Actions, run 46185231639, commit 1d307775ea5e6e9732f2d720cf5911cce7ee27a9: lint, tipos, unitarias y build pasaron; E2E termino 40/42. Log consultado mediante el conector GitHub, no inferido solamente del mensaje del propietario.

- organization-payments.spec.ts usaba selectores globales de texto repetido. accounts-transfers.spec.ts crea una segunda organizacion; ambas muestran el mismo formulario. Una organizacion de prueba propia y region accesible con nombre exacto resuelven todos los campos/botones, sin first/nth. Comparacion antes/despues del comercio semilla verifica que no se modifica al configurar el otro. Se retiro el afterEach que alteraba el comercio compartido para permitir una prueba posterior.
- team.spec.ts concede organizer al Comprador demo y no retiraba sus asignaciones al finalizar. wallet.spec.ts enviaba team_update con platform_admin=false, assignments=[]; ese comando es un parche por evento: una lista vacia no borra permisos anteriores. landingPage decidia /admin porque manage contenia un evento autorizado, no por una sesion administrativa inventada. Reproduccion: Wompi 1/1 y wallet 2/2 aisladas; team+wallet antes del arreglo, 4/5 con el mismo fallo de /admin. Despues del arreglo, team+wallet 5/5.

## Cambios y limites

- src/components/organization-payments.tsx: cada section tiene aria-labelledby con id de organizacion y su heading; mejora semantica y selector inequivoco.
- tests/e2e/organization-payments.spec.ts: crea organizacion ficticia propia, espera identidad autenticada antes de usar API, limita todos los campos/acciones al region y comprueba aislamiento del comercio semilla. Sin llaves reales ni llamada a Wompi externo.
- tests/e2e/helpers/demo-roles.ts: restablece solo la identidad ficticia de comprador mediante APIs autorizadas existentes. Exige demo=true y administrador semilla, retira rol global, enumera eventos con roles=[] y retira membresias de organizacion. Comprueba perfiles, asignaciones activas y membresias, no solo HTTP 200. No agrega endpoint de reset ni acceso SQL del navegador.
- tests/e2e/team.spec.ts: beforeEach/afterEach restablecen la persona de comprador incluso cuando una prueba de permisos falla. tests/e2e/wallet.spec.ts usa el mismo helper y comprueba permisos efectivos vacios, denegacion 403 de reportes/analitica/Wompi/autoasignacion, rechazo visual de /admin y posterior compra/carrusel propios. No se cambia la URL esperada ni se eliminan verificaciones del producto.
- playwright.config.ts: arranque directo de Next con puerto/host explicitos (evita interpretacion de flags de npm en Windows), webpack solamente en Windows por junction local, Turbopack habitual en Linux. Configuracion demo/staging/sandbox/default explicita y directorio PostgreSQL embebido nuevo por ejecucion. Un worker, sin reintentos ni pausas nuevas.

No se modifica auth, cookies, landingPage, RLS, service/team ni autorizacion de produccion. Las pruebas de equipo alteran deliberadamente la persona de ensayo; sus cambios ya no sobreviven a esa suite. Las compras mantienen identificadores aleatorios y contadores consultados, no dependen del numero acumulado de otras pruebas.

## Ejecucion

Desde el checkout de entrega .local/worktrees/whatsapp-web (dependencias junction existentes):

```
npx playwright test tests/e2e/organization-payments.spec.ts
npx playwright test tests/e2e/wallet.spec.ts
npx playwright test tests/e2e/team.spec.ts tests/e2e/wallet.spec.ts
npx playwright test tests/e2e/organization-payments.spec.ts tests/e2e/wallet.spec.ts --repeat-each=5
npm run test:e2e
npm run lint
npm run typecheck
npm test
node node_modules/next/dist/bin/next build --webpack
```

La suite local incluye las 42 pruebas del pipeline y una nueva regresion de localidades activas de la tarea anterior (43). Resultado final local: 43/43 E2E en 3.6 minutos; organization-payments 1/1 aislada y 5/5 repeticiones; wallet 2/2 aisladas y 10/10 en cinco repeticiones del archivo. Secuencia team+wallet: 5/5. Unitarias 175/175 en 24 archivos; lint y tipos aprobados. Build final webpack aprobado; advertencia opcional lna de QZ ya existente.

Se conserva tambien el resultado intermedio de una repeticion mixta: 14/15, por un GET del formulario Wompi que recibio HTML 500 despues de un POST 200. El log Next dev registro SyntaxError: Unexpected end of JSON input con page de esa API; el GET de aplicacion captura errores y siempre responde JSON, de modo que el fallo queda fuera de su manejador. Se sospecha compilacion/lectura de manifiesto en Next dev/Webpack de Windows, pero no se confirmo el archivo exacto. No se introduce un retry, pausa o cambio de dependencias para ocultarlo. No reaparecio en la suite completa ni en las repeticiones finales por archivo. No afirmar que ese fallo intermitente del entorno haya sido corregido.

## Conexion cancelada

La aplicacion cancela fetch GET /api/state con AbortController al abandonar una ruta (app.tsx), y captura su rechazo solo si la senal no fue abortada. El adaptador Next dev registra errores no capturados con su propio listener en router-server.js; pipe-readable.js distingue AbortError/ResponseAborted de otros errores. No se agrega un manejador global que los oculte.

Se preparo diagnostico privado .local/abort-probe.cjs: registra request aborted/response closed antes de finish por categoria de ruta y uncaughtExceptionMonitor para ECONNRESET, sin suprimir ni cambiar excepciones. No captura cuerpos, tokens, datos personales o URLs secretas; no se distribuye ni despliega. En la suite completa instrumentada se capturo la pila abortIncoming -> socketOnClose -> TCP (node:_http_server / node:net), junto con response-closed-before-finish. Next dev imprime el mismo ECONNRESET en varios listeners. Las 43 pruebas, incluidos pagos, webhook, emision y permisos, terminaron bien. La evidencia corresponde a conexiones HTTP cerradas durante la navegacion/cierre de pruebas; no a un error de PostgreSQL o Wompi. No se silencian esas excepciones y no se extrapola este diagnostico a incidentes de produccion no observados.

Los limites de estas pruebas son el entorno demo embebido local (sin proveedores reales) y un worker. No se comprobo aun un nuevo run de GitHub: el pipeline remoto del commit anterior continua fallido hasta publicar la correccion con autorizacion.

## Estado de publicacion

Solo local; no publicado ni desplegado durante esta investigacion. Logs privados .local/ci-before-*.log y .local/ci-fixed-*.log. No se modifico ninguna base conectada ni se enviaron mensajes a clientes.

Publicacion autorizada expresamente por el propietario ("despliega") el 2026-11-28. La entrega incluye correcciones QA y opciones de localidades activas, con verificacion local 43/43 E2E, 175 unitarias, repeticiones independientes 15/15, lint/tipos/build. Sin migraciones ni cambios de secretos o permisos del producto. APK e historial de entradas pendientes permanecen fuera. Verificar Vercel y el nuevo run de GitHub antes de informar cierre.

## Verificacion remota y fixture adicional (2026-11-28)
Commit desplegado 394c49d65e9e719a9c7d5a7a808931aa43f5cd40: Vercel success; HTTP publico 200 y API sin sesion 401 en reportes/analitica/Wompi. La elegibilidad de VIP para preimpresas resulto false con datos publicos de Retro Fest.
GitHub run 46200207431: pasaron Wompi, wallet y otras 40 pruebas; fallo inactive-pricing.spec.ts porque elegia el primer evento publicado y una prueba anterior habia creado otro sin VIP. Correccion de fixture: elegir por ID el evento semilla conocido, comprobar su existencia/estado y la localidad VIP antes de operar. No se cambia ninguna asercion de venta, cortesias o servidor. Esta correccion paso cinco repeticiones aisladas, lint y tipos. Se repite suite completa local y pipeline remoto; la autorizacion de despliegue incluye completar estas verificaciones. Sin cambios adicionales de producto ni migraciones.

## Despliegue confirmado 2026-11-28
Produccion https://pasecentral.app actualizada al commit 4e0e30940585933f94eb7559451704d57f2e7396. Vercel success y GitHub Actions run 46200814490 success, job 141152360756: lint, tipos, unitarias, build y 43/43 E2E (3.7 minutos). Pasaron especificamente inactive-pricing, organization-payments y ambas wallet. Local tambien 43/43 despues del ajuste de fixture y cinco repeticiones de inactive-pricing.
Incluye localidades operativas con precio activo por canal, precio de catalogo sin localidades inactivas y correcciones de fixtures/alcance de selectores. Sin migraciones ni cambios de cuentas/cobros/boletas, secretos, Auth o RLS. Comprobacion publica HTTP 200; analitica/reportes/Wompi sin sesion 401. VIP de Retro Fest no elegible para nuevos lotes segun configuracion publica. APK e historial permanecen fuera.
Evidencia remota: https://github.com/clubgamerzone/pasecentral.com-/actions/runs/46200814490 . Conector GitHub fetch de runs/jobs y fetch_workflow_job_logs; estado Vercel consultado por get_commit_combined_status del SHA. Historial de primer run fallido y diagnostico Next dev se conserva en docs/CI_E2E_RELIABILITY.md; no se silencian excepciones.
