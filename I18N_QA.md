# ConvertMyFilePro — QA bilingüe ES/EN (antes de producción)

**No fusionar esta rama ni desplegar producción hasta completar ambas columnas de comprobación.** Las URL públicas actuales no llevan prefijo `/es` ni `/en`; el idioma se selecciona en la cabecera y persiste mediante `i18nextLng` en el navegador.

## Pruebas automáticas desde VS Code

```powershell
git fetch origin
git switch fix/i18n-es-en-audit-20261216
npm ci
npm run test:i18n
npm run build
npm run dev
```

El workflow **i18n and production build (no deploy)** repite `npm ci`, `npm run test:i18n` y `npm run build` al abrir/actualizar la PR.

## Navegación y persistencia

- [ ] Cambiar a **English** desde el selector y entrar a `/wav-to-mp3`, `/tools/audio`, `/pro` y `/pdf-studio/edit`: todas las etiquetas visibles permanecen en inglés.
- [ ] Recargar con F5; cerrar/abrir pestaña; abrir directamente `/wav-to-mp3` y `/blog`: sigue en inglés.
- [ ] Repetir con **Español**, incluidas ventanas de error y resultados.
- [ ] Abrir en una sesión nueva sin preferencia: respeta idioma del navegador, con inglés como respaldo.
- [ ] Revisar `<html lang>`, `<title>`, `meta[name=description]` y enlaces canonical en cada idioma. El canonical debe seguir apuntando a la ruta existente, sin crear `/es` ni `/en`.
- [ ] En un artículo del blog, cambiar mediante «También disponible en / Also available in» y comprobar que el contenido cambia sin alterar la ruta.

## Matriz de herramientas

En cada fila, comprobar en **ES** y **EN**: título, descripción, opciones, carga de archivo, botones, progreso/error, descarga, reproducción o vista previa y nombre/formato de salida.

| Herramienta / ruta | ES | EN |
|---|---|---|
| JPG → PNG `/jpg-to-png` | [ ] | [ ] |
| PNG → JPG `/png-to-jpg` | [ ] | [ ] |
| AVIF → JPG `/avif-to-jpg` | [ ] | [ ] |
| AVIF → PNG `/avif-to-png` | [ ] | [ ] |
| WebP → PNG `/webp-to-png` | [ ] | [ ] |
| Redimensionar imagen `/resize-image` | [ ] | [ ] |
| Comprimir imagen `/compress-image` | [ ] | [ ] |
| Unir PDF `/merge-pdf` | [ ] | [ ] |
| Dividir PDF `/split-pdf` | [ ] | [ ] |
| JPG → PDF `/jpg-to-pdf` | [ ] | [ ] |
| PDF Studio `/pdf-studio` | [ ] | [ ] |
| PDF Studio Edit `/pdf-studio/edit` | [ ] | [ ] |
| DOCX → PDF `/docx-to-pdf` | [ ] | [ ] |
| XLSX → PDF `/xlsx-to-pdf` | [ ] | [ ] |
| TXT/HTML → PDF `/txt-to-pdf` | [ ] | [ ] |
| WAV → MP3 `/wav-to-mp3` (128 y 192 kbps) | [ ] | [ ] |
| FLAC → MP3 `/flac-to-mp3` | [ ] | [ ] |
| OGG → MP3 `/ogg-to-mp3` | [ ] | [ ] |
| WAV → FLAC `/wav-to-flac` **(incidencia funcional, ver abajo)** | [ ] | [ ] |
| Comprimir vídeo `/compress-video-whatsapp` | [ ] | [ ] |
| OCR `/ocr` (copia, idioma OCR, límite gratuito) | [ ] | [ ] |
| SRT → VTT `/srt-to-vtt` | [ ] | [ ] |
| VTT → SRT `/vtt-to-srt` | [ ] | [ ] |
| TXT → SRT `/txt-to-srt` | [ ] | [ ] |
| SEO long-tail `/convert/webp-to-jpg`, `/convert/heic-to-jpg`, `/convert/compress-pdf` | [ ] | [ ] |
| Categorías /tools/{images,pdf,documents,audio,video}, blog, legales y planes | [ ] | [ ] |

## Pruebas transversales

- [ ] En la zona de carga se traduce «Archivo seleccionado / File selected» y los errores de tipo/tamaño.
- [ ] En resultados se traducen vistas previas de audio/vídeo/PDF, descargar y ZIP; los archivos siguen siendo reproducibles.
- [ ] En PDF Studio, error de apertura, pestañas, herramientas, reemplazo de texto, deshacer y descarga mantienen el idioma.
- [ ] Free/PRO y los mensajes de los límites siguen siendo precisos (vídeos Free hasta 50 MB; nada de procesamiento «prioritario» anunciado).
- [ ] La integración Stripe y la carga/ocultación de publicidad no se han modificado en esta rama.
- [ ] Sin errores nuevos en consola ni peticiones de archivos a servidores externos por cambios de traducción.

## Límites / hallazgos fuera de este alcance

- **WAV→FLAC**: la implementación actual usa `convertAudioToWav` y `outputFormat="wav"`, aunque la herramienta se anuncia como WAV→FLAC. **No se ha cambiado el codificador**; revisar en una tarea funcional separada antes de declarar «todas las herramientas verificadas».
- **Transcripción de audio mediante Whisper**: no hay ruta dedicada identificada en `src/App.tsx` de `main`; no se ha inventado ni creado esta función.
- Los textos dentro de PDFs, audios, documentos y artículos existentes son contenido de usuario, **no deben traducirse automáticamente** al cambiar la interfaz.
- Los detalles de errores generados por terceros pueden seguir apareciendo en inglés; documentar cada caso reproducible antes de ampliar el mapeo.

## Criterio de aceptación

La PR solo puede fusionarse tras CI en verde, revisión visual ES/EN de rutas, prueba de conversión y descarga de formatos representativos, y ausencia de regresiones de Stripe, Cloudflare y PDF Studio. Sin pruebas completas, conservar como rama de revisión.
