# Identidad de Pase Central — propuestas del 30 de noviembre de 2026

**Selección posterior del propietario:** B / Pulso, con el nombre **Pase Central** (P y C en mayúscula). Sustituye la recomendación inicial de A; no se usa el nombre completo en minúsculas en la opción elegida. Vista actual: `docs/design/brand-2026-11-30/02-pulso-titlecase.png` y `.svg`; logo horizontal actualizado en `02-pulso-logo.svg`. Integración en la aplicación y publicación aún pendientes.

## Solicitud y diagnóstico

El propietario muestra el globo genérico de la pestaña y el logotipo de la barra lateral; solicita un icono atractivo y una identidad menos genérica/más estilizada, con propuestas para elegir dirección.

El checkout revisado no tiene favicon.ico, icon.svg/png ni apple-icon en src/app, y el metadata de src/app/layout.tsx no declara icons. El logo visible usa el componente Ticket de lucide-react en src/components/app.tsx, dentro de .brand-icon (estilos en src/app/globals.css). Por eso la identidad actual es un pictograma genérico de librería y no existe un icono de marca para la pestaña. HTML público de /login comprobado: 200 y sin link de icono.

## Propuestas entregadas

Carpeta `docs/design/brand-2026-11-30/`:

- **A / Portal** (`01-portal-*`): P geométrica de curvas amplias y apertura inferior como entrada. Dirección recomendada por continuidad con verde/lima, claridad y posibilidad de usar el símbolo solo.
- **B / Pulso** (`02-pulso-*`): P angular inclinada, con flecha en el vacío interior. Dirección más energética para eventos/noches.
- **C / Sello** (`03-sello-*`): emblema circular abierto y tipografía con serif. Dirección más editorial y sobria.

Comparativa: `brand-concepts.png` y `brand-concepts.svg`. Cada opción incluye símbolo SVG, logo horizontal SVG, icono SVG y PNG a 16, 32 y 180 px. Son conceptos iniciales; B fue elegido posteriormente y refinado con el nombre Pase Central. No es una afirmación de exclusividad registral.

Todos los SVG usan trazados, sin fuentes externas o scripts, y escalan sin perder definición. Se reutilizan verde #122c28 y lima #d9f386 de la identidad actual; crema de presentación #f4f3eb. Wordmarks A/B parten de Noto Sans Bold incluida en assets/fonts y convertida a curvas; C parte de Georgia Bold instalada en Windows y también convertida a curvas. No se incorpora ni redistribuye el archivo de esa fuente.

## Generación y revisión

Generador de trabajo: `.local/create-brand-concepts.mjs`; ejecutar `node .local/create-brand-concepts.mjs` desde la raíz. Usa las dependencias ya existentes opentype.js para trazados y sharp para rasterizar. La regeneración de C requiere C:/Windows/Fonts/georgiab.ttf; los SVG/PNG exportados ya son portables y no requieren esa fuente.

Se inspeccionó visualmente la lámina completa: símbolos, versión de navegador, pequeños tamaños, logotipos horizontales, textos y alineación sin cortes. No se ejecutó suite de aplicación porque esta entrega solo crea propuestas gráficas/documentación y no modifica código activo, configuración o dependencias. Sin commit ni despliegue de estas propuestas.

## Integración de la dirección elegida

Implementar símbolo/wordmark compartido para sidebar y carga inicial; mantener Ticket como icono funcional donde corresponda. Preparar favicon.ico con tamaños pequeños, src/app/icon.svg y src/app/apple-icon.png. Convenciones contrastadas con la guía de la versión instalada `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/01-metadata/app-icons.md`.

Verificar links de metadata, HTTP/MIME de imágenes, lectura a 16/32 px, fondos claro/oscuro, sidebar móvil/escritorio y caché del navegador. No confundir el icono de pestaña con la imagen social de cada evento. La integración y publicación siguen pendientes; las autorizaciones de la entrega previa correspondían a código existente antes de esta nueva solicitud de marca.

## Refinamiento elegido: B con P y C mayúsculas

El propietario elige B y pide «doble mayúscula»; se interpreta como **Pase Central**, con las iniciales de ambas palabras en mayúscula. Se actualizan el wordmark horizontal, la opción B de la comparativa y una nueva lámina dedicada (1200 × 620 px) con versión oscura, clara y pestaña. Símbolo y paleta conservados. Generación mediante el mismo script `.local/create-brand-concepts.mjs`, con opentype.js/sharp existentes; exportación y revisión visual realizadas, sin cortes. Es una revisión de los archivos gráficos, sin cambios de aplicación, dependencias o producción y sin suite de aplicación por ese alcance.
