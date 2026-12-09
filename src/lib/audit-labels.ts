export const auditOperations: Record<
  string,
  { label: string; description: string }
> = {
  post_event_attendance: {
    label: "Asistencia registrada después del evento",
    description:
      "Un administrador confirmó que esta persona ingresó sin escaneo. Conserva motivo, responsable y fecha real del registro administrativo; no afirma una hora de llegada ni cambia el cobro.",
  },
  post_event_attendance_batch: {
    label: "Asistencia posterior registrada en lote",
    description:
      "Registro administrativo de un conjunto explícito de entradas, con motivo y solicitud idempotente; cada boleta tiene auditoría individual.",
  },
  admin_gift_assign: {
    label: "Regalo asignado directamente a una cuenta existente",
    description:
      "El administrador global revocó un regalo no aceptado y asignó sus entradas con QR nuevos, sin solicitar aceptación ni crear otro cobro. Conserva la venta original y registra destinatario, motivo y verificación de edad.",
  },
  admin_ticket_qr_viewed: {
    label: "QR consultado por administrador global",
    description:
      "Consulta privada de una credencial, incluido su estado de ingreso; no cambia titularidad ni valida acceso.",
  },
  admin_gift_correct: {
    label: "Destinatario corregido por administrador global",
    description:
      "Revoca la entrega anterior y sus QR, devuelve titularidad al remitente y crea una nueva entrega pendiente de aceptación, con motivo e historial.",
  },
  admin_gift_cancel: {
    label: "Entrega cancelada por administrador global",
    description:
      "Devuelve las entradas vigentes al remitente con QR renovados; no realiza devolución de dinero.",
  },
  admin_gift_resend: {
    label: "Correo de entrega reenviado por administrador global",
    description:
      "Encola el aviso de aceptación o las entradas del titular confirmado. Si se solicita renovar, invalida los QR anteriores.",
  },
  payment_customer_limit_review: {
    label: "Pago aprobado pendiente por limite de boletas",
    description:
      "El pago permanece registrado, pero no se emiten boletas porque la cuenta superaria el maximo del evento. Requiere revision administrativa.",
  },
  owner_delete_order: {
    label: "Venta individual eliminada",
    description:
      "El propietario eliminó una venta con sus boletas y registros locales, sin devolución externa.",
  },
  owner_cancel_ticket: {
    label: "Boleta individual anulada",
    description:
      "El propietario anuló una boleta conservando su venta y las otras entradas.",
  },
  owner_delete_ticket: {
    label: "Boleta individual eliminada",
    description:
      "El propietario eliminó una boleta conservando el importe y cupo de su compra.",
  },
  owner_configured: {
    label: "Cuenta principal configurada",
    description: "Asignacion privada de la cuenta verificada del propietario.",
  },
  owner_archive_event: {
    label: "Evento archivado por el propietario",
    description: "Cierra ventas y acceso y conserva la operacion del evento.",
  },
  owner_restore_event: {
    label: "Evento restaurado por el propietario",
    description:
      "Retira el archivo manteniendo ventas cerradas hasta publicacion normal.",
  },
  owner_cancel_tickets: {
    label: "Boletas anuladas por el propietario",
    description:
      "Anula boletas del evento y bloquea stock preimpreso; conserva cobros.",
  },
  owner_reset_event: {
    label: "Operacion del evento reiniciada",
    description:
      "Retira ventas, pagos registrados, boletas y cajas del evento con respaldo cifrado. No devuelve cobros externos.",
  },
  owner_delete_event: {
    label: "Evento borrado por el propietario",
    description:
      "Elimina evento y operacion conservando respaldo cifrado y auditoria.",
  },
  owner_delete_user: {
    label: "Cuenta eliminada por el propietario",
    description:
      "Elimina la identidad Auth y anonimiza el perfil historico; retira permisos y anula entradas sin usar.",
  },
  owner_suspend_user: {
    label: "Cuenta suspendida por el propietario",
    description: "Bloquea el acceso a la app sin borrar su historial.",
  },
  owner_restore_user: {
    label: "Cuenta reactivada por el propietario",
    description: "Retira la suspension de acceso de una cuenta existente.",
  },

  order_marked_test: {
    label: "Compra marcada como prueba",
    description:
      "Excluye la compra de ventas comerciales y gráficas. Conserva cobros, caja, boletas y QR; no realiza devoluciones.",
  },
  order_restored_commercial: {
    label: "Compra restaurada a ventas comerciales",
    description:
      "Revierte la clasificación de prueba e incluye de nuevo la compra en ventas y análisis; no emite entradas ni cobra otra vez.",
  },
  organization_wompi_saved: {
    label: "Comercio Wompi preparado",
    description:
      "Guardó una nueva versión cifrada de llaves para una organización y pausó las nuevas ventas hasta su activación. No cambia pagos anteriores.",
  },
  organization_wompi_enabled: {
    label: "Pagos Wompi de organización activados",
    description:
      "Habilitó nuevas ventas online con el comercio propio después de confirmar su webhook.",
  },
  organization_wompi_paused: {
    label: "Pagos online de organización pausados",
    description:
      "Pausó nuevas reservas online; conserva el procesamiento de pagos ya iniciados con su comercio original.",
  },
  preprint_deleted: {
    label: "Boletas preimpresas eliminadas",
    description:
      "Eliminó inventario sin venta y sus credenciales; mantiene auditoría, historial de impresión y consecutivos sin reutilizar. No elimina ventas.",
  },
  preprint_batch_created: {
    label: "Lote preimpreso creado",
    description:
      "Apartó cupos y consecutivos para papel sin activar, con precio fijo. No registra una venta ni un pago.",
  },
  preprint_assigned: {
    label: "Responsable de lote actualizado",
    description:
      "El gestor asignó o reasignó un lote a personal autorizado de taquilla.",
  },
  preprint_batch_activated: {
    label: "Lote preimpreso vendido y activado",
    description:
      "Confirmó un cobro y activó las boletas seleccionadas en una sola transacción, conservando sus QR.",
  },
  preprint_activated: {
    label: "Boleta preimpresa vendida y activada",
    description:
      "Confirmó cobro, orden y entrada conservando el QR impreso. No registra ingreso.",
  },
  preprint_blocked: {
    label: "Boletas sin activar bloqueadas",
    description:
      "Inutilizó QR pendientes de un lote y liberó cupo, sin afectar ventas confirmadas.",
  },
  preprint_print_requested: {
    label: "Impresión de preimpresas solicitada",
    description:
      "Registró una solicitud de impresión del inventario sin activar. No prueba salida física.",
  },
  print_results: {
    label: "Resultado de impresión de entradas",
    description:
      "El operador registró el envío o verificación de varios trabajos propios, sin modificar la venta o validar ingreso.",
  },
  preprint_print_results: {
    label: "Resultado de impresión del lote",
    description:
      "El operador registró el envío o la verificación física de varios trabajos propios, sin activar ni vender las boletas.",
  },
  preprint_print_result: {
    label: "Resultado de impresión de preimpresas",
    description:
      "Registró envío, fallo o confirmación manual del papel del lote; no activa las entradas.",
  },
  ticket_art_updated: {
    label: "Diseño de boletas actualizado",
    description:
      "El gestor cambió el arte monocromático y su frase para las próximas descargas y reimpresiones del evento.",
  },
  ticket_art_removed: {
    label: "Diseño de boletas retirado",
    description:
      "El gestor retiró el arte; las boletas muestran el nombre del evento como alternativa.",
  },
  team_permissions_updated: {
    label: "Permisos de equipo editados",
    description:
      "Un administrador guardó permisos por evento; los permisos globales y cambios de nombre solo los gestiona un administrador global. No cambia la identidad de inicio de sesión.",
  },
  account_deleted: {
    label: "Cuenta eliminada",
    description:
      "El titular confirmó la eliminación. Se anuló el acceso a entradas propias sin usar y se conservó el historial de ventas.",
  },
  organization_created: {
    label: "Organización creada",
    description:
      "El administrador creó una organización seleccionable al crear eventos.",
  },
  organization_updated: {
    label: "Organización actualizada",
    description: "El administrador modificó el nombre de una organización.",
  },
  phase_updated: {
    label: "Fase de precio editada",
    description:
      "Un gestor modificó canal, nombre, importe o vigencia sin alterar precios históricos de las compras.",
  },
  gift_created: {
    label: "Regalo de entradas preparado",
    description:
      "Se reservó la entrega al destinatario por siete días, pendiente de aceptación.",
  },
  transfer_created: {
    label: "Transferencia enviada",
    description:
      "El titular seleccionó entradas y solicitó su entrega a una cuenta existente.",
  },
  transfer_accepted: {
    label: "Entradas aceptadas",
    description:
      "El destinatario confirmó su identidad y aceptó la entrega; los QR anteriores se invalidaron.",
  },
  transfer_declined: {
    label: "Entradas rechazadas",
    description:
      "El destinatario rechazó la entrega y las entradas vigentes volvieron al remitente.",
  },
  transfer_cancelled: {
    label: "Entrega cancelada",
    description:
      "El remitente canceló una entrega pendiente. Se renovaron los QR.",
  },
  transfer_expired: {
    label: "Entrega vencida",
    description:
      "Pasaron siete días sin aceptar. Las entradas vigentes regresaron al remitente con QR nuevos.",
  },
  admin_bootstrap: {
    label: "Administrador inicial creado",
    description:
      "Se habilitó la primera cuenta administrativa mediante el procedimiento privado de instalación.",
  },
  profile_updated: {
    label: "Datos de cuenta actualizados",
    description:
      "Una persona guardó cambios en su nombre, teléfono o descripción de perfil.",
  },
  profile_photo_updated: {
    label: "Foto de perfil actualizada",
    description: "Una persona agregó o cambió su foto de perfil.",
  },
  profile_photo_removed: {
    label: "Foto de perfil eliminada",
    description: "Una persona retiró su foto de perfil; su cuenta permanece.",
  },
  invitation_created: {
    label: "Invitación al equipo creada",
    description:
      "Se preparó una invitación con rol y alcance. No significa que la persona ya la aceptó.",
  },
  invitation_accepted: {
    label: "Invitación aceptada",
    description:
      "La persona aceptó con el correo confirmado y se activaron los permisos de la invitación.",
  },
  invite_resend: {
    label: "Reenvío de invitación solicitado",
    description:
      "Se puso nuevamente en cola el correo de una invitación vigente. No confirma su recepción.",
  },
  invite_revoke: {
    label: "Invitación revocada",
    description:
      "Se anuló una invitación pendiente para que su enlace no conceda permisos.",
  },
  buyer_invitation_retired: {
    label: "Invitación antigua de comprador retirada",
    description:
      "Registro histórico de la migración que retiró las invitaciones de comprador. Los compradores se registran sin invitación.",
  },
  organization_membership: {
    label: "Permiso de organización cambiado",
    description:
      "Se agregó o retiró el rol de organizador con acceso a toda la organización.",
  },
  staff_assigned: {
    label: "Asignación de trabajador cambiada",
    description:
      "Se asignó, activó o desactivó el rol de una persona en un evento.",
  },
  event_created: {
    label: "Evento creado",
    description:
      "Se creó un evento en borrador. No significa que ya esté publicado.",
  },
  event_updated: {
    label: "Datos del evento actualizados",
    description:
      "Se guardaron cambios de nombre, descripción, lugar, fechas o aforo.",
  },
  event_status_changed: {
    label: "Estado del evento cambiado",
    description:
      "Se publicó el evento, se cerraron o reabrieron ventas, se finalizó o se canceló.",
  },
  event_image_added: {
    label: "Imagen del evento agregada",
    description: "Se agregó una foto a la galería del evento.",
  },
  event_image_removed: {
    label: "Imagen del evento eliminada",
    description:
      "Se retiró una foto de la galería y se ajustó la portada si correspondía.",
  },
  event_cover_updated: {
    label: "Portada del evento cambiada",
    description: "Se eligió otra foto de la galería como portada.",
  },
  type_created: {
    label: "Localidad creada",
    description:
      "Se agregó un tipo de entrada, por ejemplo General o VIP, con su cupo.",
  },
  type_updated: {
    label: "Localidad actualizada",
    description:
      "Se modificó el nombre o cupo de una localidad, respetando ventas, reservas y aforo.",
  },
  phase_created: {
    label: "Fase de precio creada",
    description:
      "Se agregó un precio con canal y fechas de vigencia para una localidad.",
  },
  phase_active_changed: {
    label: "Fase de precio activada o desactivada",
    description:
      "Se habilitó o deshabilitó una fase. No modifica precios guardados en compras anteriores.",
  },
  reservation_created: {
    label: "Reserva de compra creada",
    description:
      "Se reservó cupo temporalmente para pagar. Todavía no confirma el pago ni emite entradas.",
  },
  box_office_sale: {
    label: "Venta en taquilla registrada",
    description:
      "Un operador autorizado confirmó el cobro presencial y se emitieron las entradas de la orden.",
  },
  complimentary_issued: {
    label: "Cortesía emitida",
    description:
      "Se emitieron entradas sin cobro con autorización. También consumen aforo.",
  },
  tickets_issued: {
    label: "Entradas emitidas",
    description:
      "Se generaron las entradas individuales de una orden autorizada, con sus identificadores y QR.",
  },
  payment_approved: {
    label: "Pago aprobado y verificado",
    description:
      "Se comprobó la aprobación del pago y se confirmó la orden. No indica conciliación bancaria.",
  },
  payment_attempt_review: {
    label: "Intento de pago aprobado por revisar",
    description:
      "Se detectó un pago aprobado adicional o una orden ya emitida. Se conserva el intento y no se duplican las boletas; requiere conciliación o devolución supervisada.",
  },
  late_payment_no_capacity: {
    label: "Pago tardío sin cupo",
    description:
      "Llegó un pago aprobado después de vencer la reserva y ya no había cupo. La orden requiere revisión; no se emitieron entradas sobre el aforo.",
  },
  payment_reconciled: {
    label: "Pago consultado y conciliado",
    description:
      "Se consultó al proveedor y se procesó el estado real del pago. El resultado puede seguir pendiente o ser rechazado.",
  },
  manual_checkin: {
    label: "Validación manual de ingreso intentada",
    description:
      "Un operador intentó registrar ingreso manual con un motivo. El resultado puede ser aceptado o rechazado; este código por sí solo no confirma acceso.",
  },
  scan_unknown: {
    label: "QR no identificado",
    description:
      "Una lectura no correspondió a una entrada conocida y no autorizó el ingreso.",
  },
  cash_opened: {
    label: "Caja abierta",
    description:
      "Un operador abrió su caja para un evento y registró el fondo inicial.",
  },
  cash_movement: {
    label: "Movimiento de efectivo registrado",
    description:
      "Se registró una entrada o salida de efectivo con su importe y motivo.",
  },
  cash_closed: {
    label: "Caja cerrada",
    description:
      "Se registró el efectivo declarado y se calculó la diferencia frente al esperado.",
  },
  cancel_ticket: {
    label: "Entrada anulada",
    description:
      "Se invalidó una entrada vigente. Anularla no devuelve dinero automáticamente.",
  },
  replace_ticket: {
    label: "QR de entrada sustituido",
    description:
      "Se cambió la credencial de una entrada y se invalidó el QR anterior.",
  },
  manual_refund_recorded: {
    label: "Devolución manual registrada",
    description:
      "Se registró una devolución y sus entradas afectadas. No ejecuta automáticamente una devolución en Wompi.",
  },
  manual_refund_amount_corrected: {
    label: "Importe de devolución corregido",
    description:
      "Corrección autorizada por el propietario de un error al registrar una devolución ya realizada. La auditoría conserva importes anterior y nuevo; no envía dinero.",
  },
  cash_refund_amount_corrected: {
    label: "Salida de caja por devolución corregida",
    description:
      "Se corrigió el importe de una salida por devolución en una caja abierta, junto con el registro de devolución y conservando auditoría del ajuste.",
  },
  resend: {
    label: "Reenvío de entradas solicitado",
    description:
      "Se puso en cola otro correo con las mismas entradas. No crea entradas nuevas ni confirma recepción.",
  },
  revoke_share: {
    label: "Enlace de entrega sustituido",
    description:
      "Se invalidó el enlace compartido anterior y se generó otro. Los QR de las entradas permanecen.",
  },
  ticket_print: {
    label: "Impresión solicitada",
    description:
      "Se creó un trabajo de impresión. La solicitud no garantiza que la boleta haya salido físicamente.",
  },
  ticket_reprint: {
    label: "Reimpresión solicitada",
    description:
      "Se solicitó otra impresión de la misma entrada con los mismos identificadores.",
  },
  print_result: {
    label: "Resultado de impresión registrado",
    description:
      "Se guardó el estado del trabajo: enviado, confirmado o fallido. Enviado no equivale a impresión física confirmada.",
  },
  test_data_reset: {
    label: "Datos de ensayo retirados",
    description:
      "Un procedimiento privado autorizado limpió datos de prueba, conservando cuentas e invitaciones.",
  },
};
export const auditEntities: Record<string, string> = {
  preprint_batch: "Lote de boletas preimpresas",
  preprinted_ticket: "Boleta preimpresa",
  preprint_print_job: "Impresión de boletas preimpresas",
  ticket_transfer: "Regalo o transferencia",
  event: "Evento",
  order: "Orden de compra",
  ticket: "Entrada",
  ticket_type: "Localidad",
  pricing_phase: "Fase de precio",
  cash_session: "Caja",
  refund: "Devolución",
  print_job: "Trabajo de impresión",
  checkin: "Intento de ingreso",
  profile: "Cuenta de usuario",
  invitation: "Invitación",
  organization: "Organización",
  payment: "Pago",
  system: "Mantenimiento del sistema",
};
export function auditOperation(code: string) {
  return Object.hasOwn(auditOperations, code)
    ? auditOperations[code]
    : {
        label: "Operación no catalogada",
        description:
          "Este código no tiene una definición disponible todavía. Conserva el código para consultar soporte.",
      };
}
export function auditEntity(code: string) {
  return Object.hasOwn(auditEntities, code) ? auditEntities[code] : code;
}
