# NoteFlip — Especificación Técnica (Pre-Alpha)

## 1. Visión del producto
NoteFlip es una PWA 100 % local y offline diseñada para estudiantes y profesionales que toman apuntes en iPad (Goodnotes, Notability, Apple Notes). Convierte capturas de gráficos académicos, diagramas y fotos de papel/pizarra en PNGs transparentes con colores adaptados a hoja oscura o hoja clara en menos de 3 segundos.

## 2. Stack técnico obligatorio
- **Build & lenguaje:** Vite + React + TypeScript (modo `strict: true`).
- **Estilos:** Tailwind CSS.
- **PWA:** `vite-plugin-pwa` (soporte offline completo, instalable en Safari iPadOS/iOS).
- **Tests:** Vitest (obligatorio para el motor matemático en `src/core/`).
- **Cero backend y cero librerías pesadas de procesado de imagen** (nada de OpenCV.js ni dependencias externas para manipular píxeles).

## 3. Arquitectura estricta (desacoplada para futuro port a iOS con Capacitor)
Mantener separación total en tres capas dentro de `src/`:

### A. `src/core/` (Matemática pura — 0 dependencias del DOM, Canvas, Window ni React)
- Toda la lógica opera sobre buffers crudos: `(src: Uint8ClampedArray, width: number, height: number, options: ProcessOptions) => Uint8ClampedArray`.
- Nunca mutar el buffer de entrada `src`; devolver siempre un nuevo `Uint8ClampedArray`.
- Módulos esperados:
  - `types.ts`: `PresetMode` (`'digital' | 'photo' | 'monochrome'`), `TargetTheme` (`'dark' | 'light'`), `ProcessOptions` (`preset`, `targetTheme`, `threshold` [0..1], `contrast` [0..1]).
  - `color.ts`: conversiones puras `rgbToHsl`, `hslToRgb` y cálculo de luminancia perceptual.
  - `integralImage.ts`: tabla de áreas sumadas (Summed-Area Table) en O(W * H) para estimación rápida de iluminación local sin bucles cuadráticos.
  - `processor.ts`: implementación de los 3 presets:
    1. **`digital` (PDF / Captura limpia):** Calcula cercanía al blanco para generar un canal alfa suave (anti-aliasing que conserve ejes finos, subíndices y texto pequeño sin halos). Si `targetTheme === 'dark'`, realiza inversión preservando el tono (*Hue-Preserving Invert*: invierte solo luminosidad `L -> 1 - L` en HSL manteniendo `H` intacto y ajustando suavemente `S` para que rojos, azules y verdes destaquen sobre fondo oscuro).
    2. **`photo` (Foto de papel / pizarra con sombras):** Usa `integralImage.ts` para estimar el fondo local en una ventana proporcional a la imagen, normaliza la iluminación (`pixel / localBackground`) para eliminar sombras y degradados, y aplica extracción de fondo transparente + inversión HSL si `targetTheme === 'dark'`.
    3. **`monochrome` (Tinta pura):** Normaliza iluminación, extrae la densidad de tinta como canal alfa y rellena el RGB con blanco puro (`#FFFFFF`) si `targetTheme === 'dark'` o negro puro (`#000000`) si `targetTheme === 'light'`.

### B. `src/platform/` (Adaptador de sistema operativo)
- `types.ts`: interfaz `PlatformAdapter` con:
  - `readImageFromClipboard(): Promise<Blob | null>`
  - `copyPngToClipboard(pngBlobPromise: Promise<Blob>): Promise<void>`
  - `downloadPng(blob: Blob, filename: string): void`
- `webAdapter.ts`: implementación con Web APIs.
  - **Regla crítica de Safari iPadOS/iOS:** `copyPngToClipboard` debe pasar la `Promise<Blob>` directamente a `new ClipboardItem({ 'image/png': pngBlobPromise })` dentro del mismo *call stack* síncrono del evento de clic del usuario, sin hacer `await` antes de invocar `navigator.clipboard.write(...)`, para evitar `NotAllowedError`.

