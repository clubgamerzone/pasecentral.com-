# Ventas netas estimadas tras comision Wompi — 2026-11-30

## Ubicacion y uso

Vista general (/admin) y Reportes (/admin/reports), en el bloque de analisis compartido: Ventas netas aparece primero, antes de Ventas brutas. Se conservan cinco indicadores principales y ocho de operacion/caja desplegables. La primera tarjeta indica expresamente que es estimada e informa la comision deducida. Como calculamos las ventas netas explica formula, alcance y fuente. Conserva filtros por evento, comparacion, anio y periodo y colores por signo; el CSV de resumen incluye los valores nuevos.

No cambia cobros, ordenes, caja, precios, impuestos de la venta ni dinero de la cuenta Wompi. Es un indicador de lectura, no una conciliacion bancaria o utilidad final.

## Formula y fuente

Tarifa estandar del Plan Avanzado Agregador publicada por Wompi: 2,65 % del importe + 700 COP por transaccion exitosa. IVA 19 % aplicado a esa comision, no al importe total vendido.

Comision estimada por pago = redondear_al_peso((importe_COP * 265 / 10000 + 700) * 119 / 100).
Ventas netas estimadas = ventas brutas - devoluciones registradas de esas ordenes - suma de comisiones estimadas de sus pagos Wompi aprobados.

Ejemplo: pago de 10.000 COP -> base 965, IVA 183,35, cargo estimado redondeado 1.148 COP -> neto estimado 8.852 COP, sin devoluciones. Pago de tres entradas juntas aplica un solo cargo fijo de 700; no se calcula por QR, por linea ni por cantidad de asistentes. La aritmetica usa BigInt/racionales y redondea el total con IVA una vez por transaccion a COP entero; no usa punto flotante para calcular dinero. Cero pagos no genera cargos ficticios.

Fuentes oficiales verificadas el 2026-11-30:
- https://wompi.co/es/co/planes-tarifas/ (tarifa de Plan Avanzado).
- https://soporte.wompi.co/hc/es-419/articles/360020957133 (planes, tarifas diferentes para otros modelos).
- https://wompi.co/es/co/ventas-fisicas/ (aclaracion expresa de IVA 19 % sobre la comision, nunca sobre toda la venta; el producto fisico tiene otras tarifas, no se usa su tarifa de tarjetas para Checkout).

No se aplica automaticamente esta estimacion a planes Gateway, acuerdos comerciales o Puntos Colombia como si fuese la tarifa efectivamente cobrada. El indicador usa como supuesto la tarifa estandar proporcionada por el propietario; el registro actual no almacena una comision real de liquidacion ni el medio online especifico. La UI advierte que otro plan, acuerdos, retenciones o ajustes pueden cambiar la liquidacion. No hay configuracion nueva por organizacion ni historico de tarifas contractuales. Eso requiere una ampliacion posterior o datos reales del proveedor.

## Cohorte y exclusiones

Se toma la misma cohorte comercial de Ventas brutas: ordenes con confirmed_at dentro del filtro y estado confirmed/partially_refunded/refunded, sin is_test ni cortesias. Solo se estiman cargos para pagos provider=wompi y status=approved, de importe positivo, vinculados a esas ordenes. No se cobra comision Wompi a efectivo/transferencia manual, pendientes, rechazados, compras de prueba ni ordenes needs_review aun sin emision.

La fecha de aprobacion del pago no cambia la cohorte de la venta para esta tarjeta. Cobros comerciales aprobados mantiene su filtro propio por fecha de aprobacion y puede diferir. Se restan devoluciones registradas de las ordenes de la cohorte, independientemente de su fecha, igual que en el indicador previo. Una devolucion no acredita una comision estimada de vuelta sin evidencia; se mantiene el cargo original y se indica en el desplegable. El neto puede ser negativo y se muestra rojo, sin truncarlo a cero.

net_cop conserva su significado anterior: ventas menos devoluciones, sin comisiones. Graficos, ranking y tablas que usan ese campo mantienen su etiqueta explicita. El nuevo valor es estimated_net_sales_cop, solo en resumen/tarjeta y CSV de resumen; no se cambian de forma oculta rankings historicos o liquidaciones.

## Codigo y pruebas

