# ConvertMyFilePro — Auditoría de Monetag, visitantes nuevos y FAQ ES/EN

> **Rama de revisión. No desplegar hasta CI y prueba manual.**
> No realizar Clear-Site-Data ni borrar indiscriminadamente cookies o storage de usuarios PRO.

## Origen verificado en el código original

1. `index.html` consultaba `localStorage.convertmyfilepro_pro` y cargaba el script de vignette `https://n6wxm.com/vignette.min.js` únicamente cuando no encontraba PRO vigente.
2. El mismo `index.html` registraba `/sw.js` para usuarios Free al cargar la página.
3. `public/sw.js` importaba código remoto de `https://3nbf4.com/act/files/service-worker.min.js?r=sw` para notificaciones push.
4. La navegación normal podía tener una marca PRO activa o extensiones bloqueadoras. Incógnito normalmente no conserva `localStorage`, cookies o service workers de la sesión normal; un visitante completamente nuevo entraba en la rama Free que activaba Monetag.
5. La diferencia de conteos Cloudflare/Monetag **no demuestra ausencia de publicidad**: Cloudflare puede contar solicitudes/bots y Monetag refleja solo cargas/impresiones bajo sus propias reglas, filtros y limitaciones de frecuencia.

## Correcciones en esta rama

- Eliminar inyección condicionada de Monetag en `index.html` y no registrar nuevos trabajadores de push.
- Eliminar la guía antigua de instalación y menciones comerciales de Monetag.
- Reemplazar `/sw.js` con un archivo local **inerte** que se desregistra; se conserva transitoriamente su ruta para que los clientes antiguos puedan recibir una actualización segura, sin `importScripts`.
- En todas las visitas, buscar exclusivamente los service workers cuyo script es exactamente `/sw.js` **del mismo origen**, cancelar solo sus suscripciones push y desregistrarlos. **No tocar otros trabajadores legítimos.**
- Servir `/sw.js` con `Cache-Control: no-store` mediante el Worker con `run_worker_first` selectivo. No cambia la API de Stripe ni sus secretos.
- Conservar referencias y componentes de Google AdSense; no añadir ningún proveedor nuevo.
- FAQ específicas por herramienta en ES y EN; `FAQPage` generado a partir de las preguntas visibles, sin duplicarlas.
- Corregir afirmaciones de compresión sin pérdida, unidades `50 MB`, límites Free y títulos de SEO evidentemente engañosos.
- Comprobación automática `npm run test:ads-faq` para impedir la reintroducción de scripts/domain de Monetag o FAQ ausentes.

## Qué NO puede validarse únicamente desde GitHub

- Cloudflare Dashboard: **Zaraz**, Apps, Workers Routes, Transform/Cache Rules, inyecciones HTML del borde; verificar manualmente si esas funciones están activas.
- Google Tag Manager y Google Analytics: los snippets de `index.html` aparecen comentados en el repositorio. Podrían cargarse externamente por Cloudflare u otro sistema; no se ha modificado ni eliminado esa configuración.
- Google AdSense: el snippet de HTML es un ejemplo comentado y el componente de integración se mantiene. **No afirmar que se están sirviendo anuncios AdSense hasta comprobar el ID y la configuración real.**
- Consentimiento/cookies: no se ha localizado CMP explícita en los archivos del repositorio. Comprobar la configuración activa antes de concluir que no existe.
- `ads.txt`: no hay `public/ads.txt` en la rama inspeccionada. No fabricar ni sobrescribir entradas que puedan publicarse mediante otro origen.
- Resultados visuales de Chrome normal/incógnito y solicitudes reales `Network`: requieren navegador con acceso al sitio desplegado. No se han dado por verificados.

## Prueba obligatoria del visitante nuevo (Free, sin bloqueadores)

Usar Chrome con **una ventana de incógnito nueva**, sin extensiones habilitadas en incógnito y sin sesión iniciada.

