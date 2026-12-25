/**
 * Datos comerciales verificados de ConvertMyFilePro PRO.
 *
 * - Enlace de Stripe actual: suscripción anual (price_1UanG9FA6QOCRduX1ERV4nPj),
 *   5,99 EUR / año, producto «ConvertMyFilePro PRO (Annual / Anual)».
 * - No modificar el producto ni el precio aquí: esta constante solo enlaza.
 * - Los límites reflejan lo realmente implementado en la app; si cambian en el
 *   código, actualizar también este archivo para no anunciar prestaciones falsas.
 */
export const PRO_PAYMENT_LINK = 'https://buy.stripe.com/8x214nfpg8CaeL0bFy2Ry08';

/** Precio verificado en Stripe Checkout (EUR, facturación anual). */
export const PRO_PRICE_EUR = 5.99;

/** Archivos por lote: Free = 3, PRO = máximo configurado por herramienta (20). */
export const FREE_BATCH_FILES = 3;
export const PRO_BATCH_FILES = 20;

/** Tamaño máximo de archivo para compresión de vídeo en Free y PRO: 50 MB. */
export const FREE_VIDEO_MB = 50;
export const PRO_FILE_SIZE_MB = 50;

/** OCR: 5 imágenes o páginas al día en Free; PRO sin límite diario. Mismas funciones/calidad. */
export const FREE_OCR_PAGES = 5;

/**
 * Audio to Text (transcripción Whisper local).
 * Límites centralizados (configurables). La primera ejecución descarga el modelo
 * Whisper (ONNX) desde Hugging Face; el procesamiento siempre es local en el navegador.
 *
 * Advertencia de seguridad: estos límites se aplican exclusivamente en el navegador
 * (localStorage + duración decodificada del audio). Un usuario avanzado podría eludirlos
 * manipulando el almacenamiento o el código; no son una barrera de servidor.
 */
export const FREE_ATT_MAX_MINUTES = 5;      // Duración máxima por archivo en Free.
export const FREE_ATT_PER_DAY = 2;          // Transcripciones diarias en Free.
export const PRO_ATT_MAX_MINUTES = 60;      // Duración máxima por archivo en PRO (sujeta a memoria del dispositivo).
export const ATT_DEFAULT_MODEL = 'onnx-community/whisper-base'; // Calidad "equilibrada" (multilingüe).
export const ATT_MAX_SIZE_MB = 100;         // Tamaño máximo de archivo de audio.