- src/lib/wompi-fees.ts: tarifa asumida, calculo exacto y redondeo por transaccion.
- src/lib/analytics.ts: seleccion de pagos aprobados Wompi por orden comercial y nuevos campos summary. SELECT privado incluye provider; IDs no se exponen en el resultado analitico.
- src/components/analytics.tsx: primera tarjeta, signo/etiqueta de estimacion y explicacion desplegable.
- src/app/globals.css: cinco metricas principales visibles y grid adaptable sin desbordamiento.
- src/app/api/analytics/route.ts: CSV de resumen incorpora neto estimado, comisiones estimadas con IVA y numero de transacciones consideradas. Rutas/permisos/no-store existentes se conservan.
- tests/wompi-fees.test.ts y tests/analytics.test.ts: IVA/redondeo, multiples boletas con un pago, reintento idempotente, exclusiones, filtros, devolucion sin reversion de comision y neto negativo.
- tests/e2e/analytics.spec.ts: primera tarjeta antes de brutas, estimacion/explicacion, color negativo, movil/desktop y permisos de analisis.

Comandos en el checkout: npm test; npx playwright test tests/e2e/analytics.spec.ts; npm run lint; npm run typecheck; node node_modules/next/dist/bin/next build --webpack (Windows con node_modules compartido del worktree). Verificacion final: 222/222 unitarias (27 archivos), tres E2E de analisis, lint/tipos/build y tipos del checkout principal aprobados. Capturas privadas test-results/analytics-mobile.png y analytics-desktop.png inspeccionadas. Sin ensayo de hardware ni compras/envios reales.

Fuente en worktree codex/whatsapp-web y sincronizada selectivamente al checkout principal, preservando pendientes de historial/APK. No requiere migracion, secretos o proveedor nuevo. Solo desarrollo; no se publico esta funcion ni se modificaron datos financieros existentes. Commit local consultable con asunto feat: show estimated net sales before gross sales.

## Publicacion autorizada de ventas netas — 2026-11-30
El propietario autoriza enviar la nueva primera tarjeta a produccion. Se publica la estimacion de ventas netas y CSV de resumen con tarifa estandar explicita; no hay migraciones, secretos nuevos, cambios de pagos/boletas/configuracion ni compras de prueba en produccion. Validacion local previa: 222 unitarias, tres E2E de analisis, lint/tipos/build y visual movil/escritorio. Registrar SHA, Vercel, comprobaciones de solo lectura y CI remoto tras completarse. APK/historial pendientes del checkout principal no forman parte de esta entrega.

## Despliegue disponible de ventas netas — 2026-11-30
Vercel success para SHA 8a68a0a9da57e2404176a7f9eeef9ac17ac02768, arbol 25e9ad8599b1cff9f67b0e564892159c5cb362a5, coincidente con checkout probado. Dominio https://pasecentral.app. La verificacion privada uso BEGIN READ ONLY sobre PostgreSQL real: transacciones consideradas y suma de cargos calculados coinciden con SQL numeric independiente y neto = ventas menos devoluciones menos comisiones estimadas. No se almacena ni modifica informacion financiera.
Smoke publico/cliente y permisos: comprobar reporte privado .local/net-sales-production-smoke.json; calculo de solo lectura en .local/net-sales-production-data.json y scripts privados homonimos. No se inicio sesion real de usuario en navegador para la prueba; UI autenticada cubierta por E2E local sobre mismo arbol, bundle publico incorpora tarjeta nueva, endpoints analiticos/CSV sin sesion permanecen 401.
Pipeline https://github.com/clubgamerzone/pasecentral.com-/actions/runs/46444426468, job 141937870742 en curso al escribir. Fuentes originales preservadas en codex/net-sales-source-20261130; worktree alineado al SHA remoto sin modificar archivos. Registrar CI final despues de completarse. Notas posteriores al despliegue guardadas localmente para continuidad.

## Verificacion final de ventas netas en produccion — 2026-11-30
GitHub Actions run 46444426468 success, job 141937870742: 222/222 unitarias (27 archivos), 45/45 Playwright (3.9 minutos), lint/tipos/build aprobados. Pasaron los tres casos de analytics, incluida primera tarjeta, signo negativo, explicacion, filtros, movil y permisos. Vercel success en SHA 8a68a0a9da57e2404176a7f9eeef9ac17ac02768; smoke publico/cliente 7/7, y lectura real compara las comisiones estimadas con SQL numeric independiente y verifica la resta del neto. No es comprobacion de factura/comision real de Wompi ni login real de usuario en navegador.
Disponible en Vista general y Reportes, primera tarjeta Ventas netas, identificada como estimada. Sin migracion, cambios financieros, ventas, configuraciones o correos de prueba en produccion. Evidencia GitHub por fetch del run, job steps/logs y get_commit_combined_status; reportes privados .local/net-sales-production-*.json. Notas posteriores al despliegue guardadas localmente para continuidad; el codigo/CI publicados corresponden al SHA indicado.
