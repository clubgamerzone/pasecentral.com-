# Terminal nativa para Honeywell EDA51

Primera APK de desarrollo, 26 de noviembre de 2026. Código en `android/terminal/`. No es un WebView: usa vistas Android y llamadas JSON al mismo servidor que la web.

## Lo implementado

- Inicio de sesión con la cuenta existente; menús Taquilla y Entrada según permisos del servidor. Un administrador con ambos permisos ve ambos puestos.
- Taquilla: venta/activación de preimpresas con efectivo o transferencia verificada. Conserva precio, QR y consecutivo. Apertura de caja por evento con fondo inicial.
- Entrada: identificación de evento por QR, aceptación/rechazo con resultado grande y vibración; marca usada únicamente por la transacción del servidor.
- Lectura como teclado, sin dependencia del SDK Honeywell: Enter envía inmediatamente; un token completo dispara lectura tras 120 ms sin escritura. Campo recupera foco y no abre teclado virtual durante el escaneo.
- Un comando por venta/ingreso; no descarga de nuevo el estado general después de cada lectura. El estado inicial se obtiene al entrar.
- Bloqueo de doble envío en curso y clave idempotente conservada para reintentar el mismo QR tras error. No reintenta ni acepta ingresos offline. Con transferencia se borra la referencia/verificación después de cada venta.
- Resultado muestra duración de la solicitud completa en milisegundos. Ese tiempo incluye red y servidor; no demuestra por sí solo latencia de decodificación del lector.

La emisión de entradas nuevas, impresión, administración, reportes y demás funciones completas siguen en la web. Esta primera versión nativa cubre los puestos rápidos de activación e ingreso; no sustituye todavía toda la plataforma.

## Entorno y seguridad

Esta APK se llama **Pase Central DEV**, paquete `app.pasecentral.terminal`, minSdk27/Android8.1, targetSdk35. La versión 0.1.0 fue instalada; la corrección 0.1.1 fue compilada y firmada pero su actualización por ADB quedó bloqueada por revisión automática de herramientas. El propietario pidió priorizar la web y pausar la APK antes de reintentar instalación/ensayo. Apunta exclusivamente a `http://192.168.1.15:3000`, staging con sandbox. PC encendido/servidor activo y misma red requeridos.

El manifiesto deniega copias de seguridad. El permiso de HTTP se limita al host LAN de desarrollo mediante configuración de red generada en compilación. No incluye llaves de Supabase/Wompi ni claves privilegiadas. Contraseña y cookies de sesión solo permanecen en memoria, no en archivos, registros ni preferencias. Cerrar completamente el proceso obliga a entrar nuevamente. Cerrar sesión elimina las cookies locales incluso si el servidor falla.

La selección local de puesto no concede permisos: cada comando autentica y autoriza de nuevo en servidor. No hay excepción de permisos ni de CSRF para Android; se envía el Origin del servidor configurado y la sesión normal. El servidor conserva límite de solicitudes por operador y todas las transacciones/auditorías existentes.

No distribuir esta firma ni URL como aplicación comercial. La versión de producción requiere definir paquete/nombre finales, HTTPS del dominio público, firma de publicación propia y estable fuera del repositorio, actualización versionada y ensayo físico. No se conectó esta APK a producción ni se publicaron cambios web por instalarla.

## Compilación reproducible

Requisitos usados: Windows/PowerShell, JDK21 con `javac --release 8`, Android SDK Platform35 y Build Tools35.0.0. Se usan herramientas oficiales directamente; no requiere Gradle, Android Studio, dependencias Java descargadas ni servicios externos de compilación.

Desde la raíz:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File android/terminal/build.ps1
```

`build.ps1` genera recursos/configuración en `.local/android-terminal/`, compila con javac y D8, empaqueta con aapt, alinea con zipalign, firma con una llave exclusivamente de desarrollo y verifica con apksigner. Salida privada: `.local/android-terminal/pasecentral-terminal-dev.apk`. La llave de desarrollo y artefactos quedan ignorados por Git; no es una llave comercial. El script rechaza otra URL para evitar un corte accidental de entorno.

La secuencia de alineación/firma sigue las [herramientas de Android](https://developer.android.com/build/building-cmdline). La firma se verifica mediante [apksigner](https://developer.android.com/tools/apksigner). El lector tipo teclado se configura en el dispositivo; referencia del equipo: [manual oficial EDA51](https://prod-edam.honeywell.com/content/dam/honeywell-edam/sps/ppr/en-us/public/products/mobile-computers/handheld-computers/eda51/documents/sps-ppr-eda51-a-en-ug.pdf?download=false).

## Instalar y abrir

Activar Depuración USB y aceptar autorización en el Honeywell. ADB está en `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.

```powershell
adb devices -l
adb install -r .local/android-terminal/pasecentral-terminal-dev.apk
adb shell am start -n app.pasecentral.terminal/.MainActivity
```

Si ADB no está en PATH, ejecutar su ruta absoluta. Reinstalar puede detener la sesión que estaba en memoria. No ingresar contraseñas mediante scripts: el propietario inicia sesión manualmente en el dispositivo.

## Verificación real y límites

- ADB identificó EDA51 con Android8.1/API27 conectado y autorizado.
- Compilación Java/DEX y firma APK v2/v3 verificadas; instalación ADB `Success`, actividad abierta y paquete/versiones observados.
- El propietario confirmó inicio de sesión y aparición de ambos puestos.
- El propietario leyó un QR y confirmó **INGRESO PERMITIDO**, estimando aproximadamente dos segundos. Es una observación inicial, no un benchmark de carga ni prueba de ser más rápida que Chrome.
- Lectura de auditoría staging mediante `.local/verify-native-terminal.ts`: una aceptación, un rechazo por ya utilizada y uno por preimpresa sin activar en la etiqueta de la APK, sin exponer credenciales.
- El propietario reportó error genérico al probar Taquilla. Diagnóstico privado de servidor pudo abrir caja y activar una preimpresa dentro de una transacción revertida, sin persistir esa venta; no reproduce todavía el fallo HTTP observado. Se agregó diagnóstico de marcos de pila sin mensajes/SQL/QR a `src/lib/http.ts` para localizar una repetición, y se reinició dev conservando logs anteriores.
- La revisión 0.1.1 oculta el botón de caja cuando ya hay una caja propia abierta, ofrece solo eventos con caja cerrada, actualiza su estado local tras apertura y vuelve a ofrecer abrir si una lectura de otro evento informa falta de caja. El servidor hace idempotente la apertura sin cambiar el fondo de una caja existente. Falta instalar/ensayar esta revisión tras estabilizar la web; no dar por resuelto el error original por este ajuste de interfaz.

La primera versión usa etiqueta de dispositivo `PaseCentral-Android`; para operación con varios lectores falta una configuración individual de dispositivo/puerta. No promete impresión directa, Bluetooth, offline ni integración de Intents propietarios aún no ensayados.
