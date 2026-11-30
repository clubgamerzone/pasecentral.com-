# Wompi propio por organización — 2026-11-28

## Uso y requisitos

Menú Pagos por organización (/admin/payments). Administrador global puede gestionar todas; administrador con membresía de organización solo la propia. Un organizador asignado únicamente a un evento, taquilla, acceso o comprador no puede leer ni modificar configuración del comercio.

Cada cliente necesita su propio comercio Wompi habilitado, su cuenta de abono configurada en Wompi, y las cuatro llaves de un mismo ambiente: pública, privada, secreto de integridad y secreto de eventos. No se necesita otro proyecto Vercel/Supabase/dominio por cliente. La compra usa la llave pública y firma del comercio de la organización del evento. La liquidación/abono pertenece a ese comercio y la administra Wompi, no una transferencia automática desde Pase Central. No mueve fondos recibidos antes.

1. Selecciona la organización correcta y abre Conectar Wompi.
2. Guarda nombre y cuatro llaves. El servidor cifra secretos y no los vuelve a mostrar. Guardar pausa reservas online nuevas de esa organización hasta activar.
3. Copia URL de eventos estable /api/webhooks/wompi/organizations/{organizationId} al ambiente correcto en Wompi → Programadores.
4. Confirma que las llaves pertenecen al mismo comercio y que guardaste su webhook. Activa el comercio.
5. Realiza una compra real supervisada por el propietario para verificar aprobación, entrada, correo y comercio receptor. Las pruebas locales no prueban abono bancario ni validez externa de cada secreto. No regenerar llaves Wompi con pagos pendientes; coordinar esa rotación antes de invalidar credenciales que todavía necesitan consultas/callbacks.

Pausar bloquea reservas nuevas, no destruye órdenes ni impide conciliar pagos ya iniciados. Guardar crea versión nueva, no sobreescribe secretos de las compras anteriores. Mismo webhook de organización puede atender sus distintas versiones de comercio. Al cambiar de un comercio a otro, configura el webhook también en el nuevo comercio y conserva las llaves anteriores válidas. Regenerar llaves en el proveedor invalida esas llaves externamente y requiere plan aparte; conservar cifrado no las hace válidas otra vez.

## Implementación

- Migración016_organization_wompi.sql: organization_wompi_accounts (versiones cifradas), organization_wompi_settings (platform/account/disabled), payments.wompi_account_id. RLS activo, sin SELECT/UPDATE para anon/authenticated; tablas nuevas solo servidor. Migra organizaciones existentes al modo platform para preservar comportamiento; organizaciones nuevas quedan sin pagos hasta configurarlas.
- organization-wompi.ts: autorización por identidad en servidor y membresía/global, validación de prefijos/ambiente, AES256GCM usando raíz privada TICKET_ENCRYPTION_KEY ya configurada y payload vinculado a propósito/ID/organización/ambiente. No copiar ni cambiar esa raíz; es necesaria también para recuperar credenciales. Versiones antiguas se conservan. No secretos en state/auditoría/status; auditoría incluye únicamente IDs y ambiente.
- service.ts: reserva online fija el ID de comercio dentro de la misma transacción de orden/inventario. Configuración/reserva se serializan con bloqueo de organización. Checkout y conciliación usan el comercio guardado en el pago, nunca el campo enviado por navegador o la configuración actual.
- wompi.ts: adaptador acepta credenciales de la orden; integración anterior por variables privadas permanece para pagos legacy. No reemplazar llaves globales por las de un cliente, porque afectaría consultas de órdenes anteriores.
- wompi-webhook.ts: referencia entrante solo sugiere orden para seleccionar secreto. Verifica firma con secreto de esa orden, consulta transacción con su llave privada y exige coincidencia de referencia real, organización, importe y moneda antes de settle transaccional/idempotente. La URL no concede autoridad. Deduplicación por comercio; formato legacy conserva sus claves anteriores. Webhook global /api/webhooks/wompi/production permanece para órdenes de plataforma. Rutas de cuenta individual también aceptan solo órdenes de su organización y usan la vinculación de cada orden.
- /api/organizations/[organizationId]/wompi: GET solo estado/nombre/URL; POST save/enable/pause con Auth/origin/rate limit. Activar exige ID de configuración vigente y confirmación de webhook. No prueba/afirma validez bancaria externa.
- organization-payments.tsx y app.tsx: formulario sin persistencia de llaves en navegador, campos vaciados tras guardar, mensajes de ambiente/estado, confirmaciones y controles separados de los datos básicos de organización. audit-labels.ts explica códigos nuevos.

