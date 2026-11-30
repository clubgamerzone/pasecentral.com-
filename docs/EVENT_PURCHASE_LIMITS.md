# Limites de compra y boletas activas por evento — 2026-11-29

## Uso

Mis eventos -> seleccionar evento -> Evento -> Editar evento -> Limites de compra de este evento. Tambien se puede definir al crear el evento. Administrador global y gestores autorizados de ese evento pueden editarlo; comprador, acceso y taquilla sin gestion no pueden cambiarlo.

- Limitar boletas por compra: activar y colocar, por ejemplo, 5. Suma todas las localidades de la transaccion; aplica a reserva web, venta de taquilla y cortesia. Una preimpresa se vende individualmente mediante el mismo createOrder y respeta el limite de transaccion.
- Limitar boletas activas por usuario: activar y colocar, por ejemplo, 5. Por decision expresa del propietario se cuenta por evento, no en toda Pase Central. Cuenta tickets valid sin used_at cuyo owner_user_id es la identidad autenticada, mas las cantidades de reservas pending_payment del mismo comprador con vencimiento futuro. Un regalo/transferencia pendiente sigue contando al remitente hasta ser aceptado; las reservas incluyen compras para regalo.
- Desactivar un interruptor oculta el numero y envia NULL: sin limite comercial configurado. Se conservan las protecciones tecnicas existentes del formulario/API (20 unidades por localidad, hasta 10 localidades por solicitud). Los nuevos campos no reemplazan aforo o cupos de localidad.

La compra muestra el maximo, las entradas vigentes/reservadas propias y cuantas mas pueden agregarse. Opciones que exceden el total quedan deshabilitadas; un enlace con cantidades previas excesivas se puede corregir, pero no permite enviar la compra. El servidor vuelve a validar todo; la interfaz no es la barrera de seguridad.

## Reglas y casos especiales

- Las reservas vencidas, boletas usadas y anuladas no cuentan para el maximo de la cuenta. Esto no libera automaticamente inventario comercial previamente consumido: la regla existente de cupos tras anulacion/devolucion sigue vigente.
- Cambiar un limite no anula entradas ya emitidas. Si el usuario ya supera un nuevo maximo, no puede agregar mas hasta quedar dentro del limite.
- Confirmar pago excluye su propia reserva al contar, evitando contabilizarla dos veces. Repetir una solicitud ya creada o un pago ya aprobado no duplica orden/boletas.
- El pago aprobado se revisa frente al limite actual de cuenta, incluidos pagos tardios. Si no cabe, se conserva el pago aprobado y la orden queda needs_review sin emitir QR ni ejecutar devolucion automatica; auditoria payment_customer_limit_review. La pantalla del comprador informa revision administrativa sin afirmar que siempre fue por vencimiento.
- Aceptar regalo/transferencia verifica el maximo del destinatario para cada evento antes de cambiar titularidad. Si excede, la entrega permanece pendiente y las entradas no se pierden. Rechazar/cancelar/vencer no necesita nuevo cupo del remitente: seguian contandole mientras estaban pendientes.
- Las ventas anonimas de taquilla no se atribuyen a una cuenta por un correo escrito por el operador. El maximo por compra si aplica; no se identifica al comprador anonimo ni se cuenta contra la cuenta personal del cajero. No hay verificacion de identidad civil ni limite por persona fuera de cuentas autenticadas.

## Implementacion

SQL: supabase/migrations/019_event_purchase_limits.sql agrega events.max_tickets_per_order y max_active_tickets_per_user, enteros opcionales 1..1000000, e indices parciales para propiedad activa/reservas. Default NULL conserva comportamiento de eventos existentes. RLS/grants existentes de eventos no se relajan.

Servidor: src/lib/purchase-limits.ts contiene conteo/validacion; service.ts lo aplica en createOrder y settle; transfers.ts en resolveTransfer al aceptar; validation.ts admite configuracion en create_event y update_event (campos omitidos de edicion no restablecen limites). state.ts devuelve purchase_usage solamente de la identidad autenticada y eventos que puede ver; anonimos reciben []. No expone cantidades de otras cuentas.

Todas estas rutas bloquean primero la misma fila de evento (FOR UPDATE); el conteo y escritura se realizan dentro de la transaccion PostgreSQL existente. Dos reservas, aceptaciones o pagos concurrentes no validan contra una cantidad antigua. Los eventos de una transferencia se bloquean en orden estable. No se agrego Redis ni un servicio externo.

