/**
 * Contratos de mensajes entre el hilo principal (UI) y el Web Worker de
 * transcripción Whisper. Todo el procesamiento ocurre de forma local en el
 * navegador: el único recurso externo es la descarga inicial del modelo ONNX
 * desde Hugging Face (se descarga una sola vez y queda en caché).
 */

/** Calidad / tamaño del modelo Whisper. */
export type AttQuality = 'fast' | 'balanced' | 'high';

export interface AttSegment {
  /** Texto del segmento. */
  text: string;
  /** Inicio del segmento en segundos (tiempo real generado por el motor). */
  start: number;
  /** Final del segmento en segundos. */
  end: number;
}

export interface AttTranscription {
  /** Texto completo. */
  text: string;
  /** Segmentos con marcas de tiempo reales. */
  segments: AttSegment[];
  /** Idioma detectado por el motor (código ISO 639-1 o vacío si auto). */
  language: string | null;
}

/** Configuración que enviamos al worker para iniciar la transcripción. */
export interface AttJobInit {
  type: 'init';
  /** Modelo Whisper (ID de Hugging Face, por ejemplo onnx-community/whisper-base). */
  modelId: string;
  /** device: 'webgpu' si está disponible; si no, 'wasm'. */
  device: 'webgpu' | 'wasm';
  /** dtype cuantizado; se deja sin fijar (undefined) para que el runtime elija. */
  dtype?: 'q4' | 'q8' | 'fp32';
}

export interface AttJobStart {
  type: 'start';
  /** PCM mono (Float32Array-like) muestras en el sample rate indicado. */
  audio: ArrayBuffer;
  sampleRate: number;
  /** Idioma de Whisper (código de idioma opt-whisper) o undefined para auto-detección. */
  language?: string;
}

export type AttWorkerRequest =
  | AttJobInit
  | AttJobStart
  | { type: 'cancel' }
  | { type: 'dispose' };

/** Evento de progreso de descarga del modelo. */
export interface AttDownloadProgress {
  /** Nombre del fichero del modelo en curso. */
  file: string;
  loaded: number;
  total: number;
  /** Progreso porcentual (0-100) del modelo completo, si es calculable. */
  progress: number;
}

export type AttWorkerResponse =
  | { type: 'ready' }
  | {
      type: 'download-progress';
      phase: 'loading-model' | 'loading-whisper';
      data: AttDownloadProgress;
    }
  | { type: 'chunk-progress'; done: number; total: number }
  | { type: 'complete'; result: AttTranscription }
  | { type: 'error'; message: string };

export const ATT_QUALITY_MODELS: Record<AttQuality, string> = {
  fast: 'onnx-community/whisper-tiny',
  balanced: 'onnx-community/whisper-base',
  high: 'onnx-community/whisper-small',
};

/** Códigos de idioma aceptados por Whisper multilingüe (opciones de la UI). */
export const ATT_LANGUAGES = [
  { code: 'auto', label: 'auto' },
  { code: 'es', label: 'es' },
  { code: 'ca', label: 'ca' },
  { code: 'en', label: 'en' },
  { code: 'de', label: 'de' },
  { code: 'fr', label: 'fr' },
  { code: 'it', label: 'it' },
  { code: 'pt', label: 'pt' },
];

/**
 * Detecta si WebGPU está disponible de forma fiable en este navegador.
 * No todos los dispositivos lo soportan, por lo que el fallback es wasm.
 */
export async function isWebGpuAvailable(): Promise<boolean> {
  const nav = navigator as Navigator & { gpu?: unknown };
  if (!nav.gpu) return false;
  try {
    const adapter = await (nav.gpu as {
      requestAdapter: () => Promise<unknown>;
    }).requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}