## Verificación y estado

173 pruebas/22 archivos aprobados, lint/tipos/build aprobados. Incluye dos organizaciones con comercios distintos, ciphertext sin llaves legibles, RLS anon/authenticated, rechazo de taquilla y administrador de otra organización, rollback de reserva con ventas pausadas, ambiente mezclado, intercambio de ciphertext, firmas/checkout separados y vinculación estable al cambiar comercio, webhook cruzado o referencia alterada rechazados, callback de versión anterior por URL estable y duplicado sin emitir de nuevo.

Playwright3/3: configuración móvil, guardar/confirmar/activar/pausar y campos vacíos; vistas sociales; impresión manual/cancelación. Primera ejecución compartida pausó el comercio ficticio y bloqueó la reserva del siguiente test de impresión; se corrigió limpieza del fixture para dejar habilitado el comercio de ensayo. No fue un fallo de impresión ni se cambió su código. Captura móvil revisada sin desbordamiento. Ningún cobro ni mensaje real.

Comercio abierto en Chrome mostraba Carnavaleando en el Hipodromo y cuenta aprobada. Producción tiene organización con ese nombre y RetroFest vinculado a ella (consulta de solo lectura). Propietario autorizó guardar las cuatro llaves cifradas en producción y configurar webhook tras pruebas, pero excluyó publicar código: falta aprobación de publicación. Aún no se aplicó016 en producción ni se copiaron llaves ni modificó webhook. Configuración activada y pago real siguen pendientes.

## Despliegue y recuperación

Aplicar016 con respaldo cifrado y transacción; verificar organizaciones/eventos/órdenes/pagos existentes idénticos (única adición en pagos: columna NULL). Publicar solo archivos Wompi y documentación autorizados, excluyendo historial/APK pendientes. Guardar llaves desde UI producción y configurar webhook antes de activar. Comprobar checkout de una reserva real existente autorizada sin crear compras de prueba en producción, o compra supervisada del propietario.

Si falla la configuración, pausar nuevas ventas de esa organización y resolver manteniendo versiones previas para callbacks. No borrar pagos/tickets, no sobreescribir llaves globales y no cambiar silenciosamente a otro comercio. Restauración del modo platform requiere intervención explícita del administrador y solo afecta reservas futuras; las anteriores conservan su ID. No se implementan repartos, custodia ni transferencias entre comercios.

## Publicación y estado real de configuración

Propietario autorizó expresamente publicar, migrar016 con respaldo y conectar Carnavaleando tras pruebas. Commit publicado ae87ea98d686079bcd4e89abc25bdb9ece1c2185. Migración016 aplicada en Supabase producción con respaldo cifrado privado .local/backups/organization-wompi-1795892252599/before.enc; verificación transaccional confirmó organizaciones/eventos/órdenes/pagos previos idénticos, salvo columna nueva NULL. No se copiaron llaves durante migración.

Pantalla https://pasecentral.app/admin/payments observada con ambas organizaciones en Producción/comercio anterior. RetroFest pertenece a Carnavaleando en el Hipodromo. Por ahora las dos conservan modo platform: ningún destino de pago cambió y no se activó el nuevo comercio. Chrome Wompi muestra cuenta aprobada de Carnavaleando, pero enlace Programadores /developers y navegación directa al enlace observado regresan a /home; no se logró leer llaves. No se infiere causa/permisos del proveedor sin evidencia. Falta intervención manual del propietario para abrir Programadores, después guardar las cuatro llaves desde la UI de organización, guardar webhook y activar. No se regeneraron llaves, no se hicieron compras/transferencias ni se enviaron mensajes.