### C. `src/ui/` (Interfaz táctil iPad-first)
- Pantalla única sin registros ni menús profundos, diseñada para pantalla dividida y uso con dedo o Apple Pencil.
- **Entrada:** Botón principal "Pegar imagen", soporte global de `Ctrl/Cmd+V`, arrastrar y soltar (*Drag & Drop*) y selector de archivo/foto.
- **Vista previa realista:** Lienzo central con selector rápido de fondo simulado:
  - Papel oscuro punteado (por defecto, estilo Goodnotes `#121214`).
  - Papel oscuro cuadriculado.
  - Papel blanco liso.
  - Damero clásico de transparencia.
- **Controles:**
  - Selector de destino: `Hoja Oscura` / `Hoja Clara`.
  - 3 píldoras de preset: `PDF / Digital`, `Foto / Sombras`, `Tinta Pura`.
  - 2 sliders compactos: `Umbral de fondo` y `Contraste de trazo`.
  - Botón "Mantener pulsado para ver original" (comparador rápido).
  - CTA principal grande: `Copiar PNG` (con feedback visual claro "Copiado") + botón secundario `Descargar`.
- **Rendimiento:** Mientras el usuario mueve sliders, renderizar vista previa en un buffer redimensionado (máx. 1400 px en el lado mayor) con debounce ligero para mantener fluidez a 60 fps. Al copiar o descargar, procesar a resolución completa (límite seguro de 3000 px en el lado mayor para no agotar memoria en Safari móvil).
- **Acabado táctil iOS/iPadOS:** `viewport-fit=cover`, respetar `env(safe-area-inset-*)`, desactivar selección accidental de texto y evitar rebote de scroll innecesario.

## 4. Fuera de alcance en esta Pre-Alpha (NO implementar todavía)
- Recorte integrado (crop).
- Integración de IA para redibujar pizarras (SVG).
- Cuentas de usuario, analíticas, paywall o Capacitor.
*(Dejar la arquitectura limpia y extensible para añadirlos en v1.0 / v1.1 / v2.0).*

## 5. Reglas obligatorias para los agentes de programación
1. Trabajar estrictamente hito por hito. Nunca implementar varios hitos a la vez sin aprobación explícita.
2. Antes de editar archivos en cada hito, presentar un plan breve con los archivos a crear/modificar.
3. No introducir librerías externas no aprobadas en este documento.
4. Ejecutar `npm run build` y `npm test` (cuando existan tests) al final de cada hito y confirmar cero errores de TypeScript.
5. Mantener `src/core/` libre de cualquier API del navegador (debe poder ejecutarse en Node puro con Vitest).
6. Al finalizar cada hito, mostrar un resumen corto de lo cambiado y el comando exacto para verificarlo localmente, y detenerse a esperar instrucciones.

## 6. Hitos de la Pre-Alpha
- **Hito 1 — Base del proyecto y PWA:** Inicializar Vite + React + TypeScript + Tailwind + `vite-plugin-pwa` + Vitest + estructura de carpetas (`src/core`, `src/platform`, `src/ui`) + manifest e icono SVG placeholder.
- **Hito 2 — Motor de imagen puro (`src/core/`) y tests:** Implementar `color.ts`, `integralImage.ts`, `processor.ts` con los 3 presets y batería de tests unitarios en Vitest verificando transparencia, conservación de tono HSL, normalización de sombras y pureza del buffer.
- **Hito 3 — Adaptador web (`src/platform/`) y Canvas bridge:** Implementar `webAdapter.ts` (con la regla de `Promise<Blob>` para Safari) y la utilidad de carga/redimensionado/exportación PNG sobre Canvas.
- **Hito 4 — Interfaz iPad-first (`src/ui/`) e integración completa:** Montar la pantalla única de trabajo con los 4 fondos de papel simulado, presets, sliders fluidos, comparador y feedback de copiado. Verificar `npm run build` y `npm test`.