UI: purchase-limits.tsx se integra en operations.tsx (creacion) y event-editing.tsx (edicion); buyer.tsx presenta/disuade excesos; operations.tsx muestra maximo de taquilla. El estado del formulario se reinicia con los valores guardados del evento. Dependencias existentes React, Zod y PostgreSQL/PGlite.

## Verificacion y ambientes

Pruebas nuevas: tests/purchase-limits.test.ts (9 casos) y tests/e2e/purchase-limits.spec.ts. 208/208 unitarias en 26 archivos, E2E individual aprobado y comprobacion visual a 390px para admin/comprador. Lint, tipos y build webpack aprobados. Suite completa de navegador: ver resultado final en PROGRESS.md.

Prueba PostgreSQL conectado SOLO en staging/sandbox: seis solicitudes simultaneas de tres entradas con maximo cinco, una reserva aceptada, cinco rechazadas y total reservado tres. Sin movimientos de dinero ni trabajos de correo. Fixture aislado retirado con mantenimiento transaccional y respaldo/auditoria, sin afectar otros eventos. Script/reporte privados .local/verify-purchase-limits-connected.ts y .local/purchase-limits-connected.json.

019 se aplico solo a staging con respaldo cifrado escrito/releido/verificado y comparacion de filas/columnas previas sin cambios. Script .local/migrate-purchase-limits-staging.ts y reporte privado .local/purchase-limits-staging-migration.json. Los eventos existentes conservan ambos limites NULL; no se configuraron valores automaticamente. Fuente sincronizada selectivamente al checkout principal sin sobrescribir APK/historial pendientes.

Produccion no modificada para esta funcion y no se publico codigo. Al autorizar despliegue: respaldo verificado, aplicar 019 en produccion antes del codigo, publicar y comprobar UI/estado con permisos. No ejecutar compras reales ni configurar todos los eventos a 5 automaticamente.

Validacion final 2026-11-29: 208/208 pruebas unitarias, 45/45 Playwright de suite completa (5.0 minutos), lint, tipos y build webpack aprobados. Las nueve pruebas nuevas y el recorrido de navegador verifican permisos, suma por localidades, reservas/identidad, regalos, vencimiento y no emision al exceder un pago tardio. PostgreSQL conectado confirma seis reservas concurrentes con una aceptada; fixture retirado. Dev localhost:3000 reiniciado con default/staging/sandbox y APP_URL localhost: API state HTTP 200, ambiente staging, purchase_usage anonimo vacio; el checkout principal tambien pasa tipos. Logs privados .local/purchase-limits-*.log. Se observaron avisos previos de QZ/lna y cancelaciones ECONNRESET en Next dev; no se ocultaron y no fallaron los 45 recorridos. No se realizaron cambios de produccion ni ensayo de hardware.

## Publicacion autorizada — 2026-11-29
El propietario autorizo enviar los limites por evento a produccion. Aplicada migracion 019 con TLS verificado, respaldo AES-GCM escrito/releido/descifrado antes y comparacion de columnas/filas previas sin cambios. Ningun evento recibe limites automaticamente: ambos campos permanecen NULL hasta configurarlos. RLS de eventos preservada e indices de conteo comprobados. Sin compras, correos o cambios a boletas/cuentas existentes. Script y reporte privados .local/migrate-production-purchase-limits.mjs y .local/purchase-limits-production-migration.json.
Publicar codigo desde worktree codex/whatsapp-web, con 208 unitarias y 45 E2E locales, lint/tipos/build aprobados y concurrencia PostgreSQL staging verificada. No requiere nuevas claves o servicios ni modifica APK/historial pendientes del checkout principal. Resultado de despliegue/CI se registra despues de verificarse.

## Despliegue disponible y smoke — 2026-11-29
Codigo publicado en main y Vercel success para SHA 514ff2bdd4d606c2f778fb1fab40e2b9d6e81806, arbol 14ad9c60c29a1d281051516582b762c16dfbc0c5 (coincide exactamente con checkout probado). Dominio https://pasecentral.app. Smoke publico 13/13: ambiente production, purchase_usage anonimo vacio, campos nuevos presentes sin limites activados automaticamente, Retro Fest sigue publicado, cantidad normal disponible, edicion anonima 401, ancho movil/escritorio correcto y sin errores de cliente. Sin compras ni limites configurados durante la verificacion.
Pipeline https://github.com/clubgamerzone/pasecentral.com-/actions/runs/46341424442, job 141593747504 en curso al escribir este registro. Evidencia privada .local/purchase-limits-production-migration.json y .local/purchase-limits-production-smoke.json. Fuentes originales preservadas en rama codex/purchase-limits-source-20261129; worktree alineado al commit remoto sin modificar archivos. Registrar resultado CI final al terminar; este registro posterior al despliegue se conserva localmente para continuidad.

