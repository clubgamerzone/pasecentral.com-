# Logo Pulso, iconos y Quiénes somos — 30 de noviembre de 2026

## Alcance autorizado

El propietario eligió el concepto B / Pulso con **Pase Central** (P y C mayúsculas) y autorizó crear y publicar las actualizaciones. También pidió una sección extensa de Quiénes somos al pie, con ClubGamerZone como empresa principal y Pase Central como su producto para tiquetes físicos/digitales, eventos y accesos, incluidos escenarios de parqueaderos.

Se implementa una página pública completa `/quienes-somos`, accesible desde el pie de la aplicación. El pie incluye identificación del producto y empresa, preguntas frecuentes, información para organizadores, contacto, condiciones y privacidad. Se reutiliza en páginas públicas informativas. La página institucional se renderiza en servidor y su contenido/FAQ nativa se puede consultar sin JavaScript ni una cuenta.

## Dónde cambiar cada cosa

- `src/lib/brand.ts`: nombre, path vectorial del símbolo B, paleta y datos públicos de ClubGamerZone. Correo, teléfono, web, ciudad y año de fundación se mantienen aquí para evitar divergencias entre páginas.
- `src/components/brand.tsx`: símbolo y nombre compartidos con iniciales mayúsculas y Vive el momento. Sustituye el pictograma Ticket en sidebar y carga inicial; los iconos funcionales de boletas se conservan.
- `src/app/layout.tsx`: nombre de aplicación, título general y Noto Sans Bold local para el wordmark (no cambia la tipografía general del producto ni hace solicitudes a Google Fonts).
- `src/app/brand-about.css`: marca, pie y página institucional; responsive 320/390/768/1440 px. Footer `no-print` y ajuste de impresión para que el layout flex no añada páginas a las boletas.
- `src/components/site-footer.tsx`: pie visible en aplicación, login, página institucional y páginas de condiciones/privacidad.
- `src/components/public-shell.tsx`: cabecera y pie compartidos para páginas públicas informativas.
- `src/app/quienes-somos/page.tsx`: contenido, categorías de uso, recorrido de compra, responsabilidades, doce preguntas frecuentes y contacto. Metadata/imagen social específica de la página; no reemplaza el afiche social de cada evento.
- `src/app/privacy/page.tsx` y `src/app/terms/page.tsx`: presentación con nueva marca y sustitución de fallbacks que decían Entorno de desarrollo, observados también en producción. Se preservan `PRIVACY_TEXT` y `PURCHASE_TERMS` cuando existan; los nuevos fallbacks explican funcionamiento y contacto, sin prometer una política definitiva o crear derechos/restricciones de devolución inventados.
- `scripts/generate-brand-assets.ts`: genera imágenes a partir del path compartido y Noto Sans Bold ya incluida. No usa imágenes remotas, servicios externos ni credenciales.

## Archivos de marca y regeneración

```powershell
npx tsx scripts/generate-brand-assets.ts
```

Dependencias existentes: `sharp` para PNG y `opentype.js` para convertir letras a curvas. Ninguna dependencia nueva.

Salidas de producción:

- `src/app/favicon.ico`: imágenes PNG encapsuladas en ICO a 16, 32 y 48 px.
- `src/app/icon.svg`: símbolo oscuro sobre fondo lima redondeado; metadata automática de Next.
- `src/app/apple-icon.png`: 180×180, fondo sólido para que el sistema aplique su máscara.
- `public/brand/pase-central-symbol.svg`, `pase-central-logo-dark.svg`, `pase-central-logo-light.svg`: versiones vectoriales portables, texto convertido a curvas.
- `public/brand/pase-central-social.png`: 1200×630, Pase Central y crédito de ClubGamerZone.

Las propuestas y la elección original quedan en `docs/BRAND_EXPLORATION_2026-11-30.md` y `docs/design/brand-2026-11-30/`. La fuente C/Georgia de propuestas no se usa en producción ni en el generador definitivo.

## Contenido y fuentes

