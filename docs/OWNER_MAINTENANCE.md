# Mantenimiento exclusivo del propietario — 2026-11-28

## Alcance solicitado

El propietario amplio expresamente el alcance: solo su cuenta principal puede archivar, anular y borrar operaciones, eliminar otras cuentas y reiniciar un evento a cero. Esta ampliacion permite retirar registros de ventas de la base activa mediante un flujo restringido; sustituye para esta herramienta la prohibicion inicial de borrado financiero de AGENTS.md. No autoriza ejecutar ahora una limpieza concreta ni borrar personas reales durante el desarrollo.

La identidad se fija por UUID verificado en platform_owner, no por nombre, correo enviado por navegador o rol platform_admin. Otros administradores globales siguen sin mantenimiento. La cuenta principal no se puede eliminar/suspender ni perder el rol global por la app; otro global tampoco puede editarla.

## Donde usarlo

Menu Mantenimiento -> /admin/maintenance, solo visible al propietario. Todas las APIs vuelven a verificar identidad verificada, perfil activo, rol global y vinculo en platform_owner; ocultar el menu no es el control de seguridad.

Eventos:
- Archivar: marca archived_at, cierra el evento y lo retira del catalogo y de los puestos operativos; conserva historial y QR, sin permitir ingreso mientras esta cerrado.
- Restaurar: retira el archivo y deja ventas cerradas. Reabrir usa la publicacion normal con validacion de precios.
- Anular: cancela las entradas digitales, bloquea stock preimpreso y cancela reservas pendientes/cierra el evento; conserva ventas y cobros.
- Reiniciar: elimina operacion activa del evento (ordenes, items, pagos registrados, entradas, preimpresas, cajas/movimientos, accesos, impresion, entregas y transferencias relacionadas). Conserva evento, localidades, precios, equipo, imagenes y organizaciones/cuentas. El reporte de ventas vuelve a cero.
- Borrar evento: tambien elimina su configuracion. Las invitaciones pendientes quedan revocadas si solo correspondian a ese evento; las invitaciones de varios eventos conservan los demas.

Usuarios:
- Suspender/reactivar acceso a la app, sin borrar cuenta ni entradas. RLS active_user y comprobacion de perfil niegan acceso suspendido; una contrasena valida no evita la suspension.
- Eliminar cuenta: reutiliza la baja transaccional existente, elimina auth.users cuando existe Supabase Auth, retira roles y datos personales del perfil, cancela entradas propias sin usar y revoca credenciales/enlaces. Conserva ventas y regalos ya aceptados por otras personas. Un perfil sin referencias se borra fisicamente; si lo referencian operaciones historicas, solo permanece una ficha anonima Cuenta eliminada. No significa borrar sus compras del historial de otros eventos.
- La cuenta principal esta excluida; no se elimina una cuenta con caja abierta. La operacion falla y revierte si Auth impide el borrado, en lugar de anunciar exito falso. Supabase puede impedir eliminaciones por referencias/archivos: no se borra manualmente metadata de Storage ni se afirma eliminar blobs privados antiguos con esta operacion. La cuenta Auth eliminada no se restaura desde la app con el respaldo.

## Confirmacion y respaldo

1. Seleccionar objetivo y accion.
2. Revisar tabla de cantidades y cobros aprobados. Wompi/banco conservan sus transacciones; borrar registros no devuelve dinero ni modifica saldo externo.
3. Escribir frase exacta (incluye slug del evento o correo del usuario), motivo de cinco caracteres o mas y marcar aceptacion.
4. El servidor comprueba la misma identidad, caducidad de cinco minutos y huella de la operacion. Si cambian ventas/roles/datos desde la vista previa, obliga a revisarlos otra vez.
5. Una transaccion PostgreSQL bloquea escrituras relevantes, guarda/verifica respaldo AES-256-GCM, realiza la accion y registra auditoria y resultado idempotente. Un reintento del mismo plan no repite el borrado.
6. Descargar el archivo cifrado desde Respaldos de mantenimiento si se necesita copia privada adicional. La clave TICKET_ENCRYPTION_KEY permanece en servidor y nunca se entrega al navegador. Proteger/respaldar esa clave; rotarla requiere conservar acceso a claves anteriores. El respaldo esta en maintenance_backups de la misma base y no sustituye recuperacion externa/PITR del proveedor.