1. Abrir **DevTools → Network**, marcar **Preserve log** y **Disable cache** (solo mientras DevTools está abierto).
2. Abrir `https://convertmyfilepro.com/` y después `/wav-to-mp3`, `/blog`, `/pdf-studio` y `/pro`.
3. Filtrar URLs por: `n6wxm`, `3nbf4`, `monetag`, `propeller`, `vignette` o scripts de push. **Cero solicitudes en todas las rutas.**
4. Revisar **Network → JS**, **Initiator**, redirecciones y nuevas ventanas; no debe aparecer popunder, push ni redirección publicitaria.
5. **Application → Storage**: confirmar que el visitante nuevo no contiene marca PRO ni consentimiento anterior; solo debe aparecer el código legítimo que se configure.
6. **Application → Service Workers**: no debe instalarse ningún nuevo `/sw.js`. Los antiguos registrados exactamente en `/sw.js` deben desaparecer tras cargar y recargar la web. Otros service workers no deben cambiar.
7. No solicitar permiso de notificaciones. Comprobar que los anuncios de Google AdSense, si se encuentran configurados y hay consentimiento, pueden continuar mostrándose en Free sin proveedor ajeno.
8. Repetir en navegación normal: verificar que el usuario PRO sigue sin anuncios y que las preferencias PRO no se han borrado.

Consulta opcional de diagnóstico en consola, **sin desregistrar nada**:

```js
console.table(await navigator.serviceWorker.getRegistrations().then(rs =>
  rs.map(r => ({scope:r.scope, script:r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL}))
));
console.log('PRO present:', Boolean(localStorage.getItem('convertmyfilepro_pro')));
```

Nunca publicar en capturas el contenido completo del estado PRO o de identificadores de sesión.

## Pruebas funcionales y visuales

- [ ] WAV→MP3: FAQ literal de calidad ES/EN (128 y 192 kbps), salida MP3 reproducible.
- [ ] Imágenes: PNG/JPG, AVIF, WebP, compresión y redimensionado; no prometer recuperación de calidad perdida.
- [ ] PDF: unir, dividir, JPG→PDF; correcta descarga, orden y contenido.
- [ ] Documentos: DOCX/XLSX/TXT/HTML→PDF; no prometer fidelidad perfecta en diseños complejos.
- [ ] OCR: Free 2 operaciones por sesión de pestaña, PRO sin ese contador, tamaño de imagen hasta 10 MB.
- [ ] Subtítulos: SRT/VTT/TXT, sincronía; explicar limitaciones de estilos/timing.
- [ ] Vídeo: entradas de hasta 50 MB en Free y PRO, procesamiento local sin prioridad de velocidad.
- [ ] PDF Studio: sustitución de texto sin reflujo automático, límites Beta.
- [ ] Comprobar FAQ ES/EN, atributos `lang`, titles/meta, única salida FAQPage cuando hay preguntas visibles.
- [ ] Revisar móvil (360–390 px) y escritorio (≥1280 px): desbordamientos, textos, botones y panel de descargas ZIP.
- [ ] Verificar Stripe Checkout/PRO sin pagos de prueba reales innecesarios.
- [ ] Registrar como **incidencia funcional independiente** que la ruta WAV→FLAC sigue generando WAV; no anunciarla como conversor FLAC hasta corregir el motor.
- [ ] Verificar rutas específicas de transcripción si existen en otro proyecto/preview; `main` no contiene una ruta de transcripción Whisper identificable.

## Comprobaciones antes de fusionar

```powershell
npm ci
npm run test:ads-faq
npm run test:i18n
npm run build
```

El workflow de GitHub Actions `Advertising removal and FAQ QA (no deploy)` repite las pruebas. **No hace despliegue.**

## Cloudflare tras aprobar la PR

```powershell
git status
git switch main
git pull --ff-only origin main
npm run test:ads-faq
npm run test:i18n
npm run deploy
```

`npm run deploy` compila y ejecuta Wrangler. En Cloudflare → Caching → Purge Cache, preferir una purga **por URL**, en ambos hosts si existen: `/`, `/index.html`, `/sw.js` y las rutas de prueba. Evitar `Purge Everything` salvo necesidad demostrada. Después hacer recarga completa y repetir la prueba de incógnito.

**Criterio de aceptación:** sin scripts ni requests de Monetag/PropellerAds, sin nuevo SW publicitario ni popunders, AdSense/Stripe/PRO intactos, FAQ específicas ES/EN, build verde y conversiones probadas. Si se observa un request publicitario residual, anotar URL exacta e initiator y revisar Cloudflare Zaraz/GTM y el registro activo antes de considerar cerrado el incidente.