La pertenencia de Pase Central a ClubGamerZone y el alcance comercial proceden de la instrucción expresa del propietario. Los datos corporativos públicos se contrastaron el 2026-11-30 con [ClubGamerZone](https://clubgamerzone.com/), leyendo la página actual renderizada: estudio de software/productos digitales, fundación en 2016, Barranquilla, correo admin@clubgamerzone.com y teléfono +57 305 483 9092. No se reutilizaron teléfonos antiguos de páginas de archivo. No se enviaron consultas ni mensajes.

La descripción distingue empresa desarrolladora, plataforma y organizador de cada actividad. No inventa NIT, razón social registrada, certificaciones, contratos, cantidad de clientes, operaciones procesadas, disponibilidad garantizada o atención 24/7. No promete seguridad absoluta, devoluciones automáticas o ingreso offline. Parqueaderos se presentan como escenarios de pases/accesos con alcance por acordar; no se publica un módulo nuevo de cobro por tiempo, placas o barreras.

La retirada de textos de desarrollo es una mejora de información operativa. No sustituye definir con el propietario los datos jurídicos/fiscales, domicilio legal, retención, procedimientos y políticas específicas que correspondan a la empresa y a cada organizador. Se contrastó como referencia la [explicación de la SIC sobre políticas y avisos](https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/concepto/politicas-de-tratamiento-de-datos-personales); no se afirma aprobación legal ni cumplimiento integral por publicar estos textos.

## Validación y despliegue

Guías de la versión Next instalada leídas antes de implementar: layouts/pages, fuentes locales y `app-icons.md` en `node_modules/next/dist/docs/`. App Router usa archivos de iconos convencionales; `/quienes-somos` es una página pública independiente del grupo que carga datos privados.

Prueba nueva `tests/e2e/brand-about.spec.ts`: contenido/FAQ sin JavaScript, navegación a condiciones/privacidad, contacto, ausencia de fallbacks de desarrollo, ICO real con tres tamaños, SVG/PNG con MIME/dimensiones correctos, links de metadata, navegación desde el footer, ancho a cuatro resoluciones y exclusión del pie al imprimir.

Se revisaron capturas de hero y footer a 1440/390 px e imagen social. Los resultados finales de suite/build/publicación se anotan en PROGRESS y al pie de este documento. No hay SQL, secretos, proveedor nuevo, cambios de roles, cobros, entradas ni envío de correos de prueba. Los botones de contacto solo abren el canal para que la persona decida comunicarse.

Trabajo aislado en `.local/worktrees/brand-about-production`, rama `codex/brand-about-production-20261130`, base productiva `d67c7c0bd038b3e446b5d753c3cb2e4a62056177`. No ejecutar un build simultáneamente con Playwright/Next dev del mismo directorio. Producción requiere comprobación posterior de iconos, página, footer, enlaces, caché y APIs privadas; nunca dar por verificada una compra real por esta revisión visual.

### Resultados locales finales

241/241 unitarias (30 archivos), lint y tipos aprobados; 49/49 Playwright en la repetición completa final (4,6 minutos). Se corrigió un efecto de margin:auto al convertir workspace en columna flex para el footer: `.workspace > .content` conserva `width:100%` y `min-width:0`, y workspace tiene min-width:0. Sin estas reglas algunas tablas ampliaban la pantalla móvil; analítica, mantenimiento, equipo, compra y UI general pasan con la corrección. La prueba específica de acordeón se ajustó para interpretar el atributo booleano open vacío correctamente, manteniendo apertura/cierre nativos.

Capturas revisadas de hero/footer 390/1440 y tarjeta social; controles de ancho adicionales 320/768. Impresión excluye el footer y conserva layout de boletas. Aviso opcional lna de QZ en webpack de Windows y solicitudes canceladas en dev no se consideran impresión física probada. Compilación final y publicación se registran al completarse; no se construye mientras corra Next dev del mismo worktree.

Compilación final `next build --webpack` completada correctamente tras la corrección responsive; rutas públicas e iconos generados. Sin variables ni migraciones nuevas. Publicación autorizada a main, seguida de verificación del dominio y CI para el SHA exacto.

### Publicación iniciada

Entrega enviada por el conector autenticado de GitHub porque Git Credential Manager local solicitó renovar sesión. El árbol remoto `e9198e25321421a51da79c8c659eed49504a3da2` coincide exactamente con el árbol probado del commit local `0b8474b172a4fbdc8b56362e9e281cb2d25add8d`; commit publicado `250b10e153bcbb042b800c77a6ec4e828ad853f2`, padre productivo `d67c7c0bd038b3e446b5d753c3cb2e4a62056177`. Main local se actualizó por fast-forward. Se preservaron propuestas/notas originales en stash `Preserved brand proposals and release notes integrated in 250b10e`; no aplicar sobre main porque ya están integradas. No se tocaron archivos privados ignorados.

CI main: run 46490929001. Vercel: https://vercel.com/jds-projects-5cb9c772/pasecentral-demo/5kGNm2b87TKQbCCebfx9391U1jdK . Comprobaciones remotas en curso; resultados se registran abajo al completarse.

### Verificación del dominio productivo

Vercel confirmó success para `250b10e153bcbb042b800c77a6ec4e828ad853f2`. Smoke público en https://pasecentral.app: **36/36 comprobaciones aprobadas**. Incluye /quienes-somos (200), título/canonical/OG, identidad de ClubGamerZone, alcance parqueaderos, 12 FAQ, contacto, iconos ICO/SVG/Apple/social reales y metadata, anchos1440/390/320, condiciones/privacidad sin textos de desarrollo, marca y footer del evento, navegación pública y APIs privadas401/estado anónimo sin información privada. Sin errores de navegador; cero cambios financieros, pagos intentados o mensajes enviados.

Evidencia privada: `.local/brand-about-production-smoke.json`, script `.local/smoke-brand-about-production.mjs`, capturas `.local/about-production-hero-{1440,390}.png` y footer equivalentes. Revisadas visualmente las capturas productivas móvil/escritorio. CI remoto adicional sigue en curso; ver resultado final abajo. Estas notas posteriores quedan locales para continuidad sin otro despliegue puramente documental; la entrega publicada sí contiene el código y documentación preparada.

### Cierre de verificación

GitHub Actions main run **46490929001**, job **142103000467**: completed/success confirmado para el commit publicado. Pasan lint, tipos, unitarias, build y E2E en Linux, además de la validación local 241/241 unitarias y49/49 E2E. Dominio productivo36/36. Código publicado y main local alineados en250b10e153bcbb042b800c77a6ec4e828ad853f2; sin trabajo de aplicación pendiente de esta entrega. Solamente estas notas posteriores quedan locales para continuidad. Compra real, impresora/EDA51 y revisión jurídica integral no se ejecutaron ni se declaran aprobadas por esta entrega de marca e información.
