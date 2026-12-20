# Revisión editorial del blog para AdSense y vídeos de YouTube
Fecha de edición: 20/12/2026. **No es una garantía de aprobación de AdSense.**

## Qué estaba mal

Los diez artículos existentes tenían una media de ~106 palabras en español, pero marcaban entre 6 y 9 minutos de lectura. Se detectaron afirmaciones incorrectas, por ejemplo:

- WAV→MP3 respondía «No» a «¿Es seguro?» mientras explicaba que era una conversión local.
- Vídeo publicitaba archivos de 300 MB y salida menor de 16 MB garantizada; la herramienta actual limita la entrada a 50 MB y ofrece objetivos de 15/25/50 MB sin garantía de salida exacta.
- DOCX→PDF prometía preservar el diseño completo, aunque el motor actual extrae texto plano.
- XLSX→PDF afirmaba preservar gráficos y formato, pero el motor exporta los datos de las hojas a texto.
- OCR presumía precisiones del 98–99 % sin mediciones verificadas y hablaba de 20 MB cuando esta interfaz admite 10 MB.
- JPG→PDF anunciaba orientación y márgenes configurables inexistentes en la herramienta.
- Unir PDF y dividir PDF anunciaban reordenar por arrastre u opciones pares/impares que el componente actual no ofrece.
- Las descripciones de compresión de imagen prometían porcentajes fijos y calidad idéntica no demostrados.

## Trabajo realizado

- [x] Reescritos los 10 artículos en español e inglés (20 versiones), conservando las URLs, las ilustraciones y las fechas originales de publicación.
- [x] Fecha real de última edición: 20/12/2026, visible al lector y en BlogPosting JSON-LD.
- [x] Sitemap actualizado para incluir las 10 URLs de artículos, en vez de solo tres.
- [x] Tiempos de lectura recalculados a partir del contenido.
- [x] Instrucciones y ejemplos adecuados a cada herramienta, límites reales, problemas habituales, advertencias y enlaces internos a páginas que existen.
- [x] Tablas comparativas convertidas en HTML semántico adaptable a pantallas pequeñas (el renderizador original no incorporaba soporte para tablas GFM).
- [x] Preparado campo opcional `youtubeVideoId` para incorporar vídeos reales a cada artículo **solo cuando estén publicados**. Se enlaza a YouTube sin cargar un reproductor ni cookies de terceros antes del clic.
- [x] Prueba de regresión `npm run test:blog`: ES/EN completos, enlaces internos, fechas, metadatos, extensión y tiempo de lectura.
- [ ] Capturas y demostraciones de primera mano: pendientes de que el propietario grabe y apruebe los vídeos.
- [ ] Revisión visual real móvil/escritorio y revisión editorial del propietario de los ejemplos.
- [ ] Valorar sitemap y páginas SEO repetitivas después de publicar estas mejoras; son una auditoría separada.

## Orden de los artículos

| Artículo | Aspecto que se ha corregido | Enlace |
|---|---|---|
| WAV a MP3 | Audio con pérdida, 128/192 kbps y tamaño orientativo | /blog/convertir-wav-a-mp3-navegador |
| Compresión de vídeo | 50 MB de entrada, objetivos 15/25/50 MB y resultados no garantizados | /blog/comprimir-video-para-whatsapp-sin-perder-calidad |
| DOCX a PDF | Extracción de texto, no reproducción del formato de Word | /blog/convertir-word-docx-a-pdf-sin-word |
| XLSX a PDF | Texto tabulado, no gráficos/tablas de Excel idénticos | /blog/convertir-excel-xlsx-a-pdf-tablas-perfectas |
| PNG vs JPG | Transparencia y límites de recodificación | /blog/convertir-png-a-jpg-y-viceversa-guia-formatos |
| Comprimir imagen | Sin promesas de ahorro o calidad exactos | /blog/comprimir-imagenes-web-sin-perder-nitidez |
| JPG a PDF | Solo JPEG/PNG fiables; páginas sin márgenes configurables | /blog/convertir-imagenes-jpg-a-pdf-alta-calidad |
| Unir PDF | Orden de selección, firmas no garantizadas | /blog/unir-archivos-pdf-online-gratis |
| Dividir PDF | Rangos explícitos, PDF o ZIP según grupos | /blog/dividir-paginas-pdf-extraer-documentos |
| OCR | 10 MB, 2 operaciones Free por sesión de pestaña, sin precisión fija | /blog/extraer-texto-de-imagenes-ocr-gratis |

## Incorporar cada vídeo de Tramasonic

1. Publicar un vídeo que muestre la función de la herramienta con un archivo de prueba propio.
2. Obtener el **ID real de YouTube** de 11 caracteres desde su URL. No utilizar un enlace inventado ni un vídeo que aún no exista.
3. En el objeto de artículo correspondiente (archivo `src/blog/posts/*-guide.ts`), añadir la propiedad de nivel superior `youtubeVideoId: "ID_REAL",` después de `updatedDate`.
4. La página mostrará automáticamente el enlace localizado «Ver tutorial en YouTube» / «Watch tutorial on YouTube», sin reproducción automática ni rastreadores añadidos.
5. Contrastar que lo que enseña el vídeo coincide con la herramienta actual (formatos, botones, límites y resultados).
6. Añadir a la descripción del vídeo un enlace al **artículo exacto**, no solo a la portada. Las visitas que vienen de YouTube pueden aprender, probar la herramienta y volver a la guía.

**Primer vídeo recomendado:** WAV→MP3 con un WAV creado por el propietario; mostrar ajustes 128/192 kbps, tamaño de entrada/salida y reproducción. No prometer resultados universales ni publicar información privada.

## QA antes de solicitar revisión de AdSense

```powershell
npm ci
npm run test:blog
npm run test:i18n
npm run build
```

Después de fusionar la PR y desplegar en Cloudflare, comprobar:
- [ ] Las diez URLs cargan el contenido nuevo ES y EN; fechas y tiempos coinciden.
- [ ] Todas las tablas se leen correctamente en móvil, con desplazamiento horizontal cuando haga falta.
- [ ] Cada enlace interno abre una herramienta funcional.
- [ ] No hay vídeos ficticios ni iframes/cookies de YouTube cargados sin interacción.
- [ ] Se mantiene AdSense (sin reintroducir Monetag), el consentimiento y Stripe.
- [ ] La navegación normal e incógnito no muestran anuncios de la plataforma retirada.
- [ ] Los artículos no prometen resultados que no puede producir el motor actual.
- [ ] La revisión de política de AdSense se solicita solo cuando el propietario haya inspeccionado producción; la aprobación nunca es automática.

## Incidencias funcionales independientes

Las descripciones se han ajustado al motor actual en lugar de simular funcionalidades futuras. Conviene planificar por separado mejoras de fidelidad DOCX/XLSX a PDF, opciones de tamaño de página para JPG→PDF, controles de reordenación PDF y la ruta WAV→FLAC (actualmente produce WAV). No se modifican motores de conversión en esta PR.
