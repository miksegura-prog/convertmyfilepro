/**
 * Exportadores de la transcripción (Audio to Text).
 * TXT y JSON son triviales. DOCX reutiliza el generador de Word de OCR.
 * SRT y VTT usan marcas de tiempo reales emitidas por el motor (nunca inventadas).
 * PDF genera un documento limpio con pdf-lib.
 */
import JSZip from 'jszip';
import type { AttSegment, AttTranscription } from './types';

export type AttExportFormat = 'txt' | 'docx' | 'pdf' | 'srt' | 'vtt' | 'json';

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

/** Convierte segundos a HH:MM:SS,mmm (SRT) usando los tiempos reales. */
function toSrtTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
  const total = Math.floor(clamped);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(ms).padStart(3, '0')}`;
}

/** Convierte segundos a HH:MM:SS.mmm (VTT). */
function toVttTime(seconds: number): string {
  return toSrtTime(seconds).replace(',', '.');
}

export function exportTxt(text: string): Blob {
  return new Blob([text], { type: 'text/plain;charset=utf-8' });
}

/** Mismo generador de DOCX que OCR (JSZip) para un documento Word editable. */
export async function exportDocx(text: string): Promise<Blob> {
  const zip = new JSZip();
  const esc = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n')
    .map((line) => '<w:p><w:r><w:t xml:space="preserve">' + esc(line) + '</w:t></w:r></w:p>')
    .join('');

  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>');
  zip.folder('_rels')!.file('.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>');
  zip.folder('word')!.file('document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + paragraphs + '<w:sectPr/></w:body></w:document>');
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function exportSrt(segments: AttSegment[]): Blob {
  const body = segments
    .filter((seg) => Number.isFinite(seg.start) && Number.isFinite(seg.end) && seg.start >= 0 && seg.end > seg.start)
    .map((seg, index) =>
      `${index + 1}\n${toSrtTime(seg.start)} --> ${toSrtTime(seg.end)}\n${seg.text}\n`)
    .join('\n');
  return new Blob([body], { type: 'application/x-subrip;charset=utf-8' });
}

export function exportVtt(segments: AttSegment[]): Blob {
  const cues = segments
    .filter((seg) => Number.isFinite(seg.start) && Number.isFinite(seg.end) && seg.start >= 0 && seg.end > seg.start)
    .map((seg) =>
      `${toVttTime(seg.start)} --> ${toVttTime(seg.end)}\n${seg.text}\n`)
    .join('\n');
  return new Blob(['WEBVTT\n\n' + cues], { type: 'text/vtt;charset=utf-8' });
}

/** JSON con el texto completo y los segmentos con marcas de tiempo reales. */
export function exportJson(transcription: AttTranscription): Blob {
  const payload = {
    text: transcription.text,
    language: transcription.language,
    segments: transcription.segments,
    generatedBy: 'ConvertMyFilePro Audio to Text',
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
}

/** Extensión de archivo para cada formato de exportación. */
export const ATT_EXTENSION: Record<AttExportFormat, string> = {
  txt: 'txt',
  docx: 'docx',
  pdf: 'pdf',
  srt: 'srt',
  vtt: 'vtt',
  json: 'json',
};

/** PDF limpio con pdf-lib (texto plano con saltos de párrafo). */
export async function exportPdf(text: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  let page = doc.addPage([595, 842]); // A4 vertical
  const { width, height } = page.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const margin = 56;
  const fontSize = 11;
  const lineHeight = fontSize * 1.5;
  let y = height - margin;

  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  for (const line of lines) {
    const wrapped = wrapText(line, font, fontSize, width - margin * 2);
    for (let i = 0; i < wrapped.length; i++) {
      if (y <= margin) {
        page = doc.addPage([595, 842]);
        y = height - margin;
      }
      page.drawText(wrapped[i], { x: margin, y, size: fontSize, font, color: rgb(0.09, 0.2, 0.24) });
      y -= lineHeight;
    }
    y -= fontSize * 0.4; // espacio entre párrafos.
    if (y <= margin) {
      page = doc.addPage([595, 842]);
      y = height - margin;
    }
  }

  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

function wrapText(
  text: string,
  font: { widthOfTextAtSize(t: string, s: number): number },
  size: number,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? current + ' ' + word : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}