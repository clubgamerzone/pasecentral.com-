# Diagnóstico: pago aprobado tras intento fallido — 2026-12-07

## Consulta y evidencia

El propietario muestra una transacción aprobada en Wompi y una orden anulada con otro ID de pago en la app. Se investigó únicamente en lectura, sin conciliar, emitir, cobrar, reembolsar ni enviar mensajes. No se guardan datos del comprador, referencias o IDs reales en esta guía.

Consulta privada PostgreSQL con TLS/CA verificado, BEGIN READ ONLY, timeout y rollback. Consulta autenticada GET a Wompi mediante `transaction` y credenciales del comercio asociado a la orden (`orderWompi`), únicamente en memoria. Confirmado: mismo importe/moneda/referencia de orden para dos intentos diferentes; primero ERROR y segundo APPROVED. La app conserva solo el primero en payments (error), la orden está cancelled y no tiene tickets ni devoluciones. Existe webhook procesado del ERROR; no existe fila procesada del APPROVED. La ausencia de fila no demuestra ausencia de entrega: el registro del webhook se inserta dentro de la transacción y desaparece si settle lanza error y hace rollback. No se consultaron logs del proveedor de hosting para comprobar esa entrega concreta.

Script privado `.local/diagnose-wompi-retry.ts`, evidencia reducida `.local/wompi-retry-diagnosis.json` (sin datos de cliente/credenciales). La evidencia es una lectura puntual, no seguimiento automático.

## Causa en código

`src/lib/service.ts`, `settle`: si payments.provider_transaction_id ya existe y difiere del ID recibido, rechaza con409 Transacción distinta: requiere conciliación antes de evaluar que el nuevo intento sea aprobado. El primer ERROR guarda su ID y cancela la orden pendiente; un segundo intento legítimo de Wompi para la misma referencia no puede confirmarse con la lógica actual. `src/lib/wompi-webhook.ts` verifica firma/comercio y consulta la transacción autenticada, pero settle rechaza el nuevo ID. Corrección de diagnóstico: `reconcile` permite introducir otro ID manualmente y valida su referencia; el bloqueo estaba en settle, que rechazaba el nuevo ID aprobado.

No es un fallo de la gráfica ni una confirmación por URL; el proveedor sí confirma el segundo pago. Falta tratamiento de múltiples intentos del proveedor por orden con historial e idempotencia.

## Trabajo pendiente

Diseñar conciliación segura de intentos distintos de una misma orden sin sobrescribir/borrar historia financiera: validar comercio/referencia/moneda/importe, evitar doble emisión si hay otro aprobado, procesar eventos fuera de orden y manejar segundo pago aprobado como incidencia cuando corresponda. Reutilizar reglas de cupo, evento, límite por cuenta, emisión y entrega. Recuperar la orden concreta requeriría una operación de conciliación autorizada, con revisión de cupo e identidad, sin cobrar de nuevo ni crear una venta paralela. No marcar fondos como abonados en banco a partir de APPROVED.

Estado de esta consulta: diagnóstico confirmado; sin cambios de fuente, producción, orden o boletas.


## Reparación autorizada posterior

El propietario autoriza recuperar el caso actual y corregir reintentos, preservando otro caso resuelto manualmente. Implementación, migración023, pruebas y resultado de producción: WOMPI_PAYMENT_RETRIES.md. El diagnóstico anterior describe el estado previo, no el resultado final de esta recuperación.
