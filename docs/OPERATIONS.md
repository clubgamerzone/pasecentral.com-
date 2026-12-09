# Operación y dónde encontrar cada función

Pruebas de PC/Honeywell en la misma red: `docs/LOCAL_NETWORK.md`; frontend y API en puerto3000, inicio `npm run dev:lan`, origen APP_URL y firewall privado. Limpieza local/Supabase autorizada y respaldos: `docs/TEST_DATA_RESET.md`.

## Rutas

| Tarea                                | Pantalla                                               | Implementación                                                          |
| ------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| Iniciar sesión / cuenta compradora   | `/login`                                               | `src/lib/auth.ts`, `src/app/api/auth/route.ts`, `components/app.tsx`    |
| Catálogo / detalle                   | `/events`, `/events/[slug]`                            | `Catalog`, `EventPurchase`                                              |
| Crear y publicar fiestas             | `/admin/events/new`, `/admin/events/[id]`              | `EventEditor`, comandos `create_event`, `event_status`                  |
| General/VIP y fases                  | `/admin/events/[id]/pricing`                           | `add_type`, `add_phase`, `phase_active`, trigger SQL                    |
| Personal por evento                  | `/admin/events/[id]/staff`, `/admin/users`             | `UserManagement`, comandos `staff`, `member`                            |
| Venta física                         | `/box-office`                                          | `BoxOffice`, `createOrder`, `issue` en `src/lib/service.ts`             |
| Caja                                 | `/box-office/cash-session`                             | `cash_open`, `cash_move`, `cash_close`                                  |
| Reserva y checkout                   | `/checkout/[orderId]`, `/checkout/result`              | `Checkout`, `src/lib/wompi.ts`, `settle`                                |
| Mis entradas / órdenes               | `/account`, `/account/tickets`, `/account/orders/[id]` | `Orders`, `state.ts`                                                    |
| PDF, QR y compartir                  | `/tickets/[orderId]` con fragmento secreto opcional    | `ticketDocument`, `api/tickets`, `pdf.ts`, `Tickets`                    |
| Acceso online                        | `/access`                                              | `Access`, `checkin`, `check_in_attempts`                                |
| Anulación / sustitución / devolución | `/admin/events/[id]/orders`                            | `cancel_ticket`, `replace_ticket`, `refund`                             |
| Dashboard / CSV / auditoría          | `/admin`, `/admin/reports`                             | `Dashboard`, `Reports`, `api/reports`, `csv.ts`                         |
| Email                                | emisión → cola, reenvío en órdenes                     | `src/lib/delivery.ts`, `scripts/delivery.ts`, `/api/worker`             |
| QZ Tray                              | boletas → impresión                                    | `src/lib/printer.ts`, `/api/printing/certificate`, `/api/printing/sign` |

Los componentes están bajo `src/components/`. Para buscar una regla concreta usa `rg "case \"nombre_del_comando\"" src/lib/service.ts`. Los comandos sensibles se validan en `src/lib/validation.ts`. El mapa es permanente para futuras conversaciones.

## Antes de abrir puertas

Confirma evento, horario de ingreso en Bogotá, localidad, precios, operadores asignados, aforo y red. Taquilla abre su caja con fondo contado. Acceso inicia sesión y configura etiqueta de puerta/dispositivo. En `/access` el QR identifica el evento en servidor; no hay selección manual. El operador solo admite eventos para los que tiene permiso. Si tiene varias asignaciones, puede admitir entradas de cualquiera de ellas: organizar las asignaciones según la puerta y revisar el evento mostrado en el resultado.

El Honeywell EDA51 debe escribir el QR en el campo enfocado como teclado. La lectura se envía automáticamente tras 350 ms sin cambios; Enter también envía, con protección frente a doble envío. El botón Validar entrada queda como alternativa y reintento. El aviso verde/rojo muestra resultado y evento autorizado, desaparece tras 2,5 segundos y conserva un resultado en pantalla. No exige cerrar el aviso para la siguiente lectura. El foco vuelve después de cada lectura. Verificar Wedge en el dispositivo real: la implementación web no configura el hardware. Lecturas vacías no autorizan nada.