Se conservan auditoria, respaldos y claves retiradas; no se ofrece una consola SQL o un boton para eliminar la auditoria. Los consecutivos no se ponen otra vez en uno. Las credenciales retiradas no se reutilizan y los reintentos con claves antiguas no crean otra venta/lote. Los webhooks de referencias retiradas se reconocen sin aprobar ni emitir boletas.

Limites: respaldo maximo 50 MB, operacion administrativa excepcional con bloqueo/timeout (sin afectar datos si falla), no recuperar una cuenta Auth ni devolver pagos externos. Reset/borrado se bloquea ante correo en proceso o referencias de acceso/transferencia que cruzan otros eventos. Los avisos legados sin referencia relacional requieren resolver entregas antes de purgar, evitando borrar mensajes de otro evento. Los archivos de evento/avatares privados no se borran automaticamente del proveedor al eliminar metadata; no hay promesa de borrado de copias externas o emails ya enviados.

## Codigo y SQL

- 018_owner_maintenance.sql: propietario, planes, respaldos y claves retiradas sin grants anon/authenticated, archivo de evento, suspension y RLS, referencias de avisos a orden/transferencia.
- src/lib/owner.ts: identidad principal fijada por base de datos y rol/identidad verificada.
- src/lib/maintenance.ts: vista previa, huella, respaldo cifrado, transacciones, borrado por evento y acciones de cuenta.
- /api/owner/maintenance (GET/POST): CSRF, Zod, limite de solicitudes, no-store, descarga solo cifrada.
- owner-maintenance.tsx / app.tsx: menu, acciones, dialogo y revision.
- auth.ts, api/auth/route.ts, state.ts, team.ts, transfers.ts, service.ts, preprints.ts, wompi-webhook.ts: suspension, proteccion de la cuenta principal, contexto de avisos y reintentos retirados.
- audit-labels.ts: codigos owner_* en espanol.
- scripts/configure-owner.ts: bootstrap privado; no cambia otros administradores ni ventas y no permite sustituir un propietario existente.

## Configurar y ejecutar

Aplicar migracion 018 con respaldo cifrado verificado antes de publicar el codigo. La base de desarrollo estaba en 015 y requirio aplicar tambien 016/017: se verifico que todas las columnas/filas previas permanecieran iguales, exceptuando columnas nuevas predeterminadas. Herramienta privada .local/migrate-owner-maintenance-staging.ts, guardas staging/sandbox/default y UUID de proyecto esperado. Reporte privado .local/owner-maintenance-staging-migration.json. No se hizo en produccion.

Bootstrap conectado, desde el checkout y entorno correcto:

```
npx tsx --env-file-if-exists=.env.local scripts/configure-owner.ts CORREO_PRINCIPAL_VERIFICADO
```

Exige perfil y Auth con el mismo correo confirmado y rol global existente. El UUID se guarda solo en plataforma; no hay formulario publico que lo conceda. En demo aislada seed asigna la cuenta ficticia Administracion demo. En desarrollo conectado se verifico/configuro al propietario real sin modificar ventas ni cuentas. Produccion requiere migracion/seleccion verificada propia antes del despliegue autorizado; una configuracion de staging no habilita al propietario en otra base.

Librerias existentes: pg/PostgreSQL transaccional, Zod, crypto Node AES-GCM/sha256, React/dialog. Sin Redis, proveedor nuevo o claves privadas adicionales. Deletion Auth conserva el contrato SQL transaccional de closeAccount; no requiere clave service_role en navegador. Referencia del proveedor y limites de Auth/Storage: https://supabase.com/docs/guides/auth/managing-user-data . No extrapolar una prueba Auth local ficticia a borrado de usuarios reales de Supabase.

## Validacion

Pruebas nuevas en tests/owner-maintenance.test.ts y tests/e2e/owner-maintenance.spec.ts: owner frente a segundo global/operadores, grants/RLS, huella caducada o cambiada, rollback por respaldo/Auth, reinicio separado entre eventos, QR retirados, stock, numeros/solicitudes no reutilizadas, archivo/restauracion, cuenta protegida, suspension, Auth ficticio, perfil anonimo o eliminado fisico y webhook retirado sin emision. E2E revisa cancelar dialogo sin cambios, reset de evento propio aislado, descarga cifrada, movil y 403 de otro global, con restauracion de permisos de fixture al terminar. Resultados finales en PROGRESS.md.

No se borraron datos de produccion ni se envio correo real. No se elimino un usuario real de Supabase como prueba.