## Verificacion final de produccion — 2026-11-29
GitHub Actions run 46341424442 concluido success, job 141593747504: 208/208 unitarias (26 archivos), 45/45 E2E (3.3 minutos), lint/tipos/build aprobados. Purchase-limits.spec paso como caso 33, configurando 5/5, verificando cuenta y bloqueando sexta entrada; nueve pruebas de reglas tambien aprobadas en Linux. Vercel success para SHA 514ff2bdd4d606c2f778fb1fab40e2b9d6e81806 y smoke publico 13/13. No se configuraron limites en eventos existentes ni se hicieron compras, cobros o envios de prueba en produccion.
Uso productivo: Mis eventos -> evento -> Editar evento -> Limites de compra de este evento. Activar por compra y/o por usuario y guardar; recargar para recibir el estado actualizado. La documentacion posterior a despliegue se conserva localmente; codigo/CI productivos corresponden al SHA indicado. Evidencia por conector GitHub get_commit_combined_status, fetch_workflow_job_steps/logs y fetch del run; scripts/reportes privados ya indicados, sin secretos en este documento.

## Selector de cantidades sin opciones sobrantes — 2026-11-29
Correccion del propietario sobre la funcion de limites ya autorizada/publicada: el desplegable de compra debe mostrar solo cantidades que puede seleccionar, no 20 opciones con las superiores deshabilitadas. EventPurchase en buyer.tsx ahora genera 0..min(20, limite restante de compra/cuenta menos las otras localidades seleccionadas). Con maximo 10 muestra 0..10; con reserva/propiedad completa, solo 0. Si una seleccion antigua de URL supera el maximo, muestra Ajusta la cantidad sin mostrar otro valor numerico ilegal ni ocultar el estado excesivo; la alerta y bloqueo existentes permanecen hasta corregirlo.
Playwright purchase-limits.spec.ts actualizado: opciones exactas 0..5, disminucion/recuperacion entre localidades, solo 0 con cinco reservadas, 0..10 con limite diez y correccion de URL antigua con veinte. 1/1 recorrido aprobado, lint, tipos y build webpack aprobados. No se repitieron unitarias de servidor al no cambiar reglas/SQL/API. Correccion sincronizada selectivamente al checkout principal. Publicacion dentro de la misma funcion de limites previamente autorizada; sin migracion, configuracion de eventos, compras, cobros o correos. Registrar Vercel y CI remotos despues de completarse.

## Selector corregido en produccion — 2026-11-29
Vercel success para SHA c918208beb47ff622fbba0dc314c5a25940c3c18, arbol cb8d322a2bd8373a8742f5068a5e6037b6a667be, publicado como correccion visual de la funcion de limites. Prueba en pagina real de Retro Fest con su configuracion actual: seis comprobaciones aprobadas, opciones exactas 0..10, sin opciones 11..20, sin errores de cliente ni compras. No se cambiaron limites, ventas, boletas, pagos ni SQL. Evidencia privada .local/purchase-quantity-production-smoke.json, script .local/smoke-production-purchase-quantity.mjs.
Pipeline https://github.com/clubgamerzone/pasecentral.com-/actions/runs/46348718916, job 141617037423 en curso al escribir. Fuentes originales preservadas en codex/purchase-quantity-source-20261129; worktree alineado al SHA remoto con arbol identico. Registrar CI final despues de completarse; estas notas posteriores al despliegue se guardan localmente para continuidad.

Verificacion final del selector en produccion — 2026-11-29: GitHub Actions 46348718916 success, job 141617037423; 208 unitarias y 45 E2E aprobados, lint/tipos/build aprobados. Vercel success en c918208beb47ff622fbba0dc314c5a25940c3c18; smoke real 6/6 con maximo visible 10 y ninguna opcion superior. Sin cambios de configuracion/SQL ni compras. Evidencia remota por fetch del run y logs/steps de job; notas posteriores al despliegue guardadas localmente. El codigo publicado corresponde al SHA indicado.