Colores y texto deben coincidir: solo **Ingreso autorizado** permite paso. QR desconocido, entrada usada/anulada, horario cerrado, operador no autorizado o fallo de red deniegan ingreso. El resultado anterior se retira al empezar una lectura nueva para no confundirlo con una autorización pendiente. La consulta por serial no reemplaza el secreto: **Ingreso manual** solicita motivo y confirmación explícita, usa las mismas reglas y audita; busca en los eventos autorizados y usa el evento propio de la entrada.

Si se pierde una respuesta, vuelve a intentar la misma lectura sin cambiar el QR: se conserva `request_id`. Si se refresca completamente la página, se pierde ese UUID; el historial y el estado de entrada permiten supervisar la incidencia. No hay reingreso automático.

## Red y contingencia

Prueba Wi-Fi/datos de respaldo en cada puerta, cuenta del supervisor y dispositivo de reemplazo antes del evento. Sin conexión la pantalla muestra error y **no aprueba offline**. Suspende la fila, restablece red y consulta al supervisor; no uses una lista local para aprobar entradas sin sincronización. Un procedimiento excepcional fuera del sistema debe ser definido y supervisado por el organizador, con conciliación posterior y sin presentar el estado offline como autorización del sistema.

## Caja y cobros

Cada caja pertenece a evento y operador. Efectivo esperado = fondo + ventas en efectivo + entradas manuales − salidas − devoluciones de efectivo. Transferencia y Wompi se reportan por separado, sin sumarse a billetes esperados. El cierre guarda declarado, esperado, diferencia y observaciones.

No corregir ventas borrando filas. Anula entradas con motivo o registra devolución externa. Para reembolso efectivo con caja original cerrada, abre caja del responsable autorizado para ese evento. La devolución no cambia el cierre anterior. El MVP no integra conciliación bancaria: cobros aprobados no equivalen a saldo recibido en banco.

### Devolver una preimpresa activada (consulta del propietario, 2026-12-02)

Una preimpresa activada ya tiene una orden, pago y ticket; aplica el reembolso manual de esa orden. Administrador/gestor del evento: Mis eventos → evento → Ventas y entradas (`/admin/events/[id]/orders`) → Gestionar una orden. Seleccionar la orden y marcar exactamente las boletas afectadas en la columna Devolver. Comprobar caja abierta si el cobro original fue en efectivo. Entregar el dinero al comprador fuera de la aplicación y completar Registrar devolución manual: importe COP, referencia externa/comprobante y motivo; confirmar el registro. La aplicación no envía dinero ni tramita automáticamente una devolución bancaria/Wompi.

Resultado: ticket seleccionado anulado con refund_id, QR rechazado en acceso; orden refunded o partially_refunded según suma de importes; devolución registrada en analítica y ventas netas reducidas; auditoría manual_refund_recorded. Efectivo registra salida refund en la caja original si está abierta o en la caja abierta del gestor para ese evento; un cierre anterior no se reescribe. Nunca registrar también una salida manual por el mismo reembolso, porque se duplicaría la salida de caja.

Límites comprobados en fuente: impide exceder el cobro, repetir devolución sobre los mismos tickets o devolver entradas usadas mediante este flujo básico. La preimpresa no vuelve a stock ni se puede activar otra vez: Detalle de boletas muestra Anulada, pero el agregado del lote sigue contando su activación histórica. No se libera aforo automáticamente. No hay acción de devolución por escaneo en Preimpresas; la interfaz actual requiere localizar y seleccionar su orden (las ventas anónimas pueden ser difíciles de identificar). Si la activación por lote generó varias órdenes, registrar la devolución correspondiente en cada una, sin duplicar importes.

Fuentes inspeccionadas sin cambio de lógica ni operaciones reales: src/components/operations.tsx (Orders/formulario), src/lib/service.ts (refund), src/lib/preprints.ts (activación/inventario) y src/lib/analytics.ts. Consulta sobre el código publicado a78fe4f; no se ejecutó un reembolso real ni se marcaron pruebas nuevas como aprobadas.

## Pago tardío e incidencias