## Seleccion individual (2026-11-28)

La revision del propietario aclaro que tambien necesita acciones de una en una; el reinicio completo no sustituye ese flujo. En la parte superior de Mantenimiento aparece Ventas y boletas individuales. Seleccionar el evento y buscar por nombre, correo, UUID de venta, numero visible o serial. Las tablas tienen paginacion de 25 filas; no entregan tokens QR ni credenciales cifradas.

- En Ventas, Borrar esta venta muestra la compra exacta y todas sus boletas antes de confirmar. Elimina solo esa orden, boletas, pagos locales, devoluciones registradas, movimientos de pago y entregas asociadas. Conserva otras ventas del mismo evento, otros eventos, configuracion y cajas. No devuelve dinero en Wompi. Referencias retiradas impiden recrearla con solicitudes/webhooks antiguos.
- En Boletas, Anular cancela solo ese QR y conserva la entrada/venta. Borrar elimina solo la entrada seleccionada, su preimpresa activada asociada si existe, impresiones y accesos relacionados. Conserva otras entradas, importe, cantidad comprada y cupo comprometido de la venta. No reduce la venta; para retirar tambien la compra se usa Borrar esta venta. Los lotes y preimpresas sin activar restantes no se eliminan.
- Se mantienen la confirmacion con frase/motivo, respaldo cifrado y huella de cinco minutos, permisos exclusivos e idempotencia. Si una entrega esta procesandose, hay avisos legados pendientes sin relacion, accesos cruzados o una transferencia compartida con otras entradas, el borrado se bloquea sin cambios. La anulacion individual sigue disponible para una transferencia compartida. Ventas de caja cerrada requieren mantenimiento asistido para no alterar un cierre ya conciliado; no se modifica silenciosamente su resultado.

Las acciones completas del evento quedan en una seccion separada, debajo de las individuales. La opcion inicial de esa seccion es Archivar, no Reiniciar. La vista previa contiene los datos relacionados como contexto; el texto de la accion explica cuales se eliminan y cuales permanecen.

Codigo: src/components/owner-selection.tsx (busqueda/tablas), owner-maintenance.tsx (dialogo comun), src/lib/maintenance-selection.ts (snapshot y transaccion puntual), maintenance.ts (planes/listado) y /api/owner/maintenance?event=UUID&q=BUSQUEDA&page=0 (GET privado, no-store). Auditoria owner_delete_order, owner_cancel_ticket y owner_delete_ticket. No requiere una migracion nueva despues de 018.

QA: 199/199 unitarias en 25 archivos. Ocho pruebas adicionales cubren dos ventas en el mismo evento y otro evento intactos, dos boletas de una compra con importes/cupos conservados, seleccion sin credenciales, busqueda/paginacion/403, cambios tras vista previa, entrega en curso, stock preimpreso hermano, movimiento de caja individual/cierre y transferencia compartida. Playwright recorre las tres acciones individuales, confirma que la otra compra queda y luego comprueba el reinicio completo; incluye ancho movil de 390px. Lint, tipos y build webpack aprobados. Logs privados .local/maintenance-individual-*.log. Solo desarrollo; no publicado ni ejecutado sobre ventas reales.

## Publicacion autorizada del mantenimiento (2026-11-28)
El propietario autorizo expresamente enviar a produccion el mantenimiento completo e individual. Antes del despliegue se aplico 018 a la base produccion con TLS verificado y respaldo AES-GCM escrito, releido y descifrado; comparacion de columnas/filas previas sin cambios. Las cuatro tablas de mantenimiento tienen RLS y ningun grant PUBLIC/anon/authenticated. Identidad principal seleccionada por coincidencia Auth/perfil con correo confirmado y rol global; platform_owner configurado y auditado. No se ejecutaron acciones de limpieza ni se borraron ventas/boletas/cuentas.
Herramienta privada .local/migrate-production-owner-maintenance.mjs y reporte .local/owner-maintenance-production-migration.json, sin secretos en documentacion. No requiere nuevas variables en Vercel: usa la clave de cifrado live existente. Publicacion desde worktree codex/whatsapp-web; APK e historial no publicado del checkout principal siguen fuera. Verificacion local anterior: 199 unitarias, recorrido E2E actualizado aprobado, lint/tipos/build. Resultado de Vercel/CI y comprobaciones HTTP se documenta despues de completarse; no confundir subida con despliegue terminado.
