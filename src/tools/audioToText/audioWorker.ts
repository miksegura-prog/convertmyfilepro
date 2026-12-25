/// <reference lib="webworker" />
/**
 * Web Worker de transcripción Whisper (local). Recibe el modelo, la configuración
 * de dispositivo y el audio PCM; ejecuta `pipeline('automatic-speech-recognition')`
 * y reporta progreso de descarga, progreso de chunks y el resultado final.
 *
 * Se usa un Web Worker para evitar bloquear la interfaz durante el procesamiento.
 */

import { pipeline, env } from '@huggingface/transformers';
import type {
  AttWorkerRequest,
  AttWorkerResponse,
  AttDownloadProgress,
  AttTranscription,
  AttSegment,
} from './types';

declare const self: DedicatedWorkerGlobalScope;

// El modelo se descarga desde el hub únicamente cuando no está en caché del
// navegador. El procesamiento de audio nunca se sube a ningún servidor.
env.allowLocalModels = false;
env.useBrowserCache = true;

/** interfaz mínima del resultado emitido por el pipeline de Whisper. */
interface TimestampedChunk {
  text: string;
  timestamp?: [number | null, number | null];
}

interface WhisperOutput {
  text: string;
  chunks?: TimestampedChunk[];
}

type TranscriberFn = (input: Float32Array, options?: unknown) => Promise<unknown>;
let transcriber: TranscriberFn | null = null;
let cancelled = false;

function reply(response: AttWorkerResponse): void {
  (self as unknown as { postMessage: (m: AttWorkerResponse) => void }).postMessage(response);
}

/** Envuelve el estado de descarga de cada fichero en un progreso global simple. */
function downloadProgressHandler(file: string, loaded: number, total: number): void {
  const progress = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
  const data: AttDownloadProgress = { file, loaded, total, progress };
  reply({ type: 'download-progress', phase: 'loading-model', data });
}

async function loadModel(modelId: string, device: 'webgpu' | 'wasm'): Promise<void> {
  if (transcriber) return;

  // Para mayor fiabilidad con WebGPU usamos dtype q8 cuando es posible; el
  // runtime de Transformers.js ya elige valores seguros por defecto.
  const options: Record<string, unknown> = {
    device,
    progress_callback: downloadProgressHandler,
  };

  transcriber = (await pipeline(
    'automatic-speech-recognition',
    modelId,
    options,
  )) as unknown as TranscriberFn;
  reply({ type: 'ready' });
}

/** Conserva únicamente los segmentos con tiempos válidos emitidos por Whisper. */
function toSegments(output: WhisperOutput): AttSegment[] {
  const segments: AttSegment[] = [];
  const chunks = output.chunks && output.chunks.length > 0 ? output.chunks : null;

  if (chunks) {
    for (const chunk of chunks) {
      const text = (chunk.text || '').trim();
      if (!text) continue;
      const [start, end] = chunk.timestamp ?? [];
      if (typeof start === 'number' && Number.isFinite(start) &&
          typeof end === 'number' && Number.isFinite(end) && start >= 0 && end > start) {
        segments.push({ text, start, end });
      }
    }
  }
  return segments;
}