`needs_review` indica pago aprobado sin entradas válidas, por cupo o estado del evento. Confirma referencia en Wompi y resuelve devolución manual; selecciona cero boletas si nunca se emitieron. Registra importe/ref. bancaria y razón. No emitir nuevas entradas encima del aforo. Si Wompi reporta VOIDED o devolución después de aprobación, revisar y registrar resolución manual; no asumir que un webhook revierte una entrada ya entregada.

Reserva vencida libera disponibilidad por consulta SQL, aunque la orden aún pueda verse pendiente hasta otra mutación. La pantalla de checkout muestra vencimiento y no ofrece pago si venció. Nunca confirmar por parámetros `id`, `status` o `transaction` de una URL de retorno.

## Emails y enlaces

El cron/worker es obligatorio en el hosting. Las ventas no dependen de que Resend responda. En reportes/órdenes revisa fallos; corrige remitente/dominio/clave y reintenta email. El reenvío genera trabajo nuevo, no QR nuevos. Revocar enlace invalida únicamente el acceso por el enlace anterior; sustitución de QR es una operación distinta y auditada.

El correo incluye cada QR incrustado mediante CID y un PDF individual por entrada; conserva el enlace protegido para consultar el estado actual. La cola cifra y congela el payload del primer intento, incluidos adjuntos, para reintentar sin cambiar datos bajo la misma clave de idempotencia. `003_email_attachments.sql` restringe lectura de esa columna; no se expone en `/api/state`. No copiar outbox o documentos a issues, chats públicos, Git o logs. Revocar un enlace no borra PDFs recibidos: anular o sustituir la credencial es lo que impide utilizar su QR.

**Compartir por WhatsApp Web** abre únicamente web.whatsapp.com/send con mensaje preparado. Si el documento tiene una sola boleta válida, intenta copiar su PNG original para pegar con Ctrl+V; con varias, usa Copiar imagen o Descargar imagen bajo cada boleta. El usuario elige chat, pega/adjunta y envía manualmente. El enlace protegido solo se incluye si el servidor devuelve credencial compartible; no se inventan accesos para titulares transferidos. No se usa navigator.share ni selector de aplicaciones. El PDF permanece opcional en Descargar PDF; ya no se precarga ni se descarga al abrir WhatsApp. Copia requiere HTTPS/navegador compatible y permiso; falla explícitamente con alternativa Descargar imagen. Cada PNG contiene una boleta completa de2240x2560, ambas partes y QR. No se confirma entrega al chat. La selección de impresión no selecciona las imágenes: cada boleta tiene sus propios botones. Actualización del propietario2026-11-28, prevalece sobre referencias históricas al menú móvil. Guía docs/WHATSAPP_WEB_SHARING.md.

El propietario aplazó WhatsApp automático el 2026-10-13: tiene cuenta empresarial Meta pero todavía no WhatsApp Business/remitente configurado. No hay casilla de promesa de envío automático, cola WhatsApp ni mensajes automáticos habilitados. Para activarlo posteriormente se requiere Business Platform/Cloud API, número remitente habilitado, consentimiento del destinatario, plantilla aprobada y verificación de entregas/costos; la app WhatsApp Business por sí sola no integra este backend.

## Impresión

Desde la orden emitida, descarga PDF o imprime con navegador a 80 mm. Verifica escala, cortes, contraste y margen blanco QR en papel. Reimprimir conserva entrada y su estado. Un fallo de papel no duplica ni cancela venta. El navegador solo registra trabajo enviado: cancelación del diálogo puede producir ese estado sin hoja impresa; debe verificarse físicamente.

QZ Tray exige servicio local activo, driver y nombre de impresora homologados, certificado y firma de servidor. El frontend usa ESC/POS con QR y corte; compatibilidad y codificación deben probarse en el modelo real. No hay compatibilidad universal garantizada. Los secretos PEM aceptan saltos de línea reales o `\n` escapados de variables del hosting.

## Privacidad y recuperación

Guardar backups PostgreSQL mediante procedimiento del proveedor; proteger también `TICKET_ENCRYPTION_KEY`. Guardar copias privadas del outbox solo en desarrollo si se necesitan. No subir dumps o secretos al repositorio. Probar restauración en un ambiente aislado antes del evento, manteniendo identidad Supabase y correspondencia de claves. Una restauración antigua puede perder ingresos/pagos recientes: conciliar con proveedor y auditoría antes de reabrir puertas.

