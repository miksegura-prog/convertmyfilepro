/**
 * Motor de Audio a Texto (Whisper local).
 *
 * - Decodifica el audio con la Web Audio API del navegador (soporta MP3, WAV,
 *   OGG/OPUS, M4A/AAC, FLAC y WebM dependiendo del navegador).
 * - Ejecuta la transcripción en un Web Worker para no bloquear la interfaz.
 * - WebGPU cuando está disponible; WASM como alternativa.
 * - El modelo se descarga una vez y queda en caché del navegador.
 */
import AudioWorker from './audioWorker?worker';
import type { AttWorkerRequest, AttWorkerResponse } from './types';
import { isWebGpuAvailable } from './types';

const WHISPER_SAMPLE_RATE = 16_000;

export interface AttDecodedAudio {
  /** PCM mono to Float32Array buffer (ArrayBuffer para transferir al worker). */
  audio: ArrayBuffer;
  sampleRate: number;
  durationSeconds: number;
  url: string;
}

export interface AttRunCallbacks {
  onDownloadProgress?: (file: string, progress: number) => void;
  onChunkProgress?: (done: number, total: number) => void;
  onProcessingPhase?: () => void;
}

export interface AttRunResult {
  text: string;
  segments: { text: string; start: number; end: number }[];
  language: string | null;
}

function resampleAudio(audio: Float32Array, sourceSampleRate: number): Float32Array {
  if (sourceSampleRate === WHISPER_SAMPLE_RATE) return audio;

  const outputLength = Math.round(audio.length * WHISPER_SAMPLE_RATE / sourceSampleRate);
  const output = new Float32Array(outputLength);
  const sourceStep = sourceSampleRate / WHISPER_SAMPLE_RATE;

  for (let i = 0; i < output.length; i++) {
    const sourcePosition = i * sourceStep;
    const sourceIndex = Math.floor(sourcePosition);
    const fraction = sourcePosition - sourceIndex;
    const first = audio[Math.min(sourceIndex, audio.length - 1)];
    const second = audio[Math.min(sourceIndex + 1, audio.length - 1)];
    output[i] = first + (second - first) * fraction;
  }

  return output;
}

let worker: Worker | null = null;
let workerModelId = '';
let workerDevice: 'webgpu' | 'wasm' = 'wasm';
let cancelRequested = false;
let transcriptionStarted = false;
let cancelPendingRun: (() => void) | null = null;

/** Libera el worker actual y reserva recursos (se re-crea bajo demanda). */
export function disposeAudioWorker(): void {
  if (worker) {
    try {
      worker.postMessage({ type: 'dispose' } satisfies AttWorkerRequest);
    } catch { /* worker ya terminado */ }
    worker = null;
  }
  workerModelId = '';
}

/** Solicita cancelar la transcripción en curso (el worker la detiene). */
export function cancelTranscription(): void {
  cancelRequested = true;
  if (!transcriptionStarted) {
    cancelPendingRun?.();
    worker?.terminate();
    worker = null;
    workerModelId = '';
  } else if (worker) {
    try {
      worker.postMessage({ type: 'cancel' } satisfies AttWorkerRequest);
    } catch { /* ignore */ }
  }
}

async function getWorker(modelId: string): Promise<Worker> {
  if (worker && workerModelId === modelId) return worker;
  if (worker) disposeAudioWorker();

  const canGpu = await isWebGpuAvailable();
  workerDevice = canGpu ? 'webgpu' : 'wasm';

  const instance = new AudioWorker();
  const init: AttWorkerRequest = {
    type: 'init',
    modelId,
    device: workerDevice,
  };
  instance.postMessage(init);
  worker = instance;
  workerModelId = modelId;
  return instance;
}

/**
 * Decodifica el audio y devuelve PCM mono remuestreado a 16 kHz para Whisper.
 * (No se sube a ningún servidor: se procesa localmente.)
 */
