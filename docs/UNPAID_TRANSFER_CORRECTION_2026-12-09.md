# Correccion de ventas manuales no pagadas

Identificar operaciones concretas mediante el propietario y verificar pagos, entradas e ingresos. Que una boleta no se use no demuestra ausencia de pago. No seleccionar ventas arbitrariamente para alcanzar una cifra de caja.

Para una venta erroneamente confirmada sin recibir dinero, ejecutar mantenimiento individual autorizado con respaldo cifrado, validacion de propietario, IDs/importe/medio/estados exactos, huella, bloqueos y auditoria. Reutiliza src/lib/maintenance.ts y maintenance-selection.ts. Ruta /admin/maintenance -> Ventas y boletas individuales -> Borrar esta venta. Guia OWNER_MAINTENANCE.md.

Si las entradas se usaron, comunicarlo antes de actuar. Retirar esos registros tambien retira accesos activos y reduce metricas de asistencia. El estado anterior permanece en el respaldo; no presentarlo como si nadie hubiera ingresado. No registrar un reembolso si no hubo dinero recibido.

Verificar en conexion nueva que solo se retiraron ordenes seleccionadas, hay respaldo/auditoria y otros pagos/cajas se mantienen. Separar recaudo contado, ventas corregidas, devoluciones reales y diferencia pendiente; no atribuir esta ultima a una causa no demostrada.

Resultados del caso en .local/private-documents/pre-release-2026-12-09/UNPAID_TRANSFER_CORRECTION_2026-12-09.md y .local/unpaid-transfers/, fuera de Git. Herramientas puntuales privadas de inspeccion/retiro/verificacion; no repetir como una limpieza general. No se crean nuevos permisos ni endpoints de borrado.
