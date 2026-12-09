# Conciliacion de pagos, comisiones y abonos Wompi

## Procedimiento de lectura

Verificar el comercio correcto en Wompi, revisar Desembolsos y saldo por abonar, descargar CSV de desembolsos y reporte actualizado desde Documentos. Generar reportes con autorizacion cuando el proveedor envie copia al correo registrado; el panel permite descarga sin acceso a ese buzon. No afirmar recepcion de correo ni ingreso bancario sin evidencia.

Comparar IDs, referencia, moneda, importe y estado con pagos e intentos en PostgreSQL mediante TLS y transacciones READ ONLY. Consultar aprobaciones faltantes mediante GET oficial y credenciales de su organizacion. No aprobar ordenes ni emitir/enviar boletas como efecto secundario del reporte. Una recuperacion posterior requiere revisar inventario, estados y autorizacion.

Separar neto estimado de tarifa estandar, comisiones exactas, retenciones, desembolsos y saldo pendiente. Fecha de desembolso no equivale a fecha de venta. Revisar IVA y precision por transaccion; no asumir retencion universal. Comprobar completitud del CSV del ultimo dia: cierre agregado no acredita conciliacion individual de cada operacion ni extracto bancario.

## Evidencia privada y codigo

Informe con resultados reales en .local/private-documents/pre-release-2026-12-09/WOMPI_RECONCILIATION_2026-12-09.md, fuera de Git. CSV y resultados en .local/wompi-reconciliation/. Herramientas privadas .local/reconcile-wompi.ts, .local/verify-wompi-reconciliation.ts y compare.py. No publicar saldos, abonos, referencias, compradores, credenciales ni evidencias privadas.

Vistas de neto: src/lib/analytics.ts, src/lib/wompi-fees.ts, src/components/analytics.tsx y /api/analytics. Agrupaciones por canal, operador, medio, fase y localidad deben conservar totales. No comparar suma de efectivo/transferencias manuales con saldo exclusivo Wompi. Guia NET_SALES_WOMPI.md.