export async function decodeAudioFile(file: File): Promise<AttDecodedAudio> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioContextClass();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error('No se pudo decodificar este audio. Comprueba el formato y vuelve a intentarlo.');
  } finally {
    if (audioCtx.state !== 'closed') audioCtx.close().catch(() => {});
  }

  // Mezcla a mono con un promedio simple.
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const sourceSampleRate = audioBuffer.sampleRate;
  const mono = new Float32Array(length);
  const first = audioBuffer.getChannelData(0);
  if (channels === 1) {
    mono.set(first);
  } else {
    for (let c = 0; c < channels; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += data[i];
    }
    for (let i = 0; i < length; i++) mono[i] /= channels;
  }

  const whisperAudio = resampleAudio(mono, sourceSampleRate);
  const audioData = whisperAudio.buffer;
  if (!(audioData instanceof ArrayBuffer)) {
    throw new Error('No se pudo preparar el audio para Whisper.');
  }
  return {
    audio: audioData,
    sampleRate: WHISPER_SAMPLE_RATE,
    durationSeconds: audioBuffer.duration,
    url: URL.createObjectURL(file),
  };
}

/** Lee la duración de un archivo de audio sin decodificar por completo. */
export function getAudioDuration(file: File): Promise<{ duration: number; url: string }> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const url = URL.createObjectURL(file);
    audio.src = url;
    audio.onloadedmetadata = () => {
      resolve({ duration: audio.duration || 0, url });
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la duración del audio.'));
    };
  });
}

/**
 * Ejecuta la transcripción de un audio ya decodificado.
 * El worker se encarga de cargar/desde caché el modelo y procesar por bloques.
 */
export function runTranscription(
  modelId: string,
  decoded: AttDecodedAudio,
  language: string,
  callbacks: AttRunCallbacks = {},
): Promise<AttRunResult> {
  cancelRequested = false;
  transcriptionStarted = false;
  return getWorker(modelId).then((instance) =>
    new Promise<AttRunResult>((resolve, reject) => {
      let settled = false;
      let onMessage: ((event: MessageEvent<AttWorkerResponse>) => void) | null = null;
      const cancelPending = () => fail('Operación cancelada.');
      const finish = (fn: () => void) => {
        if (!settled) {
          settled = true;
          if (onMessage) instance.removeEventListener('message', onMessage);
          if (cancelPendingRun === cancelPending) cancelPendingRun = null;
          fn();
        }
      };
      const fail = (message: string) => finish(() => reject(new Error(message)));

      if (cancelRequested) {
        fail('Operación cancelada.');
        if (worker === instance) {
          instance.terminate();
          worker = null;
          workerModelId = '';
        }
        return;
      }

      onMessage = (event: MessageEvent<AttWorkerResponse>) => {
        const msg = event.data;
        switch (msg.type) {
          case 'ready':
            if (cancelRequested) {
              fail('Operación cancelada.');
              return;
            }
            transcriptionStarted = true;
            if (cancelPendingRun === cancelPending) cancelPendingRun = null;
            instance.postMessage(
              {
                type: 'start',
                audio: decoded.audio,
                sampleRate: decoded.sampleRate,
                language: language === 'auto' ? undefined : language,
              } satisfies AttWorkerRequest,
              // Transfiere el buffer al worker sin copiarlo.
              [decoded.audio],
            );
            callbacks.onProcessingPhase?.();
            break;
          case 'download-progress':
            callbacks.onDownloadProgress?.(msg.data.file, msg.data.progress);
            break;
          case 'chunk-progress':
            callbacks.onChunkProgress?.(msg.done, msg.total);
            break;
          case 'complete':
            finish(() => resolve(msg.result));
            break;
          case 'error':
            fail(msg.message);
            break;
          default:
            break;
        }
      };
      cancelPendingRun = cancelPending;
      instance.addEventListener('message', onMessage);
    }),
  ).catch((err: unknown) => {
    throw err instanceof Error ? err : new Error('No se pudo iniciar el motor.');
  });
}

export { isWebGpuAvailable };