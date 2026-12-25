import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Music, X, FileText, Loader2, Copy, Check, Download,
  RotateCcw, Sparkles, ShieldCheck, Languages,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Label } from '@/components/ui/label';
import { SEO, FAQSchema } from '@/components/ui-custom/SEO';
import { FAQ } from '@/components/ui-custom/FAQ';
import { ProModal } from '@/components/ui-custom/ProModal';
import { useProStatus } from '@/hooks/useProStatus';
import { downloadBlob, formatFileSize } from '@/utils/fileHelpers';
import { cn } from '@/lib/utils';
import { ATT_LANGUAGES, ATT_QUALITY_MODELS, type AttQuality, type AttTranscription } from '@/tools/audioToText/types';
import {
  decodeAudioFile, getAudioDuration, runTranscription,
  cancelTranscription, disposeAudioWorker, isWebGpuAvailable,
} from '@/tools/audioToText';
import {
  exportTxt, exportDocx, exportPdf, exportSrt, exportVtt, exportJson,
  ATT_EXTENSION, type AttExportFormat,
} from '@/tools/audioToText/exporters';
import {
  ATT_MAX_SIZE_MB, FREE_ATT_MAX_MINUTES, FREE_ATT_PER_DAY, PRO_ATT_MAX_MINUTES,
} from '@/config/plans';

const USAGE_KEY = 'cmfp_att_daily_v1';

function localDay(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
}
function readUsage(): number {
  try {
    const value = JSON.parse(localStorage.getItem(USAGE_KEY) || 'null') as {
      date?: string; used?: number;
    } | null;
    return value?.date === localDay() && Number.isInteger(value.used) && value.used! >= 0 ? value.used! : 0;
  } catch { return 0; }
}
function recordUsage(): number {
  const used = readUsage() + 1;
  try { localStorage.setItem(USAGE_KEY, JSON.stringify({ date: localDay(), used })); }
  catch { /* El contador gratuito es de mejor esfuerzo, no una cuota de servidor. */ }
  return used;
}

interface LoadedFile {
  file: File;
  duration: number;
  url: string;
}

