# Lotes preimpresos de cortesía — 2026-12-07

En **Boletas preimpresas → Preparar nuevo lote**, un gestor puede marcar **Lote de cortesía (sin cobro)**, elegir localidad, cantidad (1–300), nombre y responsable. No se exige una fase de precio. Las boletas muestran **CORTESÍA** en lugar del valor monetario y **ACTIVAR ANTES DE INGRESAR**. Crear/imprimir aparta cupo, pero no emite entradas habilitadas para acceder.

La activación está disponible por lote, por boleta o por selección. El diálogo indica entrega sin cobro, solicita confirmación y no pide caja ni transferencia. En Taquilla, el lector rápido tiene **Cortesía sin cobro (solo lotes de cortesía)** para gestores; la consulta con datos/correo reconoce el tipo automáticamente. La creación y activación de cortesías requiere gestionar el evento, conforme al permiso existente de cortesías. Un cajero sin ese permiso no puede activarlas aunque reciba un lote asignado. Acceso valida el QR una vez activado, con las mismas reglas y auditoría de siempre.

El servidor no permite activar una boleta pagada como cortesía ni cobrar efectivo/transferencia por una cortesía. Las fases gratuitas existentes siguen siendo ventas de precio cero y conservan su clasificación. Al activar, se crean órdenes confirmadas de canal `complimentary`, con importe cero y registro de método `complimentary`, sin movimientos de caja. Se conserva el QR/número original, la idempotencia, el límite de compra y la partición transaccional de lotes grandes. Los reportes usan la clasificación existente de cortesías.

## Código y almacenamiento

- `src/lib/validation.ts`: indicador `complimentary` en creación y método correspondiente en activación; la fase continúa obligatoria en servidor para lotes de venta.
- `src/lib/preprint-kind.ts`: discriminador de snapshot persistido (`pricing_phase_id IS NULL`, valor cero y fase `Cortesía`). Los lotes de venta siempre conservan su fase, incluso si esta cuesta cero. La columna de fase ya admitía NULL: no se requiere migración ni cambios a lotes existentes.
- `src/lib/preprints.ts`: snapshot autorizado, exposición segura del indicador, correspondencia tipo/método, autorización de gestión y reutilización de `createOrder` con motivo de cortesía; sin endpoints nuevos.
- `src/components/preprints.tsx`, `preprint-activation.tsx`, `preprint-quick-sale.tsx`: creación, inventario y activación manual/seleccionada/por lectura.
- `src/lib/ticket-layout.ts`: texto sin precio en el render compartido por imagen, PDF, navegador y raster térmico. Librerías existentes: sharp, qrcode y opentype.js; no se agregan dependencias.

La desactivación de pendientes seleccionadas conserva sus reglas documentadas en `PREPRINT_SELECTION.md`. Una cortesía activada se anula desde la gestión de entradas; no supone devolver dinero cobrado.

## Comprobación y publicación

Pruebas en `tests/preprints.test.ts`: creación sin fase, clasificación, permisos, rechazo de cobro/tipo incorrecto, activación parcial y escaneada, QR conservado, idempotencia, importe cero y ausencia de movimiento de caja. `tests/e2e/preprint-courtesy.spec.ts` cubre creación móvil y activación seleccionada sin formulario de cobro. Se ejecutan además la selección y regresión de preimpresas, suite unitaria, lint, tipos y build. Datos ficticios solo en desarrollo; no se crean cortesías ni se envían trabajos a una impresora real en producción para verificar el despliegue. Resultados y SHA finales en `PROGRESS.md`.

Publicación solicitada expresamente por el propietario, incluyendo la selección de preimpresas de la entrega anterior. No hay migración, nuevas credenciales, cobros, emails a clientes ni cambios a boletas existentes.

Validación local final: 292/292 pruebas unitarias en 34 archivos (incluye 300 cortesías divididas en cuatro órdenes de hasta 80, sin dinero ni duplicación), lint y build con TypeScript aprobados. Navegador: nuevo flujo de cortesía móvil aprobado; selección y tres regresiones de preimpresas aprobadas. El primer intento del nuevo test buscaba un alt de imagen distinto del render de impresión; se corrigió el selector a `Control y QR de`, sin cambiar la aplicación por ese fallo. PNG ficticio de cortesía inspeccionado; prueba de impresión verifica clasificación explícita, talón inferior intacto y QR digital decodificable. Sin homologación de papel real.

## Resultado de publicación

Publicado main `2ab5e499a8b5c33a5916754bb5eb1aacab397c21`, árbol `451823de79daf4a5cd76d8b626d42b1a28cd7f74`, idéntico al snapshot local validado `6496200f24d4da64a18bedae1613582537dfcb1e`. GitHub conector autenticado, actualización sin force y con head esperado; main local sincronizado. Vercel success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/9NsBMgmiY4Ep4Cz4yWpTVC6efPWi . Dominio https://pasecentral.app . Notas documentales previas ajenas a esta entrega conservadas.

Smoke real de solo lectura/no autenticado: 32/32 comprobaciones aprobadas, controles de cortesía/selección en el bundle servido, comandos protegidos por sesión, estado privado no expuesto, entorno production, no-store, política de cámara, QZ y administración previa conservados, móvil/escritorio sin erroresJS. Script `.local/smoke-courtesy-public.mjs`, informe `.local/courtesy-production-smoke.json`. No se creó una cortesía real, venta, email, ingreso ni trabajo de impresión; activación funcional autenticada comprobada con fixtures locales. CI remoto `47895572428` seguía en progreso al consultar y no se declara aprobado. Notas posteriores guardadas localmente sin disparar otro despliegue solo documental.

Para probar: recargar, entrar como gestor a `/box-office/preprints`, marcar Lote de cortesía, crear el lote deseado y revisar que el documento diga CORTESÍA. Volver al inventario, filtrar el lote y marcar las boletas que se entregarán; Activar seleccionadas abre confirmación sin cobro. Las no seleccionadas permanecen inactivas y Acceso debe rechazarlas hasta activación. La prueba con papel físico requiere el equipo del operador.
