# Filtros de Ventas y entradas — 2026-12-07

## Acceso y uso

Disponible en Ventas y entradas global (`/admin/orders`, administrador global) y Mis eventos → evento → Ventas y entradas (`/admin/events/[id]/orders`, gestores autorizados). La vista del comprador no recibe estos controles.

Combinar la búsqueda existente con **Canal de venta** (Online, Taquilla, Cortesía), **Estado de la orden** (Pendiente de pago, Confirmada, Vencida, Anulada, Devolución parcial, Devuelta, Requiere revisión), **Fecha de compra desde/hasta** y **Ordenar por fecha** (más recientes o más antiguas primero). Las fechas son de creación de la orden, en America/Bogota, y ambos extremos incluyen el día completo. No se filtra por fecha del evento, fecha del cobro ni estado individual del QR. Una orden activada desde un lote conserva su fecha de creación financiera.

Se muestra el número de órdenes encontradas. **Limpiar filtros** restablece búsqueda, canales/estados/fechas, orden descendente y exclusión de compras de prueba. Mostrar compras de prueba sigue disponible. Un rango invertido muestra error y ningún resultado; no se interpreta como un periodo válido. Los controles usan la cuadrícula adaptable compartida para móvil/escritorio.

## Implementación y límites

- `src/components/operations.tsx`, componente `Orders`: controles y estado local, búsqueda/alcance/compra de prueba previos intactos, contador y vacío específico. Las opciones de Gestionar una orden siguen los resultados visibles; el servidor conserva las autorizaciones de cualquier operación.
- `src/lib/order-filters.ts`: combinación de canal/estado y días colombianos, ordenamiento por timestamp completo sin mutar el array de origen. Usa Intl.DateTimeFormat del navegador, sin dependencias nuevas.
- El estado existente trae todas las órdenes autorizadas, sin LIMIT en su consulta de `src/lib/state.ts`. Filtra en memoria esos datos ya autorizados; no obtiene otros eventos ni cambia RLS/API. No se agregan SQL, migraciones o llamadas a proveedores. No modifica órdenes ni cobros.
- Filtros temporales de la vista: no se guardan como preferencias ni en URL; una recarga los restablece. No altera reportes/CSV ni cifras de otras pantallas.

## Verificación

`tests/order-filters.test.ts` cubre medianoche colombiana frente a UTC, extremos inclusivos, rango invertido, filtros combinados y orden por hora sin mutación. `tests/e2e/order-filters.spec.ts` usa fixtures interceptados únicamente en desarrollo: combina búsqueda/canal/estado/fechas, alterna orden y compras de prueba, limpia, conserva alcance de evento y comprueba móvil. No crea ventas ni pagos. Ejecutar `npx vitest run tests/order-filters.test.ts`, `npx playwright test tests/e2e/order-filters.spec.ts`, lint, tipos y build (sin dev simultáneo en el mismo checkout). Resultados finales en PROGRESS. Código local, sin solicitud de publicación en este turno.

Resultado: 2/2 pruebas de reglas y 1/1 flujo de navegador aprobados; lint, typecheck explícito y build de producción con TypeScript aprobados. Captura móvil ficticia `.local/order-filters-mobile.png` inspeccionada visualmente, sin desborde horizontal del documento. El primer intento del test capturó el estado antes de completar el login demo; se añadió la espera de sesión antes de instalar fixtures. No se cambió la aplicación por ese fallo. Aviso opcional QZ/lna de desarrollo ya existente. Sin commit, despliegue ni datos reales modificados.

## Publicación autorizada

El propietario solicita enviar lo pendiente a producción y conservar la búsqueda actual. Se publica esta fuente de filtros, sus pruebas y documentación pendiente de entregas ya publicadas; no se añade búsqueda por número de pago ni se cambia el criterio existente de comprador/correo/orden/boleta/serial/titular. Sin migración, dependencias nuevas, cambios de datos de negocio, cobros o mensajes a clientes. El resultado/SHA de Vercel y la comprobación pública se registran después del despliegue.

Comprobación previa de publicación: lint y suite completa294/294 en35archivos aprobados; se conservan build/tipos y navegador previamente aprobados sobre esta misma fuente. Comparación de AST de TypeScript confirma idéntico predicado de búsqueda/alcance anterior. La publicación no necesita acceso a credenciales de compradores ni ensayos financieros.

### Resultado

Publicado main `bf1a584881f9d426182426d699e81a84b766bc36`, árbol `e1cbbbf32b04164601f04b848641b42efc34090d`, idéntico al snapshot local validado `35439af6f10aacca1207a2d2c9c46b89eb24a713`. Conector GitHub autenticado, actualización sin force con head esperado, main local sincronizado. Vercel success: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/3AmKtgfKK8nVFFf9Z7ARV1Efkmuo . Dominio https://pasecentral.app . Sin migración ni cambios de negocio.

Smoke público39/39 aprobado: seis controles de filtros y búsqueda previa presentes en el bundle servido, funciones previas de cortesías/selección/administración conservadas, entorno production sin filas privadas, rutas sensibles requieren sesión/no-store, cámara/QZ preservados, móvil/escritorio sin erroresJS. Evidencia local `.local/order-filters-production-smoke.json`, script `.local/smoke-order-filters-public.mjs`. No se inició sesión de operador real ni se modificaron ventas, pagos, boletas o entregas; flujo autenticado de filtros verificado localmente con fixtures. CI remoto47941717376 todavía en progreso al consultarlo, no declarado aprobado. Notas posteriores conservadas localmente sin disparar un segundo despliegue documental.

Recargar la página y abrir Ventas y entradas global o del evento: combinar canal/estado y fechas, cambiar orden temporal y usar Limpiar filtros. La búsqueda por texto mantiene exactamente su comportamiento anterior; no se incorporó la ampliación por número de pago.