const AudioToText: React.FC = () => {
  const { t, i18n } = useTranslation();
  const es = i18n.language.startsWith('es');
  const { hasProAccess } = useProStatus();

  const [loaded, setLoaded] = useState<LoadedFile | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [decodeError, setDecodeError] = useState('');
  const [language, setLanguage] = useState('auto');
  const [quality, setQuality] = useState<AttQuality>('balanced');
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState<'downloading' | 'processing' | null>(null);
  const [downloadFile, setDownloadFile] = useState('');
  const [downloadPct, setDownloadPct] = useState(0);
  const [chunkInfo, setChunkInfo] = useState<{ done: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [transcription, setTranscription] = useState<AttTranscription | null>(null);
  const [editorText, setEditorText] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportFormat, setExportFormat] = useState<AttExportFormat>('txt');
  const [exporting, setExporting] = useState(false);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [used, setUsed] = useState(readUsage);
  const [webgpu, setWebgpu] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRequestedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    isWebGpuAvailable().then((ok) => { if (mounted) setWebgpu(ok); });
    return () => { mounted = false; disposeAudioWorker(); };
  }, []);

  const allowedTypes = '.mp3,.wav,.ogg,.opus,.oga,.m4a,.aac,.flac,.webm,audio/*';  const handleFiles = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.size > ATT_MAX_SIZE_MB * 1024 * 1024) {
      setDecodeError(t('tools.audioToText.limitSize', { size: ATT_MAX_SIZE_MB }));
      setErrorMessage('');
      return;
    }
    setDecodeError('');
    setErrorMessage('');
    setTranscription(null);
    setEditorText('');
    setExportFormat('txt');
    setExportFormat('txt');
    if (loaded) URL.revokeObjectURL(loaded.url);
    setLoaded(null);

    getAudioDuration(file).then(({ duration, url }) => {
      if (!Number.isFinite(duration) || duration <= 0) {
        URL.revokeObjectURL(url);
        throw new Error('Invalid audio duration.');
      }
      setLoaded({ file, duration, url });
      setUsed(readUsage());
    }).catch(() => {
      setDecodeError(es
        ? 'No se pudo leer este audio. Comprueba el formato y vuelve a intentarlo.'
        : 'Could not read this audio. Check the format and try again.');
    });
  }, [es, loaded, t]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const formatDuration = (seconds: number): string => {
    if (!seconds || Number.isNaN(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const modelId = ATT_QUALITY_MODELS[quality];
  const languageLabelMap: Record<string, string> = {
    es: 'Español', ca: 'Català', en: 'English', de: 'Deutsch',
    fr: 'Français', it: 'Italiano', pt: 'Português',
  };

  const handleTranscribe = async () => {
    if (!loaded) return;
    cancelRequestedRef.current = false;
    setErrorMessage('');
    setDecodeError('');
    setTranscription(null);
    setEditorText('');
    setUsed(readUsage());

    if (quality === 'high' && !hasProAccess) {
      setProModalOpen(true);
      return;
    }

    if (loaded.duration > PRO_ATT_MAX_MINUTES * 60) {
      setErrorMessage(t('tools.audioToText.limitProMinutes', { minutes: PRO_ATT_MAX_MINUTES }));
      return;
    }

    // Límites Free (aplicados en el navegador; no es una barrera de servidor).
    if (!hasProAccess) {
      if (loaded.duration > FREE_ATT_MAX_MINUTES * 60) {
        setProModalOpen(true);
        setErrorMessage(t('tools.audioToText.limitMinutes', { minutes: FREE_ATT_MAX_MINUTES }));
        return;
      }
      if (readUsage() + 1 > FREE_ATT_PER_DAY) {
        setProModalOpen(true);
        setErrorMessage(t('tools.audioToText.limitDaily'));
        return;
      }
    }

    setRunning(true);
    setPhase('downloading');
    setDownloadPct(0);

    try {
      const decoded = await decodeAudioFile(loaded.file);
      if (cancelRequestedRef.current) throw new Error('Operación cancelada.');
      const result = await runTranscription(modelId, decoded, language, {
        onDownloadProgress: (file, pct) => {
          setPhase('downloading');
          setDownloadFile(file);
          setDownloadPct(pct);
        },
        onChunkProgress: (done, total) => {
          setPhase('processing');
          setChunkInfo({ done, total });
        },
        onProcessingPhase: () => setPhase('processing'),
      });
      setTranscription(result);
      setEditorText(result.text);
      if (!hasProAccess) setUsed(recordUsage());
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'Operación cancelada.') {
        setErrorMessage(es ? 'Transcripción cancelada.' : 'Transcription cancelled.');
      } else if (msg.includes('No se pudo decodificar')) {
        setErrorMessage(t('tools.audioToText.errorDecode'));
      } else {
        setErrorMessage(t('tools.audioToText.errorReport'));
      }
    } finally {
      setRunning(false);
      setPhase(null);
      setChunkInfo(null);
      setDownloadPct(0);
    }
  };
  const handleCancel = () => {
    cancelRequestedRef.current = true;
    cancelTranscription();
  };

  const handleReset = () => {
    cancelRequestedRef.current = true;
    cancelTranscription();
    if (loaded) URL.revokeObjectURL(loaded.url);
    setLoaded(null);
    setDecodeError('');
    setErrorMessage('');
    setTranscription(null);
    setEditorText('');
    setRunning(false);
    setPhase(null);
    setChunkInfo(null);
    setUsed(readUsage());
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(editorText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const baseName = loaded ? (loaded.file.name.replace(/\.[^/.]+$/, '') || 'transcripcion') : 'transcripcion';

  const handleExport = async () => {
    if (!transcription) return;
    if ((exportFormat === 'srt' || exportFormat === 'vtt') &&
        !transcription.segments.some((segment) =>
          Number.isFinite(segment.start) && Number.isFinite(segment.end) &&
          segment.start >= 0 && segment.end > segment.start)) {
      setErrorMessage(t('tools.audioToText.noTimestamps'));
      return;
    }
    setExporting(true);
    try {
      const ext = ATT_EXTENSION[exportFormat];
      if (exportFormat === 'txt') downloadBlob(exportTxt(editorText), `${baseName}.${ext}`);
      else if (exportFormat === 'docx') downloadBlob(await exportDocx(editorText), `${baseName}.${ext}`);
      else if (exportFormat === 'pdf') downloadBlob(await exportPdf(editorText), `${baseName}.${ext}`);
      else if (exportFormat === 'srt') downloadBlob(exportSrt(transcription.segments), `${baseName}.${ext}`);
      else if (exportFormat === 'vtt') downloadBlob(exportVtt(transcription.segments), `${baseName}.${ext}`);
      else if (exportFormat === 'json') downloadBlob(exportJson({ ...transcription, text: editorText }), `${baseName}.${ext}`);
    } catch {
      setErrorMessage(es ? 'No se pudo crear el archivo.' : 'Could not create the file.');
    } finally {
      setExporting(false);
    }
  };

  const wordCount = editorText.trim() ? editorText.trim().split(/\s+/).length : 0;
  const charCount = editorText.length;
  const hasTimedSegments = Boolean(transcription?.segments.some((segment) =>
    Number.isFinite(segment.start) && Number.isFinite(segment.end) &&
    segment.start >= 0 && segment.end > segment.start));
  const availableFormats: AttExportFormat[] = hasProAccess
    ? ['txt', 'docx', 'pdf', ...(hasTimedSegments ? ['srt', 'vtt'] as const : []), 'json']
    : ['txt'];

  return (
    <>
      <SEO
        title={t('tools.audioToText.seoTitle')}
        description={t('tools.audioToText.seoDescription')}
        keywords={['audio to text', 'transcribe audio', 'voice to text', 'whisper', 'audio a texto', 'transcribir audio']}
        canonical="https://www.convertmyfilepro.com/audio-to-text"
        lang={es ? 'es' : 'en'}
      />
      <FAQSchema faqs={faqs(es)} />
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 text-center">
          <h1 className="mb-3 text-3xl font-bold text-[var(--color-text)] md:text-4xl">
            {t('tools.audioToText.title')}
          </h1>
          <p className="text-lg text-[var(--color-muted)]">{t('tools.audioToText.intro')}</p>
        </div>

        <Card className="space-y-5 p-5 shadow-card md:p-8">
          <div className="rounded-lg bg-[var(--color-bg)] p-3 text-sm text-[var(--color-text)]">
            <p className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--color-accent)]" />
              <span>{t('tools.audioToText.privacy')}</span>
            </p>
            <p className="mt-2 text-xs text-[var(--color-muted)]">{t('tools.audioToText.privacyModel')}</p>
            <div className="mt-3 border-t border-[var(--color-border)] pt-3">
              {hasProAccess ? (
                <p className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-amber-500" />{t('tools.audioToText.pro', { minutes: PRO_ATT_MAX_MINUTES })}</p>
              ) : (
                <p>{t('tools.audioToText.free', { minutes: FREE_ATT_MAX_MINUTES, perDay: FREE_ATT_PER_DAY })} <strong>{t('tools.audioToText.freeRemaining')} {Math.max(0, FREE_ATT_PER_DAY - used)} {t('tools.audioToText.today')}.</strong></p>
              )}
              {!hasProAccess && <p className="mt-1 text-xs text-[var(--color-muted)]">{t('tools.audioToText.freeExportOnlyTxt')}</p>}
            </div>
          </div>

          {!transcription && (
            <>
              <div
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={cn(
                  'relative border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-300',
                  isDragging
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-light)]/10'
                    : 'border-[var(--color-border)] hover:border-[var(--color-primary)] hover:bg-[var(--color-bg)]',
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept={allowedTypes}
                  className="hidden"
                  onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
                />
                <div className="flex flex-col items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-[var(--color-bg)] text-[var(--color-primary)] flex items-center justify-center">
                    <Music className="w-8 h-8" />
                  </div>
                  <div>
                    <p className="text-lg font-medium text-[var(--color-text)]">{t('common.dragDrop')}</p>
                    <p className="text-sm text-[var(--color-muted)] mt-1">{t('common.orBrowse')}</p>
                  </div>
                  <p className="text-xs text-[var(--color-muted)]">{t('tools.audioToText.fileHelp', { size: ATT_MAX_SIZE_MB })}</p>
                  <p className="text-xs text-[var(--color-muted)]">{t('tools.audioToText.whatsappHint')}</p>
                </div>
              </div>

              {(decodeError || errorMessage) && (
                <p role="alert" className="rounded-lg border border-amber-300 p-3 text-sm text-amber-700 dark:text-amber-300">{decodeError || errorMessage}</p>
              )}
              {loaded && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 p-3 bg-white dark:bg-[var(--color-card)] border border-[var(--color-border)] rounded-xl">
                    <div className="w-12 h-12 bg-[var(--color-bg)] rounded-lg flex items-center justify-center text-[var(--color-primary)]">
                      <Music className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text)] truncate">{loaded.file.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">
                        {formatFileSize(loaded.file.size)} · {t('tools.audioToText.duration')}: {formatDuration(loaded.duration)}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={handleReset} aria-label={t('common.clear')} className="text-[var(--color-muted)] hover:text-red-500">
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  <audio controls src={loaded.url} className="w-full" />

                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <Label className="mb-2 block">{t('tools.audioToText.language')}</Label>
                      <Select value={language} onValueChange={setLanguage}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">{t('tools.audioToText.autoLanguage')}</SelectItem>
                          {ATT_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                            <SelectItem key={l.code} value={l.code}>{languageLabelMap[l.code] ?? l.code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="mb-2 block">{t('tools.audioToText.quality')}</Label>
                      <Select value={quality} onValueChange={(v) => {
                        if (v === 'high' && !hasProAccess) {
                          setProModalOpen(true);
                          return;
                        }
                        setQuality(v as AttQuality);
                      }}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="fast">{t('tools.audioToText.qualityFast')}</SelectItem>
                          <SelectItem value="balanced">{t('tools.audioToText.qualityBalanced')}</SelectItem>
                          <SelectItem value="high">{t('tools.audioToText.qualityHigh')}</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="mt-1 text-xs text-[var(--color-muted)]">
                        {quality === 'fast' ? t('tools.audioToText.qualityFastHelp')
                          : quality === 'balanced' ? t('tools.audioToText.qualityBalancedHelp')
                          : t('tools.audioToText.qualityHighHelp')}
                      </p>
                    </div>
                  </div>

                  {running ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-center gap-3 text-[var(--color-primary)]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        {phase === 'downloading'
                          ? t('tools.audioToText.downloadingModel', { file: downloadFile })
                          : chunkInfo
                            ? t('tools.audioToText.chunks', { done: chunkInfo.done, total: chunkInfo.total })
                            : t('tools.audioToText.processingAudio')}
                      </div>
                      {phase === 'downloading' ? (
                        <Progress value={downloadPct} className="h-2" />
                      ) : (
                        chunkInfo && <Progress value={(chunkInfo.done / Math.max(1, chunkInfo.total)) * 100} className="h-2" />
                      )}
                      <Button variant="outline" onClick={handleCancel} className="w-full">
                        <X className="mr-2 h-4 w-4" />{t('tools.audioToText.cancel')}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <Button onClick={() => void handleTranscribe()} className="flex-1 bg-[var(--color-accent)] text-white">
                        <FileText className="mr-2 h-4 w-4" />{t('tools.audioToText.start')}
                      </Button>
                      <Button variant="outline" onClick={handleReset}>
                        <RotateCcw className="mr-2 h-4 w-4" />{t('common.clear')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {transcription && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{t('tools.audioToText.editorTitle')}</h2>
                {transcription.language && (
                  <span className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
                    <Languages className="h-3.5 w-3.5" />
                    {t('tools.audioToText.detectedLanguage', { lang: transcription.language })}
                  </span>
                )}
              </div>

              <Textarea
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                rows={13}
                className="font-mono text-sm"
                aria-label={t('tools.audioToText.editorLabel')}
              />
              {!editorText.trim() && <p className="text-sm text-amber-700">{t('tools.audioToText.empty')}</p>}

              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-muted)]">
                <span>{t('tools.audioToText.words', { count: wordCount })}</span>
                <span>{t('tools.audioToText.chars', { count: charCount })}</span>
                {webgpu && <span className="rounded bg-green-100 dark:bg-green-900/30 px-2 py-0.5 text-green-700 dark:text-green-300">WebGPU</span>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void handleCopy()} variant="outline" disabled={!editorText.trim()}>
                  {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied ? t('tools.audioToText.copied') : t('tools.audioToText.copy')}
                </Button>
              </div>

              <div className="rounded-lg bg-[var(--color-bg)] p-3">
                <Label htmlFor="att-export" className="mb-2 block">{t('tools.audioToText.exportSelect')}</Label>
                <Select value={exportFormat} onValueChange={(v) => setExportFormat(v as AttExportFormat)}>
                  <SelectTrigger id="att-export"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {availableFormats.map((f) => (
                      <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                  {hasProAccess && !hasTimedSegments && (
                    <p className="mt-2 text-xs text-[var(--color-muted)]">{t('tools.audioToText.noTimestamps')}</p>
                  )}
                <Button onClick={() => void handleExport()} disabled={!editorText.trim() || exporting} className="mt-3 w-full bg-[var(--color-accent)] text-white">
                  {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}{t('tools.audioToText.download')} .{ATT_EXTENSION[exportFormat]}
                </Button>
              </div>

              {!hasProAccess && (
                <p className="text-xs text-[var(--color-muted)]">{t('tools.audioToText.freeExportOnlyTxt')}</p>
              )}

              <Button variant="outline" className="w-full" onClick={handleReset}>
                <RotateCcw className="mr-2 h-4 w-4" />{t('tools.audioToText.again')}
              </Button>
            </div>
          )}
        </Card>

        <FAQ items={faqs(es)} includeSchema={false} />
        <ProModal open={proModalOpen} onOpenChange={setProModalOpen} trigger="general" />
      </div>
    </>
  );
};
function faqs(isSpanish: boolean) {
  return isSpanish
    ? [
        { question: '¿Cómo se procesa mi audio?', answer: 'Tu audio se decodifica y transcribe completamente en tu dispositivo mediante el modelo Whisper. No subimos tus archivos a ningún servidor.' },
        { question: '¿Necesito descargar algo?', answer: 'La primera vez que transcribes, el navegador descarga el modelo de IA (Whisper) y lo guarda en caché. Después, la transcripción funciona sin volver a descargarlo.' },
        { question: '¿Qué idiomas soporta?', answer: 'Detección automática y selección manual de español, catalán, inglés, alemán, francés, italiano y portugués. Se mantiene el idioma original sin traducir.' },
        { question: '¿Puedo transcribir notas de voz de WhatsApp?', answer: 'Sí. Los audios de voz de WhatsApp (formato OGG/OPUS) se transcriben directamente, sin salir de tu dispositivo.' },
        { question: '¿Cuánto dura mi transcripción gratis?', answer: 'El plan gratuito permite hasta 5 minutos por archivo y 2 transcripciones al día. PRO amplía a 60 minutos por archivo sin límite diario.' },
      ]
    : [
        { question: 'How is my audio processed?', answer: 'Your audio is decoded and transcribed entirely on your device using the Whisper model. We never upload your files to a server.' },
        { question: 'Do I need to download anything?', answer: 'On your first transcription the browser downloads the AI model (Whisper) and caches it. After that it works without re-downloading.' },
        { question: 'Which languages are supported?', answer: 'Automatic detection and manual selection of Spanish, Catalan, English, German, French, Italian and Portuguese. The original language is kept without translating.' },
        { question: 'Can I transcribe WhatsApp voice messages?', answer: 'Yes. WhatsApp voice messages (OGG/OPUS format) are transcribed directly, without leaving your device.' },
        { question: 'How long can I transcribe for free?', answer: 'The free plan allows up to 5 minutes per file and 2 transcriptions per day. PRO increases it to 60 minutes per file with no daily limit.' },
      ];
}

export default AudioToText;