Desarrollo PGlite: detener **todos** los procesos que usan la misma carpeta antes de copiar/mover `.local`. Las pruebas Vitest usan memoria; Playwright usa `.local/e2e-*`, nunca la base de trabajo.

Por defecto las vistas detalladas de auditoría y trabajos muestran los registros más recientes; la base conserva el historial. Los reportes del MVP se generan en servidor para eventos administrados y neutralizan fórmulas CSV. Medir crecimiento y paginación/exports antes de volumen comercial grande.

## Documentación de cambios futuros

Después de cada modificación actualizar `docs/PROGRESS.md` y `docs/DECISIONS.md`: función añadida, ubicación, forma de acceder/ejecutar, dependencias/cloud usados, comandos de pruebas y resultados, límites y commit relacionado. Mantener `AGENTS.md` como alcance y primer índice. Nunca documentar secretos ni afirmar pruebas externas no ejecutadas.

# Recuperación de acceso (2026-10-13)

En `/login` usar **Olvidé mi contraseña** → introducir correo → pedir enlace nuevo → abrir el correo en el mismo navegador → elegir y confirmar contraseña de al menos 10 caracteres → iniciar sesión de nuevo. No compartir contraseñas ni enlaces. Si el enlace venció, repetir la solicitud; no reenviar un enlace antiguo. El SMTP predeterminado de Supabase es limitado; configurar SMTP propio para compradores reales. La contraseña de Auth es distinta de PostgreSQL.

Código: `src/components/recovery.tsx`, acciones `forgot`/`reset` en `src/app/api/auth/route.ts`, callback `src/app/auth/confirm/route.ts`; redirect exacto configurado en Authentication → URL Configuration. El propietario realiza los cambios de contraseña. Evidencia y límites en `CLOUD_SETUP_2026-10-13.md`.

Alternativa desde el panel Supabase: Authentication → Users → seleccionar la cuenta → Overview → Reset password → **Send password recovery**. Abrir el correo más reciente, elegir la contraseña en Pase Central y volver a iniciar sesión. El panel observado no ofrece un campo para escribir directamente otra contraseña. No usar Database → Reset database password: esa opción cambia PostgreSQL, no la cuenta de la aplicación.

Los enlaces del dashboard utilizan el flujo implícito y llegan al Site URL con credenciales en el fragmento. `src/components/app.tsx` elimina ese fragmento antes de hacer solicitudes, lo intercambia mediante la acción `recovery` del API Auth y abre `/reset-password` solamente tras verificación de identidad por Supabase. Tokens inválidos no conceden sesión. No guardar ni compartir URLs de recuperación.
## Mi perfil e invitaciones

Menú Mi perfil → `/account/profile`: nombre, teléfono, biografía, foto privada y consulta de permisos para cualquier rol. Equipo y usuarios → `/admin/users`: administrador global invita por correo con rol y varios eventos, consulta estado y puede reenviar/revocar invitaciones pendientes. El invitado crea/inicia su propia cuenta del correo invitado, confirma correo y acepta; no enviar contraseñas al administrador. Guía técnica/operativa y diferencia entre organizador por evento/organización: PROFILE_TEAM_SETUP.md.
# Edición de eventos y contenido

Consultar [EVENT_EDITING.md](EVENT_EDITING.md) para editar datos/aforo desde Eventos → Administrar, modificar localidades agotadas y cargar portada/galería. Requiere rol gestor del evento; cupos no pueden quedar bajo ventas/reservas. PDF ya enviados no se actualizan al cambiar fecha/lugar y no se envía aviso masivo automático.
## Invitar trabajadores

Equipo y usuarios → Invitar a tu equipo: introducir nombre/correo, elegir Cajero / taquilla (por defecto) y marcar uno o varios eventos. También permite administrador global, organizador por evento y acceso. El trabajador crea/inicia su propia cuenta y acepta con correo confirmado. Los compradores se registran normalmente y compran sin invitaciones. Las antiguas invitaciones de comprador pendientes se revocan al aplicar migración 006; no se borran cuentas ni compras. Detalles: PROFILE_TEAM_SETUP.md.
## Reinicio excepcional de ensayos