async function handleStart(
  audio: ArrayBuffer,
  sampleRate: number,
  language?: string,
): Promise<void> {
  if (!transcriber) {
    reply({ type: 'error', message: 'El motor de transcripción no está listo.' });
    return;
  }
  cancelled = false;

  const float32 = new Float32Array(audio);
  // Whisper usa chunk length/stride internamente (overlap) para audios largos,
  // evitando duplicaciones y pérdidas de texto en las fronteras de fragmento.
  const chunkLength = 30;
  const strideLength = Math.min(6, chunkLength * 0.2);

  const earsOptions: Record<string, unknown> = {};
  earsOptions.task = 'transcribe';
  earsOptions.language = language && language !== 'auto' ? language : undefined;
  earsOptions.chunk_length_s = chunkLength;
  earsOptions.stride_length_s = strideLength;
  earsOptions.return_timestamps = true;

  // Los audios muy largos se procesan en bloques; entre bloques revisamos la
  // bandera de cancelación y reportamos progreso real por bloque.
  const MAX_BLOCK_SECONDS = 300; // 5 minutos por llamada para mantener la memoria estable.
  const blockSamples = Math.floor(MAX_BLOCK_SECONDS * sampleRate);
  const blocks = Math.max(1, Math.ceil(float32.length / blockSamples));

  try {
    let fullSegments: AttSegment[] = [];
    const textParts: string[] = [];
    let detectedLanguage: string | null = null;

    for (let block = 0; block < blocks; block++) {
      if (cancelled) {
        reply({ type: 'error', message: 'Operación cancelada.' });
        return;
      }
      const startSample = block * blockSamples;
      const blockWave = float32.subarray(startSample, startSample + blockSamples);
      const blockFloat = new Float32Array(blockWave.length);
      blockFloat.set(blockWave);

      const output = (await transcriber(blockFloat, earsOptions)) as WhisperOutput;
      if (cancelled) {
        reply({ type: 'error', message: 'Operación cancelada.' });
        return;
      }

      // Publica el progreso por bloques procesados.
      (self as unknown as {
        postMessage: (m: AttWorkerResponse) => void;
      }).postMessage({ type: 'chunk-progress', done: block + 1, total: blocks });

      const raw = output as unknown as { language?: string };
      if (raw.language) detectedLanguage = raw.language;

      // Desplaza las marcas de tiempo reales por el offset del bloque (nunca
      // inventadas): el motor las emite relativas al comienzo de su entrada.
      const blockOffsetStart = startSample / sampleRate;
      const blockSegments = toSegments(output);
      const blockText = output.text?.trim() ||
        output.chunks?.map((chunk) => chunk.text).join(' ').trim() || '';
      if (blockText) textParts.push(blockText);
      for (const seg of blockSegments) {
        if (!fullSegments.length || seg.start > 0 || seg.end > 0) {
          fullSegments.push({
            ...seg,
            start: seg.start + blockOffsetStart,
            end: seg.end + blockOffsetStart,
          });
        }
      }
    }

    // Elimina duplicados exactos entre fronteras de bloque (overlap residual).
    fullSegments = dedupeSegments(fullSegments);

    const result: AttTranscription = {
      text: textParts.join(' ').replace(/\s+/g, ' ').trim(),
      segments: fullSegments,
      language: detectedLanguage,
    };
    reply({ type: 'complete', result });
  } catch (error) {
    reply({
      type: 'error',
      message: error instanceof Error ? error.message : 'No se pudo transcribir el audio.',
    });
  }
}

/**
 * Elimina segmentos que sean copias (mismo texto casi idéntico con tiempos muy
 * próximos) generados por el overlap del chunking, y los deja ordenados por tiempo.
 */
function dedupeSegments(segments: AttSegment[]): AttSegment[] {
  if (!segments.length) return segments;
  const out: AttSegment[] = [];
  for (const seg of segments) {
    const textKey = seg.text.toLowerCase().replace(/\s+/g, ' ');
    const last = out[out.length - 1];
    if (last) {
      const lastKey = last.text.toLowerCase().replace(/\s+/g, ' ');
      const sameText = lastKey === textKey;
      const overlappingTime = Math.abs(seg.start - last.start) < 0.5;
      if (sameText && overlappingTime) {
        continue; // Es el mismo contenido solapado por el stride.
      }
    }
    out.push(seg);
  }
  return out;
}

self.addEventListener('message', (event: MessageEvent<AttWorkerRequest>) => {
  const message = event.data;
  switch (message.type) {
    case 'init': {
      loadModel(message.modelId, message.device).catch((error) => {
        reply({
          type: 'error',
          message: error instanceof Error ? error.message : 'No se pudo cargar el modelo.',
        });
      });
      break;
    }
    case 'start':
      void handleStart(message.audio, message.sampleRate, message.language);
      break;
    case 'cancel':
      cancelled = true;
      break;
    case 'dispose':
      transcriber = null;
      self.close();
      break;
    default:
      break;
  }
});