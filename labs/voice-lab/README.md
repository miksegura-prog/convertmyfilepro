# Voice Lab — Fase 1 / no desplegar

Laboratorio local e independiente para validar Pocket TTS oficial (Kyutai), sin usar los pesos ONNX comunitarios de licencia contradictoria. No se modifica la aplicación React/Vite, Worker, Stripe, Owner, Beta, anuncios ni planes. No se aloja inferencia remota. La interfaz temporal es la web oficial servida por el motor Python en loopback: no es aún el frontend definitivo ni inferencia puramente en navegador.

## Windows

Requisitos: Python 3.10–3.14 (preferible 3.12), conexión durante instalación/primera descarga, almacenamiento local. En esta carpeta:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1 -Language spanish
```

Entrar en http://127.0.0.1:5187. Para inglés, Ctrl+C y volver a iniciar con `-Language english`. Usa un puerto diferente de Vite. El navegador se comunica solamente con el servicio Python de este ordenador; no compartir ni exponer el puerto. No introducir URLs de voces remotas. La instalación no descarga pesos hasta que se pide cargar un modelo.

Para clonar: aceptar las condiciones en https://huggingface.co/kyutai/pocket-tts con una cuenta propia; el permiso no se debe eludir. Si hace falta autenticar, ejecutar `.\.venv\Scripts\hf.exe auth login` y pegar el token de lectura en la terminal, nunca en el chat ni en el repositorio. El modelo sin clonación está en https://huggingface.co/kyutai/pocket-tts-without-voice-cloning. Graba 8–10 s de voz propia sin música, ambiente ni reverberación. Guarda el WAV fuera de Git. En la web local puedes seleccionar el fichero propio; alternativamente, reinicia así:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1 -Language spanish -OwnVoice "C:\ruta\mi-voz.wav" -Consent
```

En inglés, repite con la misma muestra y `-Language english`. La similitud y acento se deben escuchar; no se garantizan. La casilla/verificación final no está implementada en la interfaz upstream: este laboratorio es exclusivamente para el propio operador y el script exige consentimiento para una referencia.

## Benchmark independiente

No hace falta que el servidor esté activo; preferible detenerlo para medir memoria de un único proceso.

```powershell
.\.venv\Scripts\python.exe benchmark.py --language spanish --mp3
.\.venv\Scripts\python.exe benchmark.py --language english --mp3
.\.venv\Scripts\python.exe benchmark.py --language spanish --own-voice "C:\ruta\mi-voz.wav" --consent --mp3
.\.venv\Scripts\python.exe benchmark.py --language english --own-voice "C:\ruta\mi-voz.wav" --consent --mp3
```

Cada ejecución realiza dos generaciones usando el mismo modelo y perfil en memoria. Guarda WAV PCM16, métricas JSON (sin texto ni ruta de muestra), MP3 si FFmpeg con libmp3lame ya está en PATH. Si no, conservar WAV y convertir con el conversor local de ConvertMyFilePro. No se instala FFmpeg automáticamente. Para un guion largo, añade `--text-file "C:\ruta\guion.txt"` (UTF-8, hasta 10.000 caracteres). Ctrl+C cancela y elimina el WAV parcial. La memoria es pico de proceso, no VRAM ni consumo total del sistema. Los WAV/MP3 se marcan en el nombre como sintéticos; no constituyen una marca robusta ni garantizan el cumplimiento normativo. No subir voces ni resultados a Git.

### Validaciones

- Voces integradas de prueba ES/EN (lola/alba; revisar derechos de cada voz antes de uso comercial).
- Escuchar el guion facilitado y una locución de 30–45 s y otra de 2–3 minutos. Revisar pronunciación de Convert My File Pro, Tramasonic, siglas, pausas, omisiones, repeticiones, acento peninsular y similitud entre idiomas.
- Abrir WAV y MP3 en Shotcut y contrastar duración/calidad. Repetir carga en frío y caliente. Medir RAM en Administrador de tareas.
- Probar voz propia solo con consentimiento, nunca usar muestras para suplantación, fraude o engaño.
- Antes de probar en navegadores/móvil: resolver licencia del modelo ONNX; exportar pesos oficiales con licencia verificable o conseguir aclaración escrita; compatibilidad y perfilado reales de WASM.
- En la fase definitiva separar TTS y clonación en Web Worker, modelos cargados bajo demanda, IndexedDB opt-in para perfiles, Cache Storage con borrado y cuotas, exportadores locales, consentimiento, marcado y revisión de derechos. Usar `useProStatus.hasProAccess` existente solo tras aprobación. No usar secretos en navegador.

## Licencias y decisión

- Kyutai Pocket TTS: código MIT, pesos oficiales CC BY 4.0 según ficha https://huggingface.co/kyutai/pocket-tts, con acceso sujeto a aceptación de condiciones para clonación. https://github.com/kyutai-labs/pocket-tts
- KevinAHM Pocket TTS Web: ficha CC BY 4.0, código Apache 2.0, archivo https://huggingface.co/spaces/KevinAHM/pocket-tts-web/blob/main/onnx/ONNX-LICENSE indica CC BY-NC 4.0. No usar sus artefactos ONNX para el proyecto comercial hasta aclararlo. El navegador comunitario permite CPU/WASM, pero no es la distribución que debe publicarse.
- Modelos ~199 MB por idioma en la distribución ONNX comunitaria (referencia orientativa, no tamaños oficiales exactos ni estimación de RAM). Cloudflare Workers limita cada asset estático a 25 MiB, por lo que un modelo monolítico no se puede incluir directamente en dist. No contratar CDN/R2 ni activar servicios de pago.
- Kokoro 82M (Apache 2.0) es alternativa para voces de catálogo, no sustituye clonación; Chatterbox 0.5B (repositorio MIT, archivado) menos apropiado para navegador. Evaluar licencias de voces y versiones de pesos en todo caso.
- UE: art. 50 del Reglamento 2024/1689 y guías de Comisión para marcado legible por máquina y declaración de deepfakes cuando proceda; revisar RGPD y derechos de voz conforme LO 1/1982 antes del producto público.

## Estado

Tests unitarios de PCM, WAV, validación de referencia y cancelación parcial. La descarga de modelos y la inferencia no se han ejecutado en el entorno de creación: pendientes de pruebas en el ordenador del usuario. La interfaz oficial es una referencia temporal, no se afirma validación en navegador, exportación MP3 con su instalación ni calidad de voz. No desplegar ni fusionar con main.