Guía privada: TEST_DATA_RESET.md. No usar DELETE/TRUNCATE indiscriminado ni reiniciar usuarios; scripts/reset-test-data.ts exige entorno staging/sandbox, lista exacta de todos los eventos DEMO y respaldo cifrado. No corre automáticamente al publicar. Eliminar prueba no activa pagos comerciales. Asignar trabajadores a los eventos nuevos; invitaciones globales/cuentas permanecen.
## Entender códigos de auditoría

Reportes → Auditoría de operaciones → **Guía de códigos de operación**; buscar código o palabra. Cada fila presenta nombre y explicación en español junto al código original. La guía está disponible incluso sin historial, no crea auditoría ni cambia permisos. Definiciones y mantenimiento: AUDIT_GUIDE.md.
# Vista general y análisis ampliados

Abrir Vista general (`/admin`) o Análisis y reportes (`/admin/reports`). Filtrar año del evento, seleccionar un evento/otro para comparar y fechas de ventas. Cambiar el orden del ranking, consolidar fases/localidades y descargar los CSV del análisis. En compra web o taquilla abrir **Datos opcionales de cada asistente** para recoger género/rango de edad por entrada con autorización. Si se omiten, aparecen como Sin dato; no se rellenan datos históricos. Estadísticas solo para administradores/organizadores de eventos autorizados. Definiciones, archivos, migración 007, pruebas y límites: [ANALYTICS.md](ANALYTICS.md).
## Cuentas, regalos y eventos ampliados

Mi perfil incluye género/edad y Eliminar cuenta (confirmación/contraseña; pérdida de entradas propias sin usar, sin reembolso automático). Mis entradas permite aceptar/rechazar regalos o seleccionar entradas para transferir a una cuenta existente; siete días, QR renovados y retorno al remitente. Compra propia bloquea correo; Es un regalo abre destinatario diferente. Organizaciones aparece para admin; Eventos usa apertura en hora/día inicial, cierre con fecha siguiente, edad mínima 18 editable y COP con miles. Localidades/precios incluye canal Ambos y Editar fase. Uso, implementación, migración 008, correos y pruebas: [ACCOUNTS_TICKETS_2026-10-14.md](ACCOUNTS_TICKETS_2026-10-14.md).

## Gráficos e indicadores visuales

Vista general y Reportes muestran dona de canal/género/medios, línea diaria y barras de eventos/fases/localidades/edad/años. Toca leyenda o punto para consultar; usa «Ver las N categorías» para expandir barras, «Ver tabla de datos» para detalle y botón CSV para exportar. Cuatro tarjetas principales y botón para ocho indicadores adicionales; alertas permanecen visibles. Verde favorable, amarillo pendiente/atención, rojo incidencia/saldo negativo, gris informativo. Género/edad tienen colores de distinción sin valoración. Guía y umbrales: [ANALYTICS_VISUALS.md](ANALYTICS_VISUALS.md).

## Editar personal y combinar caja/acceso

Equipo y usuarios → Invitar: rol Cajero / taquilla ofrece **Incluir acceso**. Usuarios y permisos → **Editar permisos de [persona]**: activar/desactivar caja, lector o administrador por evento. Global también cambia nombre/rol global; gestor de evento solo sus asignaciones. Los roles generales heredados se advierten, no desaparecen al desmarcar evento. No se elimina cuenta o historial. Guía de alcance, migración 009, pruebas y servicios: [TEAM_PERMISSIONS.md](TEAM_PERMISSIONS.md).

## Invitado registrado que aún aparece como comprador

Entrar con el mismo correo invitado → Mi perfil → Continuar y activar permisos del equipo → Aceptar invitación. No crear otra cuenta ni borrar perfil/entradas. Registro desde enlace muestra contexto laboral; confirmar correo retoma pendiente propia, también desde otra pestaña. Rol se activa solo al aceptar, nunca desde metadatos públicos. Si no aparece pendiente, comprobar correo/vencimiento/revocación/alcance del invitador. Guía: [INVITATION_ONBOARDING.md](INVITATION_ONBOARDING.md).

## Seleccionar papel para boletas
En pantalla de entradas, operadores de taquilla usan Papel e impresora: recibo80mm, boleta70x40mm o concierto70x100mm. Preferencias guardadas por navegador; Deteccion/material y ajuste vertical en desplegable. QZ usa ESC/POS para80 y ZPL para70, segun impresora configurada; browser requiere seleccionar papel/escala en controlador. Guia completa y limites de homologacion: docs/PRINT_PAPER_SETTINGS.md. Implementacion: print-options.tsx, print-settings.ts, ticket-zpl.ts y printer.ts.

## Aclaracion taquilla/email/WhatsApp (2026-11-19)
El propietario mantiene el modelo actual de roles, sin solicitar nueva invitacion de organizacion. En venta presencial confirmada issue crea delivery_job si hay buyer_email; el campo de taquilla Email para entrega digital es opcional. Email contiene QR y PDF individual por entrada; no prometer llegada instantanea: cola/worker, scheduler conectado activo cada minuto (consulta readonly actual confirmada), reintentos y entrega externa. No se envio correo en esta revision. Una ventana WhatsApp abierta no habilita adjuntar/enviar sin intervencion desde la web. PC: boton compartir prepara PDF combinado, fallback descarga y adjuntar Documento en WhatsApp Web. Android: menu de compartir archivos si navegador/HTTPS lo soportan y WhatsApp instalado, seleccionar chat/enviar manualmente; en IP LAN HTTP actual Web Share no esta disponible por requerir contexto seguro, usar descarga y compartir desde Archivos/Descargas. No prometer compatibilidad de WhatsApp app con EDA51 sin probarla. Automatico sigue pendiente de numero remitente/WABA/CloudAPI, configuracion Meta, plantilla de utilidad aprobada para iniciacion pertinente, autorizacion de contacto y cola/webhooks de entrega; cuenta Meta empresarial por si sola no basta. Fuentes oficiales WhatsApp Help click-to-chat5913398998672934, onboarding de WhatsAppBusiness, MDN navigator.share contexto seguro. Sin cambios de codigo/permisos ni push.

Crear/editar evento: Aforo ilimitado, Definir fin, apertura misma hora de inicio y Definir cierre ocultan controles no aplicables. Cupos de localidades siguen independientes. Sin cierre, acceso usa fin del evento; sin ambos, finalizar/cancelar manualmente. Mapa y migracion: docs/EVENT_OPTIONS.md.

## Abrir caja sin salir de Taquilla (2026-11-19)

En Taquilla, selecciona el evento y el medio Efectivo. Si no tienes caja abierta para ese evento, pulsa **Abrir caja** en el aviso de Cobro y emisión. Una ventana muestra el evento y solicita **Fondo inicial** (efectivo para cambio, admite $ 0). Pulsa **Abrir caja y continuar**: cierra la ventana y habilita la venta en la misma página, conservando cantidades y datos ya escritos. Cancelar/Escape no abren caja. Si falla la petición, el error aparece dentro de la ventana y conserva el fondo para reintentar.

Código: `src/components/cash-opening.tsx` (diálogo nativo, formulario COP y error), `BoxOffice` en operations.tsx (botón, estado y caja abierta). Reutiliza `cash_open` en service.ts: permisos de venta, evento/operador autenticado, transacción, restricción de una sesión abierta y auditoría. Sin nuevas tablas, dependencias ni migración. La sección Caja sigue disponible para movimientos, cierres e historial.

Prueba automatizada en tests/e2e/flows.spec.ts, flujo de taquilla: cancelación, permanencia de URL/cantidades/contacto, error simulado y reintento, apertura real en base demo aislada, venta y cierre posterior. Captura móvil temporal test-results/cash-opening-mobile.png. No abre cajas ni vende en Supabase durante la prueba.

## Consulta de compra al llegar sin internet en el teléfono (2026-11-19)
Revisión del flujo actual solicitada por propietario: gestores consultan Mis eventos → evento → Ventas y entradas; Taquilla aún no tiene historial/buscador de compradores en su propia pantalla. Control de acceso → Consulta manual permite buscar por consecutivo o serial, seleccionar entrada y autorizar ingreso con motivo/confirmación, aplicando validación transaccional y auditoría. El operador requiere permiso access (Incluir acceso), no basta vender.
No existe búsqueda por documento ni se guarda documento de identidad en el modelo actual; no presentar esa función como disponible. Ampliación por definir: historial de ventas en Taquilla con búsqueda de comprador/nombre/correo/teléfono/orden, comprobación de identidad y selección individual de entrada, sin conceder ingreso automático solo por conocer correo. Regalos/transferencias deben respetar titular actual. El operador/dispositivo necesita internet; el cliente puede mostrar PDF/QR ya descargado sin conexión. Sin implementación ni cambios de permisos/datos en esta aclaración.

## Boleta doble y arte del evento (2026-11-19)
Integración vigente: TICKET_DOUBLE_LAYOUT.md. Evento → Logo y diseño para boletas permite subir una composición horizontal monocromática separada de portada/galería y editar su frase. Pantalla de entradas muestra la misma imagen que PDF y gráficos impresos. Formato predeterminado: dos tramos consecutivos70x40 por persona, un QR arriba, precio histórico/localidad/fase para contar talones y arte/datos abajo, sin duplicar entrada o cobro. Oscuridad16 y offset+4mm iniciales; solo modificables por navegador como antes.
Requiere migración013 antes de ejecutar esta versión contra SQL conectado. La app publicada/correos de su worker seguirán con el código desplegado anterior hasta publicación autorizada; local tiene el nuevo PDF. No enviar ensayos reales desde producción para verificarlo. Prueba física de nueva plantilla pendiente; no se ha impreso en esta integración.

Selección de impresión y número de boleta por evento: véase TICKET_SELECTION.md (2026-11-20). Quitar selección, marcar solo entradas deseadas, Imprimir seleccionadas (N); PDF compartido/descargado conserva orden completa. BOLETA N.ºusa secuencia de emisión, no posición del trabajo.

Boletas preimpresas para venta posterior: menú Boletas preimpresas → Inventario y lotes / Activar venta. Guía completa PREPRINTED_TICKETS.md (2026-11-20). Crear lote no es venta, imprimir no activa y acceso nunca vende. Resguardar papel/QR y bloquear pérdidas; confirmar transferencia o caja antes de activar. Código sigue local, no publicado.

Boletas preimpresas: Desactivar y Eliminar están en inventario y vista previa de lote, también por boleta. Motivo y confirmación obligatorios. Desactivar es definitivo; eliminar solo sin ventas. Las ventas se anulan por su orden. Guía PREPRINTED_TICKETS.md, ampliación2026-11-20.
## Reintentos de pago Wompi — 2026-12-07

Administrar venta → Transacciones y devoluciones → Intentos de pago Wompi conserva cada intento, separado del pago principal. Una aprobación válida posterior a un error puede confirmar la misma orden sin nueva venta; un segundo pago aprobado tras emisión queda por revisar sin duplicar entradas. Conciliar Wompi acepta el ID del intento aprobado y verifica la API/comercio/referencia/importe. No corregir una compra cobrada creando cortesías. Migración023, autorización, respaldo, reglas, pruebas y recuperación documentados en [WOMPI_PAYMENT_RETRIES.md](WOMPI_PAYMENT_RETRIES.md). Recepción en bandeja no se deduce de una entrega marcada sent.
# Asistencia posterior al evento — 2026-12-09

Guía detallada: POST_EVENT_ATTENDANCE.md. En desarrollo, administradores autorizados acceden desde Control de acceso o Mis eventos → evento → Ventas y entradas → Registrar asistencia posterior. Filtrar Online/Taquilla/Cortesías y medio/localidad/fase/estado/comprador, seleccionar boletas y confirmar motivo e ingreso conocido. Máximo50 por página en UI; sin cambio de pagos/horarios y con fecha actual de registro, origen separado y auditoría. Requiere migración024 y publicación autorizada antes de estar disponible en producción. No usar para entradas eliminadas ni para inventar asistencia.

