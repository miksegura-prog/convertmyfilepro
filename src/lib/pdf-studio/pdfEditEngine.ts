// pdfEditEngine.ts — Motor de edición REAL de texto PDF para el navegador (v2 · runs).
// Tokeniza el content stream, agrupa las mostraciones (Tj/TJ) en "runs" contiguos por
// línea y fuente, decodifica cada run con la codificación ORIGINAL de su fuente
// (ToUnicode del documento, WinAnsi o MacRoman), localiza el texto del usuario aunque
// esté fragmentado en varios operadores/objetos y reescribe SOLO ese run con
// `[ nuevo ajuste ] TJ`, conservando la posición del resto de la línea mediante la
// compensación de ancho. No usa rectángulos blancos ni superposiciones.
import {
  PDFDocument, PDFName, PDFArray, PDFDict, PDFRawStream, PDFObject, PDFRef, PDFStream,
  StandardFonts, decodePDFRawStream, rgb,
} from 'pdf-lib';
import * as fontkitNs from '@pdf-lib/fontkit';
const fontkit: any = (fontkitNs as any).default ?? fontkitNs;

/* Sustitutos de Buffer (latin1) para el navegador */
function latin1Encode(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xFF;
  return out;
}
function latin1Decode(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

/* ---------------- WinAnsi ---------------- */
const SPECIALS: Record<number, string> = {
  0x80: '\u20AC', 0x82: '\u201A', 0x83: '\u0192', 0x84: '\u201E', 0x85: '\u2026',
  0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02C6', 0x89: '\u2030', 0x8A: '\u0160',
  0x8B: '\u2039', 0x8C: '\u0152', 0x8E: '\u017D', 0x91: '\u2018', 0x92: '\u2019',
  0x93: '\u201C', 0x94: '\u201D', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014',
  0x98: '\u02DC', 0x99: '\u2122', 0x9A: '\u0161', 0x9B: '\u203A', 0x9C: '\u0153',
  0x9E: '\u017E', 0x9F: '\u0178',
};
const SPECIALS_REV = new Map(Object.entries(SPECIALS).map(([b, ch]) => [ch, Number(b)]));

export function winAnsiEncode(str: string): Uint8Array {
  const out: number[] = [];
  for (const ch of str) {
    const c = ch.codePointAt(0) as number;
    if (c < 0x80) out.push(c);
    else if (SPECIALS_REV.has(ch)) out.push(SPECIALS_REV.get(ch) as number);
    else if (c >= 0xA0 && c <= 0xFF) out.push(c);
    else throw new Error(`Carácter no representable en WinAnsi: U+${c.toString(16)}`);
  }
  return Uint8Array.from(out);
}

export function winAnsiDecode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : (SPECIALS[b] ?? String.fromCharCode(b));
  return s;
}

/* ---------------- MacRoman (fuentes simples con /MacRomanEncoding) ---------------- */
const MACROMAN = new Map<string, string>(Object.entries({
  '80': '\u00C4', '81': '\u00C5', '82': '\u00C7', '83': '\u00C9', '84': '\u00D1', '85': '\u00D6',
  '86': '\u00DC', '87': '\u00E1', '88': '\u00E0', '89': '\u00E2', '8A': '\u00E4', '8B': '\u00E3',
  '8C': '\u00E5', '8D': '\u00E7', '8E': '\u00E9', '8F': '\u00E8', '90': '\u00EA', '91': '\u00EB',
  '92': '\u00ED', '93': '\u00EC', '94': '\u00EE', '95': '\u00EF', '96': '\u00F1', '97': '\u00F3',
  '98': '\u00F2', '99': '\u00F4', '9A': '\u00F6', '9B': '\u00F5', '9C': '\u00FA', '9D': '\u00F9',
  '9E': '\u00FB', '9F': '\u00FC', 'A0': '\u2020', 'A1': '\u00B0', 'A2': '\u00A2', 'A3': '\u00A3',
  'A4': '\u00A7', 'A5': '\u2022', 'A6': '\u00B6', 'A7': '\u00DF', 'A8': '\u00AE', 'A9': '\u00A9',
  'AA': '\u2122', 'AB': '\u00B4', 'AC': '\u00A8', 'AD': '\u2260', 'AE': '\u00C6', 'AF': '\u00D8',
  'B0': '\u221E', 'B1': '\u00B1', 'B2': '\u2264', 'B3': '\u2265', 'B4': '\u00A5', 'B5': '\u00B5',
  'B6': '\u2202', 'B7': '\u2211', 'B8': '\u220F', 'B9': '\u03C0', 'BA': '\u222B', 'BB': '\u00AA',
  'BC': '\u00BA', 'BD': '\u03A9', 'BE': '\u00E6', 'BF': '\u00F8', 'C0': '\u00BF', 'C1': '\u00A1',
  'C2': '\u00AC', 'C3': '\u221A', 'C4': '\u0192', 'C5': '\u2248', 'C6': '\u2206', 'C7': '\u00AB',
  'C8': '\u00BB', 'C9': '\u2026', 'CA': '\u00A0', 'CB': '\u00C0', 'CC': '\u00C3', 'CD': '\u00D5',
  'CE': '\u0152', 'CF': '\u0153', 'D0': '\u2013', 'D1': '\u2014', 'D2': '\u201C', 'D3': '\u201D',
  'D4': '\u2018', 'D5': '\u2019', 'D6': '\u00F7', 'D7': '\u25CA', 'D8': '\u00FF', 'D9': '\u0178',
  'DA': '\u2044', 'DB': '\u20AC', 'DC': '\u2039', 'DD': '\u203A', 'DE': '\uFB01', 'DF': '\uFB02',
  'E0': '\u2021', 'E1': '\u00B7', 'E2': '\u201A', 'E3': '\u201E', 'E4': '\u2030', 'E5': '\u00C2',
  'E6': '\u00CA', 'E7': '\u00C1', 'E8': '\u00CB', 'E9': '\u00C8', 'EA': '\u00CD', 'EB': '\u00CE',
  'EC': '\u00CF', 'ED': '\u00CC', 'EE': '\u00D3', 'EF': '\u00D4', 'F0': '\uF8FF', 'F1': '\u00D2',
  'F2': '\u00DA', 'F3': '\u00DB', 'F4': '\u00D9', 'F5': '\u0131', 'F6': '\u02C6', 'F7': '\u02DC',
  'F8': '\u00AF', 'F9': '\u02D8', 'FA': '\u02D9', 'FB': '\u02DA', 'FC': '\u00B8', 'FD': '\u02DD',
  'FE': '\u02DB', 'FF': '\u02C7',
}));
const MACROMAN_REV = new Map<string, number>();
for (const [b, ch] of MACROMAN) if (!MACROMAN_REV.has(ch)) MACROMAN_REV.set(ch, parseInt(b, 16));

function macromanEncode(str: string): Uint8Array {
  const out: number[] = [];
  for (const ch of str) {
    const c = ch.codePointAt(0) as number;
    if (c < 0x80) out.push(c);
    else if (MACROMAN_REV.has(ch)) out.push(MACROMAN_REV.get(ch) as number);
    else throw new Error(`Carácter no representable en MacRoman: U+${c.toString(16)}`);
  }
  return Uint8Array.from(out);
}
function macromanDecode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : (MACROMAN.get(b.toString(16).toUpperCase()) ?? String.fromCharCode(b));
  return s;
}

/* ---------------- bytes / hex / cadenas PDF ---------------- */
const bytesToHex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();

function escapePdfString(bytes: Uint8Array): string {
  let out = '(';
  for (const b of bytes) {
    if (b === 40 || b === 41 || b === 92) out += '\\' + String.fromCharCode(b);
    else if (b === 10) out += '\\n';
    else if (b === 13) out += '\\r';
    else if (b === 9) out += '\\t';
    else out += String.fromCharCode(b);
  }
  return out + ')';
}

const fmtNum = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
};

/* ---------------- tokenizador de content stream ---------------- */
const NUM_RE = /^-?\d*\.?\d+(?:[eE][-+]?\d+)?/;
const OP_NAME_RE = /^[A-Za-z]+\*?/;

interface Tok { t: string; start: number; end: number; bytes?: Uint8Array; v?: number; value?: string; items?: Array<{ t: string; v?: number; bytes?: Uint8Array }>; }

function scanString(content: string, i: number): { bytes: Uint8Array; end: number } {
  const out: number[] = [];
  let k = i + 1;
  let depth = 1;
  while (k < content.length) {
    const c = content[k];
    if (c === '\\') { const e = escByte(content, k); out.push(e.byte); k = e.next; continue; }
    if (c === '(') { depth++; out.push(40); k++; continue; }
    if (c === ')') { depth--; if (depth === 0) { k++; break; } out.push(41); k++; continue; }
    out.push(content.charCodeAt(k)); k++;
  }
  return { bytes: Uint8Array.from(out), end: k };
}

function escByte(content: string, i: number): { byte: number; next: number } {
  const c0 = content[i + 1];
  let value: number;
  let next: number;
  switch (c0) {
    case 'n': value = 10; next = i + 2; break;
    case 'r': value = 13; next = i + 2; break;
    case 't': value = 9; next = i + 2; break;
    case 'b': value = 8; next = i + 2; break;
    case 'f': value = 12; next = i + 2; break;
    case '(': value = 40; next = i + 2; break;
    case ')': value = 41; next = i + 2; break;
    case '\\': value = 92; next = i + 2; break;
    default:
      if (c0 && /[0-7]/.test(c0)) {
        let oct = c0;
        let k = i + 2;
        while (oct.length < 3 && content[k] && /[0-7]/.test(content[k])) { oct += content[k]; k++; }
        value = parseInt(oct, 8) & 0xFF;
        next = k;
      } else {
        value = (c0 || '').charCodeAt(0) & 0xFF;
        next = i + 2;
      }
  }
  return { byte: value, next };
}

function scanHex(content: string, i: number): { bytes: Uint8Array; end: number } {
  let hex = '';
  let k = i + 1;
  while (k < content.length && content[k] !== '>') {
    const c = content[k];
    if (/[0-9A-Fa-f]/.test(c)) hex += c;
    k++;
  }
  if (content[k] === '>') k++;
  if (hex.length % 2) hex = hex.slice(0, -1);
  const bytes = new Uint8Array(hex.length / 2);
  for (let n = 0; n < bytes.length; n++) bytes[n] = parseInt(hex.substr(n * 2, 2), 16);
  return { bytes, end: k };
}

function tokenizeContent(content: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = content.length;
  while (i < n) {
    const ch = content[i];
    if (ch === '%') {
      while (i < n && content[i] !== '\n' && content[i] !== '\r') i++;
      continue;
    }
    if (/[ \t\r\n\f]/.test(ch)) { i++; continue; }
    if (ch === '(') {
      const s = scanString(content, i);
      toks.push({ t: 'str', start: i, end: s.end, bytes: s.bytes });
      i = s.end;
      continue;
    }
    if (ch === '<' && content[i + 1] !== '<') {
      const s = scanHex(content, i);
      toks.push({ t: 'hex', start: i, end: s.end, bytes: s.bytes });
      i = s.end;
      continue;
    }
    if (ch === '/') {
      const start = i; i++;
      while (i < n && !/[ \t\r\n\f()<>\[\]%]/.test(content[i] ?? '')) i++;
      toks.push({ t: 'name', start, end: i, value: content.slice(start + 1, i) });
      continue;
    }
    if (ch === '[') {
      const start = i; i++;
      const items: Array<{ t: string; v?: number; bytes?: Uint8Array }> = [];
      while (i < n) {
        const c = content[i];
        if (c === ']') { i++; break; }
        if (/[ \t\r\n\f]/.test(c)) { i++; continue; }
        if (c === '(') {
          const s = scanString(content, i);
          items.push({ t: 'str', bytes: s.bytes });
          i = s.end;
          continue;
        }
        if (c === '<') {
          const s = scanHex(content, i);
          items.push({ t: 'hex', bytes: s.bytes });
          i = s.end;
          continue;
        }
        const mm: RegExpMatchArray | null = content.slice(i).match(NUM_RE);
        if (mm) { items.push({ t: 'num', v: parseFloat(mm[0]) }); i += mm[0].length; continue; }
        i++;
      }
      toks.push({ t: 'arr', start, end: i, items });
      continue;
    }
    const mm = content.slice(i).match(OP_NAME_RE);
    if (mm) {
      toks.push({ t: 'op', start: i, end: i + mm[0].length, value: mm[0] });
      i += mm[0].length;
      continue;
    }
    const mm2 = content.slice(i).match(NUM_RE);
    if (mm2) {
      toks.push({ t: 'num', start: i, end: i + mm2[0].length, v: parseFloat(mm2[0]) });
      i += mm2[0].length;
      continue;
    }
    i++;
  }
  return toks;
}

/* ---------------- streams ---------------- */
function streamBytes(stream: any): Uint8Array {
  if (stream instanceof PDFRawStream) {
    const filter = stream.dict ? stream.dict.get(PDFName.of('Filter')) : null;
    const raw = stream.contents ?? (typeof stream.getContents === 'function' ? stream.getContents() : null);
    if (!filter) return raw instanceof Uint8Array ? raw : latin1Encode(String(raw ?? ''));
    const dec = decodePDFRawStream(stream).decode();
    return dec instanceof Uint8Array ? dec : latin1Encode(String(dec));
  }
  if (typeof stream.getContentsString === 'function') {
    return latin1Encode(stream.getContentsString());
  }
  if (typeof stream.getContents === 'function') {
    const c = stream.getContents();
    return typeof c === 'string' ? latin1Encode(c) : new Uint8Array(c);
  }
  throw new Error('Tipo de stream no soportado: ' + (stream && stream.constructor && stream.constructor.name));
}

// /Contents puede ser un stream o un array (incluso indirecto). Los streams
// de un array se interpretan como una sola secuencia: BT, Tf, matrices y
// estado gráfico pueden empezar en un elemento y continuar en otro.
function pageContent(page: any): string {
  const ctx = page.node.context;
  const value = page.node.get(PDFName.of('Contents'));
  if (!value) return '';
  const resolved = ctx.lookup(value);
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [value];
  return refs.map((ref: any) => latin1Decode(streamBytes(ctx.lookup(ref)))).join('\n');
}

function writePageContent(page: any, content: string) {
  const ctx = page.node.context;
  // Un nuevo stream por página evita modificar un stream compartido por otra página.
  const ref = ctx.register(ctx.flateStream(latin1Encode(content)));
  page.node.set(PDFName.of('Contents'), ref);
}

/* ---------------- fuentes: nombres y tablas ---------------- */
const STANDARD_KEY: Record<string, string> = {
  'Helvetica': 'Helvetica', 'Helvetica-Bold': 'HelveticaBold',
  'Helvetica-Oblique': 'HelveticaOblique', 'Helvetica-BoldOblique': 'HelveticaBoldOblique',
  'Times-Roman': 'TimesRoman', 'Times-Bold': 'TimesRomanBold', 'Times-Italic': 'TimesRomanItalic',
  'Times-BoldItalic': 'TimesRomanBoldItalic', 'Courier': 'Courier', 'Courier-Bold': 'CourierBold',
  'Courier-Oblique': 'CourierOblique', 'Courier-BoldOblique': 'CourierBoldOblique',
  'Symbol': 'Symbol', 'ZapfDingbats': 'ZapfDingbats',
};

function nameOf(obj: any): string {
  if (!obj) return '';
  if (typeof obj.code === 'string') return obj.code;
  const s = typeof obj.asString === 'function' ? obj.asString() : String(obj);
  return s.replace(/^\//, '');
}

const utf16FromHex = (hex: string) => {
  let s = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCodePoint(parseInt(hex.substr(i, 4), 16));
  return s;
};

function parseToUnicode(text: string): Map<number, string> {
  const g2u = new Map<number, string>();
  let m: RegExpExecArray | null;
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = bfcharRe.exec(text))) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRe.exec(m[1]))) {
      if (!g2u.has(parseInt(p[1], 16))) g2u.set(parseInt(p[1], 16), utf16FromHex(p[2]));
    }
  }
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(text))) {
    // Parse scalar and array destinations in one pass. A separate scalar
    // regex can accidentally interpret the Unicode values inside an array
    // as source-code ranges and poison the map before the array is decoded.
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g;
    let p: RegExpExecArray | null;
    while ((p = rangeRe.exec(m[1]))) {
      const a = parseInt(p[1], 16);
      const b = parseInt(p[2], 16);
      // This engine handles one- and two-byte character codes.
      if (a > b || b > 0xffff) continue;
      if (p[4] !== undefined) {
        const dsts = p[4].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        for (let g = a, i = 0; g <= b && i < dsts.length; g++, i++) {
          const hex = dsts[i].slice(1, -1);
          if (hex.length % 4 === 0 && !g2u.has(g)) g2u.set(g, utf16FromHex(hex));
        }
      } else {
        const hex = p[3];
        if (!hex || hex.length % 4 !== 0) continue;
        // A scalar destination is an incrementing big-endian byte string,
        // not necessarily a single Unicode code point (e.g. surrogate pairs).
        const first = BigInt('0x' + hex);
        for (let g = a; g <= b; g++) {
          const dst = (first + BigInt(g - a)).toString(16);
          if (dst.length > hex.length) break;
          if (!g2u.has(g)) g2u.set(g, utf16FromHex(dst.padStart(hex.length, '0')));
        }
      }
    }
  }
  return g2u;
}

function parseSimpleWidths(fdict: any, ctx: any): Map<number, number> {
  const first = fdict.get(PDFName.of('FirstChar'))?.asNumber?.() ?? 0;
  const map = new Map<number, number>();
  const wRef = fdict.get(PDFName.of('Widths'));
  if (!wRef) return map;
  try {
    const arr = ctx.lookup(wRef);
    arr.asArray().forEach((e: any, i: number) => {
      const w = ctx.lookup(e).asNumber?.();
      if (typeof w === 'number') map.set(first + i, w);
    });
  } catch { /* mapa vacío */ }
  return map;
}

interface FontEncoder {
  custom: boolean;
  identityHorizontal?: boolean;
  codeWidth: number;
  base: string;
  encName: string;
  decode: (bytes: Uint8Array) => string;
  encode: (str: string) => Uint8Array;
  widthUnits1000: (str: string) => number;
  widthCode1000?: (bytes: Uint8Array) => number;
  width: (str: string, size: number) => number;
}

// Codificador CID (Type0): invierte ToUnicode (unicode→CID) y usa /W + /DW del
// descendiente para medir. Solo admite glifos presentes en el subset.
function buildCidEncoderFromTables(fdict: any, dfd: any, ctx: any, base: string): FontEncoder | null {
  const res = (v: any) => (!v ? null : (typeof v.asNumber === 'function' || typeof v.asArray === 'function' ? v : ctx.lookup(v)));
  const tu = res(fdict.get(PDFName.of('ToUnicode')));
  if (!tu) return null;
  const text = latin1Decode(streamBytes(tu));
  const g2u = parseToUnicode(text);
  const u2g = new Map<string, number>();
  const encNm = (fdict.get(PDFName.of('Encoding'))?.asString?.()) ?? (fdict.get(PDFName.of('Encoding'))?.code ?? '');
  let codeWidth = /Identity|^Uni|GB|CNS|JIS|KSC|-H$|-V$/.test(encNm) ? 2 : 1;
  if (codeWidth === 1) {
    for (const g of g2u.keys()) { if (g > 0xFF) { codeWidth = 2; break; } }
  }
  for (const [g, s] of g2u) if (!u2g.has(s)) u2g.set(s, g);
  if (!u2g.size) return null;

  let dw = 1000;
  const dwNum = res(dfd.get(PDFName.of('DW')))?.asNumber?.();
  if (typeof dwNum === 'number' && dwNum > 0) dw = dwNum;
  const widths = new Map<number, number>();
  const wVal = res(dfd.get(PDFName.of('W')));
  if (wVal && typeof wVal.asArray === 'function') {
    const els = wVal.asArray().map((e: any) => res(e));
    for (let i = 0; i < els.length;) {
      const a = els[i]?.asNumber?.();
      if (a == null) { i++; continue; }
      const second = res(els[i + 1]);
      if (second && typeof second.asArray === 'function') {
        second.asArray().forEach((e: any, k: number) => {
          const w = res(e)?.asNumber?.();
          if (typeof w === 'number') widths.set(a + k, w);
        });
        i += 2;
      } else {
        const b = second?.asNumber?.();
        const w = res(els[i + 2])?.asNumber?.();
        if (b != null && w != null) {
          for (let g = a; g <= b; g++) widths.set(g, w);
          i += 3;
        } else i++;
      }
    }
  }
  const glyphWidth = (g: number | undefined) => (typeof g === 'number' ? (widths.get(g) ?? dw) : dw);
  const codeBytes = (g: number) => (codeWidth === 1 ? [g & 0xFF] : [(g >> 8) & 0xFF, g & 0xFF]);
  const decode = (bytes: Uint8Array) => {
    let s = '';
    const bw = codeWidth;
    for (let i = 0; i + bw <= bytes.length; i += bw) {
      const g = bw === 1 ? bytes[i] : ((bytes[i] << 8) | bytes[i + 1]);
      s += g2u.get(g) ?? '\uFFFD';
    }
    return s;
  };
  const widthOf = (str: string): number => {
    let units = 0;
    for (const ch of str) {
      const g = u2g.get(ch);
      units += typeof g === 'number' ? glyphWidth(g) : dw;
    }
    return units;
  };
  return {
    custom: true,
    identityHorizontal: /(?:^|\/)Identity-H$/.test(encNm),
    widthCode1000: (bytes) => glyphWidth(codeWidth === 2 ? (bytes[0] << 8) | bytes[1] : bytes[0]),
    codeWidth,
    base,
    encName: `ToUnicode(${codeWidth}B)`,
    decode,
    encode: (str: string) => {
      const out: number[] = [];
      for (const ch of str) {
        const g = u2g.get(ch);
        if (g === undefined) throw new Error(`glifo no disponible en la fuente embebida subset: \"${ch}\"`);
        out.push(...codeBytes(g));
      }
      return Uint8Array.from(out);
    },
    widthUnits1000: widthOf,
    width: (str: string, size: number) => (widthOf(str) * size) / 1000,
  };
}

// Codificador para fuentes SIMPLES (Type1 / TrueType de 1 byte): respeta la
// codificación ORIGINAL del documento (ToUnicode, MacRoman o WinAnsi). Si `fk`
// trae el programa embebido, valida que los glifos existan en el subset y usa sus
// avances reales cuando /Widths falte o valga 0.
function buildSimpleEncoder(fdict: any, ctx: any, base: string, stdFont: any, fk: any, log: (s: string) => void): FontEncoder {
  const encObj = fdict.get(PDFName.of('Encoding'));
  let encName = '';
  if (encObj && typeof encObj.asString === 'function') encName = encObj.asString();
  else if (encObj && typeof encObj.code === 'string') encName = encObj.code;
  else if (encObj) encName = 'dict';

  let g2u: Map<number, string> | null = null;
  let codeWidth = 1;
  const tuRef = fdict.get(PDFName.of('ToUnicode'));
  if (tuRef) {
    try {
      const tu = ctx.lookup(tuRef);
      const text = latin1Decode(streamBytes(tu));
      g2u = parseToUnicode(text);
      for (const g of g2u.keys()) { if (g > 0xFF) { codeWidth = 2; break; } }
    } catch (err) {
      log(`  [!] ToUnicode ilegible de "${base}": ${String((err && (err as Error).message) || err).slice(0, 60)}`);
    }
  }
  const widthsByCode = parseSimpleWidths(fdict, ctx);

  const decodeFn = g2u
    ? (bytes: Uint8Array): string => {
        let s = '';
        const bw = codeWidth;
        for (let i = 0; i + bw <= bytes.length; i += bw) {
          const g = bw === 1 ? bytes[i] : ((bytes[i] << 8) | bytes[i + 1]);
          s += g2u?.get(g) ?? (bw === 1 && bytes[i] >= 32 && bytes[i] < 127 ? String.fromCharCode(bytes[i]) : '\uFFFD');
        }
        return s;
      }
    : (encName.includes('MacRoman') ? macromanDecode : winAnsiDecode);

  const encodeFn = g2u
    ? (str: string): Uint8Array => {
        const u2g = new Map<string, number>();
        for (const [g, s] of g2u!) if (!u2g.has(s)) u2g.set(s, g);
        const out: number[] = [];
        for (const ch of str) {
          const g = u2g.get(ch);
          if (g === undefined) throw new Error(`glifo no disponible en la fuente embebida: \"${ch}\"`);
          if (codeWidth === 1) out.push(g & 0xFF);
          else out.push((g >> 8) & 0xFF, g & 0xFF);
        }
        return Uint8Array.from(out);
      }
    : (str: string): Uint8Array => {
        const enc = encName.includes('MacRoman') ? macromanEncode : winAnsiEncode;
        const bytes = enc(str);
        if (fk) {
          for (const ch of str) {
            const cp = ch === ' ' ? 32 : (ch.codePointAt(0) as number);
            const g = fk.glyphForCodePoint(cp);
            const ok = !!g && g.id !== undefined && g.id !== 0;
            if (!ok) throw new Error(`glifo no disponible en la fuente embebida subset: \"${ch}\"`);
          }
        }
        return bytes;
      };

  const fkGlyphW = (cp: number): number | null => {
    if (!fk) return null;
    try {
      const g = fk.glyphForCodePoint(cp);
      if (g && typeof g.advanceWidth === 'number' && g.id !== 0) return g.advanceWidth;
    } catch { /* noop */ }
    return null;
  };

  const widthUnits1000 = (str: string): number => {
    try {
      const bytes = encodeFn(str);
      const bw = codeWidth;
      let units = 0;
      for (let i = 0; i + bw <= bytes.length; i += bw) {
        const g = bw === 1 ? bytes[i] : ((bytes[i] << 8) | bytes[i + 1]);
        let w = widthsByCode.get(g) ?? 0;
        if (!w || !isFinite(w)) w = fkGlyphW(g) ?? 0;
        if (!w && stdFont) {
          try { w = stdFont.widthOfTextAtSize(decodeFn(bytes.slice(i, i + bw)), 1000); }
          catch { /* carácter no soportado por la fuente de medición */ }
        }
        if (!w) w = 500;
        units += w;
      }
      return units;
    } catch { /* cae al estándar */ }
    if (stdFont) {
      try {
        const u = stdFont.widthOfTextAtSize(str, 1000);
        if (u > 0) return u;
      } catch { /* por defecto */ }
    }
    return str.length * 500;
  };

  return {
    custom: false,
    codeWidth,
    base,
    encName: encName || (g2u ? `ToUnicode(${codeWidth}B)` : 'WinAnsi'),
    decode: decodeFn,
    encode: encodeFn,
    widthUnits1000,
    widthCode1000: (bytes) => widthsByCode.get(codeWidth === 2 ? (bytes[0] << 8) | bytes[1] : bytes[0]) ?? NaN,
    width: (str: string, size: number) => (widthUnits1000(str) * size) / 1000,
  };
}

async function buildPageEncoders(
  _doc: PDFDocument,
  page: any,
  scratch: PDFDocument,
  scratchFonts: Map<string, any>,
  log: (s: string) => void,
): Promise<Record<string, FontEncoder>> {
  const ctx = page.node.context;
  let res: any = null;
  let node: any = page.node;
  for (let hop = 0; hop < 6 && node; hop++) {
    const r = node.get(PDFName.of('Resources'));
    if (r) { res = ctx.lookup(r); break; }
    const parent = node.get(PDFName.of('Parent'));
    node = parent ? ctx.lookup(parent) : null;
  }
  return buildResourceEncoders(ctx, res, scratch, scratchFonts, log);
}

async function buildResourceEncoders(ctx: any, res: any, scratch: PDFDocument,
  scratchFonts: Map<string, any>, log: (s: string) => void): Promise<Record<string, FontEncoder>> {
  const encoders: Record<string, FontEncoder> = {};
  if (!res || typeof res.get !== 'function') return encoders;
  const fval = res.get(PDFName.of('Font'));
  const fonts = fval ? ctx.lookup(fval) : null;
  if (!fonts || typeof fonts.entries !== 'function') return encoders;

  for (const [k, fr] of fonts.entries()) {
    const fname = nameOf(k);
    const fdict = ctx.lookup(fr);
    if (!fdict || typeof fdict.get !== 'function') continue;
    const subtype = nameOf(fdict.get(PDFName.of('Subtype')));
    const baseRaw = nameOf(fdict.get(PDFName.of('BaseFont')));
    const base = baseRaw.replace(/^[A-Z]{6}\+/, '');

    if (subtype === 'Type0') {
      const dfRef = fdict.get(PDFName.of('DescendantFonts'));
      const df = dfRef ? ctx.lookup(dfRef) : null;
      const first = df && typeof df.asArray === 'function' ? df.asArray()[0] : null;
      const dfd = first ? ctx.lookup(first) : null;
      const enc = buildCidEncoderFromTables(fdict, dfd, ctx, base);
      if (enc) encoders[fname] = enc;
      else log(`  [!] Type0 "${base}": sin ToUnicode utilizable → no editable de forma nativa`);
    } else if (subtype === 'Type1' || subtype === 'TrueType') {
      const key = STANDARD_KEY[base];
      const stdKey = key ?? 'Helvetica';
      let sf = scratchFonts.get(stdKey);
      if (!sf) { sf = await scratch.embedFont((StandardFonts as any)[stdKey]); scratchFonts.set(stdKey, sf); }
      let fk: any = null;
      try {
        const fdrRef = fdict.get(PDFName.of('FontDescriptor'));
        const fdr = fdrRef ? ctx.lookup(fdrRef) : null;
        const ffRef = fdr ? fdr.get(PDFName.of('FontFile2')) ?? fdr.get(PDFName.of('FontFile3')) : null;
        if (ffRef) {
          const st = ctx.lookup(ffRef);
          const raw = streamBytes(st);
          fk = await fontkit.create(raw);
        }
      } catch { /* sin validación de glifos */ }
      encoders[fname] = buildSimpleEncoder(fdict, ctx, base, sf, fk, log);
    } else {
      log(`  [!] fuente ${fname} (${subtype}/${base}): tipo no soportado por este motor de prueba`);
    }
  }
  return encoders;
}

/* ---------------- intérprete ligero → runs de texto ---------------- */
interface TextRun {
  font: string | null;
  size: number;
  pieces: Array<{ bytes: Uint8Array; isHex: boolean; adv: number }>;
  revStart: number;
  revEnd: number;
  startAbs: number;
  endOff: number;
  text: string;
  simpleSpacing: boolean;
}

function buildRuns(content: string, encoders: Record<string, FontEncoder>): TextRun[] {
  const tokens = tokenizeContent(content);
  const runs: TextRun[] = [];
  let cur: TextRun | null = null;
  let font: string | null = null;
  let size = 12;
  let inText = false;
  let posX = 0;
  let lineX = 0;
  let wordSpacing = 0, charSpacing = 0, horizontalScale = 100;
  const graphicsStack: number[][] = [];

  const closeRun = () => {
    if (cur && cur.pieces.length) {
      cur.endOff = posX - cur.startAbs;
      runs.push(cur);
    }
    cur = null;
  };

  const addPiece = (bytes: Uint8Array, isHex: boolean, f: string | null, s: number) => {
    if (!cur) return;
    const enc = encoders[f ?? ''];
    let decoded = '';
    let units = 0;
    if (enc) {
      try {
        decoded = enc.decode(bytes);
        units = enc.widthUnits1000(decoded);
      } catch {
        decoded = latin1Decode(bytes);
        units = bytes.length * 500;
      }
    } else {
      decoded = latin1Decode(bytes);
      units = bytes.length * 500;
    }
    const adv = (units / 1000) * s;
    cur.pieces.push({ bytes, isHex, adv });
    cur.text += decoded;
    posX += adv;
  };

  for (let idx = 0; idx < tokens.length; idx++) {
    const tk = tokens[idx];
    if (tk.t !== 'op') continue;
    const op = tk.value as string;
    if (op === 'q') { closeRun(); graphicsStack.push([wordSpacing, charSpacing, horizontalScale]); }
    else if (op === 'Q') { closeRun(); const saved = graphicsStack.pop(); if (saved) [wordSpacing, charSpacing, horizontalScale] = saved; }
    else if (op === 'BT') { closeRun(); inText = true; posX = lineX = 0; }
    else if (op === 'ET') { closeRun(); inText = false; }
    else if (inText) {
      if (['g','rg','k','cs','sc','scn','G','RG','K','CS','SC','SCN','Tr'].includes(op)) {
        closeRun();
      } else if (op === 'Tf') {
        const nameT = tokens[idx - 2];
        const sizeT = tokens[idx - 1];
        const nm: string | null = nameT && nameT.t === 'name' ? (nameT.value as string) : font;
        const sz: number = sizeT && sizeT.t === 'num' ? (sizeT.v as number) : size;
        if (cur && (cur.font !== nm || cur.size !== sz)) closeRun();
        font = nm; size = sz;
      } else if (op === 'Td' || op === 'TD') {
        const tx = tokens[idx - 2] && tokens[idx - 2].t === 'num' ? (tokens[idx - 2].v as number) : 0;
        const ty = tokens[idx - 1] && tokens[idx - 1].t === 'num' ? (tokens[idx - 1].v as number) : 0;
        if (op === 'TD' || Math.abs(ty) > 1e-6) { closeRun(); lineX += tx; posX = lineX; continue; }
        lineX += tx;
        if (cur) {
          const gap = lineX - posX;
          const em = size || 12;
          if (Math.abs(gap) <= 0.4 * em) {
            posX = lineX;
          } else if (gap < 1.4 * em && gap > -0.25 * em) {
            cur.text += ' ';
            posX = lineX;
          } else {
            closeRun();
            posX = lineX;
          }
        } else {
          posX = lineX;
        }
      } else if (op === 'T*' || op === 'Tm' || op === 'Tc' || op === 'Tw' || op === 'Tz' || op === 'Ts' || op === 'TL') {
        closeRun();
        if (op === 'Tm') posX = lineX = tokens[idx - 2]?.v ?? 0;
        else if (op === 'T*') posX = lineX;
        else if (op === 'Tw') wordSpacing = tokens[idx - 1]?.v ?? 0;
        else if (op === 'Tc') charSpacing = tokens[idx - 1]?.v ?? 0;
        else if (op === 'Tz') horizontalScale = tokens[idx - 1]?.v ?? 100;
      } else if (op === 'Tj') {
        const prev = tokens[idx - 1];
        if (prev && (prev.t === 'str' || prev.t === 'hex')) {
          if (!cur) cur = { font, size, pieces: [], revStart: prev.start, revEnd: -1, startAbs: posX, endOff: 0, text: '', simpleSpacing: wordSpacing === 0 && charSpacing === 0 && horizontalScale === 100 };
          addPiece(prev.bytes as Uint8Array, prev.t === 'hex', font, size);
          cur.revEnd = tk.end;
        }
      } else if (op === 'TJ') {
        const prev = tokens[idx - 1];
        if (prev && prev.t === 'arr') {
          if (!cur) cur = { font, size, pieces: [], revStart: prev.start, revEnd: -1, startAbs: posX, endOff: 0, text: '', simpleSpacing: wordSpacing === 0 && charSpacing === 0 && horizontalScale === 100 };
          for (const item of prev.items ?? []) {
            if (item.t === 'num') { posX += -((item.v as number) / 1000) * size; continue; }
            if (item.t === 'str' || item.t === 'hex') addPiece(item.bytes as Uint8Array, item.t === 'hex', font, size);
          }
          cur.revEnd = tk.end;
        }
      }
    }
  }
  closeRun();
  return runs;
}

/* ---------------- sustitución sobre runs ---------------- */
interface PdfEdit {
  page?: number;
  find: string;
  replace: string;
  occ?: number; // índice de la aparición a sustituir (0 = primera de la página)
  position?: { x: number; y: number }; // PDF user-space position of the selection
  color?: string; // #RRGGBB; color-only operation, preserves original glyphs and advances
}

// Derecha: se avisa si el final estimado del run supera `pageWidth - margin`.
export const DEFAULT_RIGHT_MARGIN = 36; // 0,5 pulgada, margen típico de página

export interface OverflowInfo {
  kind: 'page' | 'line';
  estimatedNewEnd: number; // final estimado del run en puntos (coordenadas del texto)
  pageWidth: number; // ancho de la página en puntos
  lineRightMax: number; // extensión máxima actual de la línea (puntos)
  margin: number;
}

export interface EditResult {
  page: number;
  find: string;
  replace: string;
  count: number;
  fontFallback?: boolean; // la sustitución usa una fuente estándar compatible
  positionMatched?: boolean; // selected Form placement uniquely matched by position
  found: number; // apariciones detectadas de `find` en la página
  error: string | null;
  warning: string | null; // aviso de desbordamiento (si lo hubo)
  overflow: OverflowInfo | null;
}

interface OccState {
  target: number;
  seen: number;
  found: number;
  rewrote: boolean;
  fontFallback?: boolean;
  error: string | null;
  warning: string | null;
  overflow: OverflowInfo | null;
}

function indexAll(text: string, find: string): number[] {
  const out: number[] = [];
  if (!find) return out;
  let from = 0;
  for (;;) {
    const i = text.indexOf(find, from);
    if (i < 0) break;
    out.push(i);
    from = i + find.length;
  }
  return out;
}

// Fallback limitado a una mostración Tj horizontal, sin espaciado especial.
// Conserva los bytes originales de prefijo/sufijo y cambia solo los glifos
// seleccionados. No tapa el texto y no altera la fuente de las otras palabras.
function compatibleStandardFont(base: string): StandardFonts | null {
  const bold = /bold/i.test(base), italic = /italic|oblique/i.test(base);
  if (/arial|helvetica|liberationsans/i.test(base)) return bold
    ? (italic ? StandardFonts.HelveticaBoldOblique : StandardFonts.HelveticaBold)
    : (italic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica);
  if (/times|liberationserif/i.test(base)) return bold
    ? (italic ? StandardFonts.TimesRomanBoldItalic : StandardFonts.TimesRomanBold)
    : (italic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman);
  if (/courier|liberationmono/i.test(base)) return bold
    ? (italic ? StandardFonts.CourierBoldOblique : StandardFonts.CourierBold)
    : (italic ? StandardFonts.CourierOblique : StandardFonts.Courier);
  return null;
}

function registerReplacementFont(page: any, font: any): string {
  const ctx = page.node.context;
  // Clonar recursos y fuentes: pueden ser heredados o compartidos por otras páginas.
  const original = page.node.Resources();
  const resources = original ? original.clone(ctx) : ctx.obj({});
  const existing = resources.get(PDFName.of('Font'));
  const fonts = existing ? ctx.lookup(existing).clone(ctx) : ctx.obj({});
  const key = fonts.uniqueKey('PdfStudioReplacement');
  fonts.set(key, font.ref);
  resources.set(PDFName.of('Font'), fonts);
  page.node.set(PDFName.of('Resources'), resources);
  return key.toString();
}

// Bundled DejaVu variants are fetched locally only if native encoding fails.
// Never fetch font URLs taken from an untrusted PDF.
const dejavuFontFiles: Record<string, string> = {
  DejaVuSans: 'DejaVuSans.ttf',
  'DejaVuSans-Bold': 'DejaVuSans-Bold.ttf',
  'DejaVuSans-Oblique': 'DejaVuSans-Oblique.ttf',
  'DejaVuSans-BoldOblique': 'DejaVuSans-BoldOblique.ttf',
};
const fallbackFontBytes = new Map<string, Promise<Uint8Array>>();
async function loadDejaVuFont(base: string, doc: PDFDocument) {
  const name = base.replace(/^[A-Z]{6}\+/, '').replace(/-\d+$/, '');
  const file = Object.prototype.hasOwnProperty.call(dejavuFontFiles, name) ? dejavuFontFiles[name] : null;
  if (!file) return null;
  let bytes = fallbackFontBytes.get(file);
  if (!bytes) {
    bytes = fetch('/fonts/pdf-studio/' + file).then(async response => {
      if (!response.ok) throw new Error('No se pudo cargar la fuente de sustitución');
      return new Uint8Array(await response.arrayBuffer());
    });
    fallbackFontBytes.set(file, bytes);
    bytes.catch(() => fallbackFontBytes.delete(file));
  }
  return doc.embedFont(await bytes, { subset: false });
}

async function fallbackTj(content: string, run: TextRun, enc: FontEncoder, index: number,
  edit: PdfEdit, doc: PDFDocument, page: any): Promise<{ replacement: string; advance: number } | null> {
  const dejavu = Object.prototype.hasOwnProperty.call(dejavuFontFiles, enc.base.replace(/^[A-Z]{6}\+/, '').replace(/-\d+$/, ''));
  const standard = compatibleStandardFont(enc.base);
  if (!run.simpleSpacing || !run.font || !(enc.identityHorizontal && enc.codeWidth === 2 || (dejavu || standard) && enc.codeWidth === 1)) return null;
  const tokens = tokenizeContent(content.slice(run.revStart, run.revEnd));
  if (tokens.length !== 2 || !tokens[0].bytes || tokens[1].value !== 'Tj') return null;
  const original = tokens[0].bytes;
  // Solo mapeos uno-a-uno: no cortar ligaduras, caracteres compuestos o códigos ambiguos.
  if (original.length !== run.text.length * enc.codeWidth || enc.decode(original) !== run.text) return null;
  const before = run.text.slice(0, index), after = run.text.slice(index + edit.find.length);
  const prefix = original.slice(0, index * enc.codeWidth), suffix = original.slice((index + edit.find.length) * enc.codeWidth);
  if (enc.decode(prefix) !== before || enc.decode(suffix) !== after) return null;
  const font = dejavu ? await loadDejaVuFont(enc.base, doc) : standard ? doc.embedStandardFont(standard) : null;
  if (!font) return null;
  const charset = new Set(font.getCharacterSet());
  if (Array.from(edit.replace).some(ch => !charset.has(ch.codePointAt(0)!))) return null;
  const newText = font.encodeText(edit.replace).toString();
  const replacementUnits = Array.from(edit.replace).reduce((sum, ch) => sum + font.widthOfTextAtSize(ch, 1000), 0);
  const units = enc.widthUnits1000(before + after) + replacementUnits;
  const advance = units * run.size / 1000;
  const adj = (advance - run.endOff) * 1000 / run.size;
  const name = registerReplacementFont(page, font);
  const size = String(run.size);
  const beforeSuffix = dejavu && suffix.length ? Math.max(0, enc.widthUnits1000(edit.find) - replacementUnits) : 0;
  const pieces = [prefix.length ? `<${bytesToHex(prefix)}> Tj` : '',
    `${name} ${size} Tf ${newText} Tj`,
    `/${run.font} ${size} Tf`,
    `[ ${beforeSuffix ? fmtNum(-beforeSuffix) + ' ' : ''}${suffix.length ? `<${bytesToHex(suffix)}> ` : ''}${fmtNum(adj + beforeSuffix)} ] TJ`];
  return { replacement: pieces.filter(Boolean).join('\n'), advance };
}

// The same missing-glyph case can occur in fragmented one-byte font runs
// (e.g. DejaVu Sans produced by ReportLab). Only operate on contiguous shows with
// explicit PDF glyph widths, one-to-one decoding and no special text spacing.
// Preserve prefix/suffix bytes, positioning and color; do not guess a font.
async function fallbackSimpleFragments(content: string, run: TextRun, enc: FontEncoder,
  index:number, edit:PdfEdit, doc:PDFDocument, page:any):Promise<{replacement:string;advance:number}|null> {
  if (enc.codeWidth!==1 || !enc.widthCode1000 || !run.font || !run.simpleSpacing || run.size<=0) return null;
  const dejavu=Object.prototype.hasOwnProperty.call(dejavuFontFiles,enc.base.replace(/^[A-Z]{6}\+/, '').replace(/-\d+$/, ''));
  const standard=compatibleStandardFont(enc.base);
  if (!dejavu && !standard) return null;
  const tokens=tokenizeContent(content.slice(run.revStart,run.revEnd));
  const items:{raw:string; width:number; text?:string}[]=[];
  let decoded='';
  for(let i=0;i<tokens.length;i+=2){
    const t=tokens[i], op=tokens[i+1];
    const raw=op?.value==='Tj' && t.bytes ? [t] : op?.value==='TJ' && t.t==='arr' ? t.items : null;
    if(!raw?.length) return null;
    for(const item of raw){
      if(item.t==='num'){
        const number=String(item.v);
        if(!Number.isFinite(item.v)||!/^[-]?\d+(?:\.\d+)?$/.test(number))return null;
        items.push({raw:number,width:-item.v!});
      }else if(item.bytes){
        for(const byte of item.bytes){
          const bytes=Uint8Array.of(byte), text=enc.decode(bytes), width=enc.widthCode1000(bytes);
          if(text.length!==1||text==='\uFFFD'||!Number.isFinite(width)||width<0)return null;
          decoded+=text;items.push({raw:'<'+bytesToHex(bytes)+'>',width,text});
        }
      } else return null;
    }
  }
  if(decoded!==run.text || !edit.find.length)return null;
  const glyphs=items.map((item,i)=>item.text!==undefined?i:-1).filter(i=>i>=0);
  const a=glyphs[index], b=glyphs[index+edit.find.length-1];
  if(a===undefined||b===undefined)return null;
  const prefix=items.slice(0,a), suffix=items.slice(b+1);
  const original=items.slice(a,b+1).reduce((sum,item)=>sum+item.width,0);
  if(original<=0)return null;
  const font=dejavu?await loadDejaVuFont(enc.base,doc):doc.embedStandardFont(standard!);
  if(!font)return null;
  const charset=new Set(font.getCharacterSet());
  if(Array.from(edit.replace).some(ch=>!charset.has(ch.codePointAt(0)!)))return null;
  const encoded=font.encodeText(edit.replace).toString();
  const units=Array.from(edit.replace).reduce((sum,ch)=>sum+font.widthOfTextAtSize(ch,1000),0);
  // A small metric discrepancy can be fitted without moving adjacent text;
  // reject a significant overlap rather than silently compressing it.
  const scale=suffix.some(x=>x.text!==undefined)&&units>original?Math.floor(original/units*10000)/100:100;
  if(scale<95)return null;
  const used=units*scale/100;
  const name=registerReplacementFont(page,font);
  const show=(a:typeof items)=>a.length?'[ '+a.map(x=>x.raw).join(' ')+' ] TJ':'';
  return {advance:run.endOff+(used-original)*run.size/1000,replacement:[
    show(prefix),
    name+' '+run.size+' Tf '+(scale!==100?scale+' Tz ':'')+encoded+' Tj '+(scale!==100?'100 Tz ':'')+'/'+run.font+' '+run.size+' Tf',
    '[ '+fmtNum(used-original)+' ] TJ',
    show(suffix),
  ].filter(Boolean).join('\n')};
}

interface CrossFontMatch {
  first: TextRun;
  last: TextRun;
  start: number;
  end: number; // índice de fin exclusivo en last.text
  originalAdvance: number;
}

// Algunos productores alternan subconjuntos de la MISMA fuente incluso dentro
// de una fecha o palabra. Solo unimos Tj consecutivos, con Tf como única
// operación entre ellos, mismo tamaño/estilo y sin espaciado especial.
// No se cruzan celdas, saltos de línea, matrices ni objetos de texto.
function crossFontMatches(content: string, runs: TextRun[], encoders: Record<string, FontEncoder>, find: string): Map<TextRun, CrossFontMatch[]> {
  const matches = new Map<TextRun, CrossFontMatch[]>();
  const family = (r: TextRun): StandardFonts | null => {
    const e = encoders[r.font ?? ''];
    if (!r.simpleSpacing || !e?.identityHorizontal || e.codeWidth !== 2 || !r.text || r.size <= 0) return null;
    const t = tokenizeContent(content.slice(r.revStart, r.revEnd));
    if (t.length !== 2 || !t[0].bytes || t[1].value !== 'Tj' || t[0].bytes.length !== r.text.length * 2 || e.decode(t[0].bytes) !== r.text || r.text.includes('\uFFFD')) return null;
    return compatibleStandardFont(e.base);
  };
  let group: TextRun[] = [];
  let groupFamily: StandardFonts | null = null;
  const flush = () => {
    if (group.length > 1) {
      const offsets = [0];
      for (const r of group) offsets.push(offsets[offsets.length - 1] + r.text.length);
      for (const start of indexAll(group.map(r => r.text).join(''), find)) {
        const end = start + find.length;
        let i = 0, j = 0;
        while (offsets[i + 1] <= start) i++;
        j = i;
        while (offsets[j + 1] < end) j++;
        if (i === j) continue; // las coincidencias nativas ya se cuentan aparte
        const first = group[i], last = group[j];
        const list = matches.get(first) ?? [];
        list.push({first, last, start: start - offsets[i], end: end - offsets[j],
          originalAdvance: group.slice(i, j + 1).reduce((sum, r) => sum + r.endOff, 0)});
        matches.set(first, list);
      }
    }
    group = []; groupFamily = null;
  };
  for (const r of runs) {
    const fam = family(r);
    if (!fam) { flush(); continue; }
    const prev = group[group.length - 1];
    const ops = prev ? tokenizeContent(content.slice(prev.revEnd, r.revStart)) : [];
    const same = prev && groupFamily === fam && prev.size === r.size &&
      Math.abs(prev.startAbs + prev.endOff - r.startAbs) < 0.01 &&
      ops.length === 3 && ops[0].t === 'name' && ops[0].value === r.font &&
      ops[1].t === 'num' && ops[1].v === r.size && ops[2].value === 'Tf';
    if (!same) flush();
    group.push(r); groupFamily = fam;
  }
  flush();
  return matches;
}

function replaceCrossFont(content: string, m: CrossFontMatch, encoders: Record<string, FontEncoder>, edit: PdfEdit,
  doc: PDFDocument, page: any): { replacement: string; advance: number } {
  const firstEnc = encoders[m.first.font!], lastEnc = encoders[m.last.font!];
  const firstBytes = tokenizeContent(content.slice(m.first.revStart, m.first.revEnd))[0].bytes!;
  const lastBytes = tokenizeContent(content.slice(m.last.revStart, m.last.revEnd))[0].bytes!;
  const prefix = firstBytes.slice(0, m.start * firstEnc.codeWidth);
  const suffix = lastBytes.slice(m.end * lastEnc.codeWidth);
  const before = m.first.text.slice(0, m.start), after = m.last.text.slice(m.end);
  if (firstEnc.decode(prefix) !== before || lastEnc.decode(suffix) !== after) throw new Error('No se puede separar el texto original de forma segura');
  const font = doc.embedStandardFont(compatibleStandardFont(firstEnc.base)!);
  const encoded = font.encodeText(edit.replace).toString();
  const units = firstEnc.widthUnits1000(before) + lastEnc.widthUnits1000(after) +
    Array.from(edit.replace).reduce((sum, ch) => sum + font.widthOfTextAtSize(ch, 1000), 0);
  const advance = units * m.first.size / 1000;
  const adj = (advance - m.originalAdvance) * 1000 / m.first.size;
  const name = registerReplacementFont(page, font);
  return {advance, replacement: [prefix.length ? `<${bytesToHex(prefix)}> Tj` : '',
    `${name} ${m.first.size} Tf ${encoded} Tj`,
    `/${m.last.font} ${m.last.size} Tf`,
    `[ ${suffix.length ? `<${bytesToHex(suffix)}> ` : ''}${fmtNum(adj)} ] TJ`].filter(Boolean).join('\n')};
}

interface PositionedGlyph { bytes: Uint8Array; text: string; width: number; x: number; }
interface PositionedShow {
  start: number; end: number; font: string; size: number; wordSpacing: number;
  family: StandardFonts; items: (PositionedGlyph | number)[]; glyphs: PositionedGlyph[];
}

// Fallback for producers which alternate Tf, Tw, horizontal Td and TJ inside
// one visual line. We do NOT collapse or delete the positioning operators.
// Each selected glyph is removed from its show operator; a numeric TJ advance
// preserves its original position. New text is inserted only at the first glyph.
function positionedMatches(content: string, encoders: Record<string, FontEncoder>, find: string, includeSingle = false): {show: PositionedShow; glyph: PositionedGlyph}[][] {
  const tokens = tokenizeContent(content);
  const groups: PositionedShow[][] = [];
  let group: PositionedShow[] = [];
  const flush = () => { if (group.length) groups.push(group); group = []; };
  let inText = false, font = '', size = 0, x = 0, lineX = 0;
  let wordSpacing = 0, charSpacing = 0, scale = 100;
  const stack: {font:string;size:number;wordSpacing:number;charSpacing:number;scale:number}[] = [];
  for (let i=0; i<tokens.length; i++) {
    const t = tokens[i]; if (t.t !== 'op') continue;
    const op = t.value;
    if (op === 'q') { flush(); stack.push({font,size,wordSpacing,charSpacing,scale}); continue; }
    if (op === 'Q') { flush(); const prev = stack.pop(); if (prev) ({font,size,wordSpacing,charSpacing,scale}=prev); continue; }
    if (op === 'BT') { flush(); inText=true; x=lineX=0; continue; }
    if (op === 'ET') { flush(); inText=false; continue; }
    if (!inText) continue;
    const arg = tokens[i-1];
    if (op === 'Tf') { font=tokens[i-2]?.value ?? ''; size=arg?.v ?? 0; continue; }
    if (op === 'Tw') { wordSpacing=arg?.v ?? 0; continue; }
    if (op === 'Tc') { flush(); charSpacing=arg?.v ?? 0; continue; }
    if (op === 'Tz') { flush(); scale=arg?.v ?? 100; continue; }
    if (op === 'Tm') { flush(); x=lineX=tokens[i-2]?.v ?? 0; continue; }
    if (op === 'Td' || op === 'TD') {
      if (op === 'TD' || Math.abs(arg?.v ?? 0)>1e-6) flush();
      lineX+=tokens[i-2]?.v ?? 0; x=lineX; continue;
    }
    if (op === 'T*') {flush(); x=lineX; continue;}
    if (op !== 'Tj' && op !== 'TJ') {flush(); continue;}
    const enc=encoders[font];
    const family=enc?.identityHorizontal && enc.codeWidth===2 && enc.widthCode1000 ? compatibleStandardFont(enc.base) : null;
    if (!family || !enc || !enc.widthCode1000 || size<=0 || charSpacing!==0 || scale!==100 || !arg) {flush(); continue;}
    const raw = op === 'TJ' ? (arg.t==='arr' ? arg.items ?? [] : []) : (arg.bytes ? [arg] : []);
    const items: (PositionedGlyph|number)[] = [], glyphs: PositionedGlyph[] = [];
    let valid=raw.length>0;
    for (const item of raw) {
      if (item.t==='num' && typeof item.v==='number') {items.push(item.v); x-=item.v * size / 1000; continue;}
      if (!item.bytes || item.bytes.length % 2) {valid=false; break;}
      for (let off=0;off<item.bytes.length;off+=2) {
        const bytes=item.bytes.slice(off,off+2), text=enc.decode(bytes), width=enc.widthCode1000(bytes);
        if (text.length!==1 || text==='\uFFFD' || !Number.isFinite(width) || width<0) {valid=false; break;}
        const g={bytes,text,width,x}; items.push(g); glyphs.push(g); x+=width * size/1000;
      }
      if (!valid) break;
    }
    if (!valid) {flush(); continue;}
    if (!glyphs.length) {
      // A color-only edit may split a TJ array into strings and numeric-only
      // advances. They still belong to the same visual run and must not
      // interrupt the glyph matcher. The original numeric TJ stays untouched.
      continue;
    }
    const prev=group[group.length-1], last=prev?.glyphs[prev.glyphs.length-1];
    // The positions must be adjacent; do not infer missing spaces or join
    // separate cells. A small tolerance permits PDF rounding and kerning.
    if (prev && (!last || prev.family!==family || prev.size!==size ||
      Math.abs(glyphs[0].x-(last.x+last.width*size/1000))>Math.max(0.65,size*0.12))) flush();
    group.push({start:arg.start,end:t.end,font,size,wordSpacing,family,items,glyphs});
  }
  flush();
  const matches: {show: PositionedShow; glyph: PositionedGlyph}[][]=[];
  for (const shows of groups) {
    const chars=shows.flatMap(show=>show.glyphs.map(glyph=>({show,glyph})));
    for (const start of indexAll(chars.map(c=>c.glyph.text).join(''),find)) {
      const m=chars.slice(start,start+find.length);
      if (m.length && (includeSingle || m[0].show!==m[m.length-1].show)) matches.push(m);
    }
  }
  return matches;
}

function replacePositioned(content: string, match: {show:PositionedShow;glyph:PositionedGlyph}[], edit:PdfEdit, doc:PDFDocument, page:any, fitSuffix = false): {content:string; start:number; advance:number; originalAdvance:number} {
  const first=match[0], last=match[match.length-1];
  const font=doc.embedStandardFont(first.show.family);
  const encoded=font.encodeText(edit.replace).toString();
  const units=Array.from(edit.replace).reduce((sum,ch)=>sum+font.widthOfTextAtSize(ch,1000),0);
  let advance=units*first.show.size/1000;
  let replacementScale=100;
  const originalAdvance=last.glyph.x+last.glyph.width*last.show.size/1000-first.glyph.x;
  // Unselected suffix must stay at its original position. Refuse an overlap.
  if (last.show.glyphs.indexOf(last.glyph)<last.show.glyphs.length-1 && advance>originalAdvance+0.1) {
    // A compatible font's metrics can differ slightly. Fit only small width
    // differences, restoring the original scale before advancing the cursor.
    const scale=advance>0 ? Math.floor(originalAdvance/advance*10000)/100 : 100;
    if (!fitSuffix || scale<95) throw new Error('El reemplazo invade texto adyacente; selecciona una frase más amplia o usa un texto más corto');
    replacementScale=scale;
    advance*=scale/100;
  }
  const name=registerReplacementFont(page,font);
  const selected=new Set(match.map(m=>m.glyph));
  const shows=[...new Set(match.map(m=>m.show))];
  let out=content;
  for (const show of shows.reverse()) {
    const pieces:string[]=[], arr:string[]=[];
    const flush=()=>{if(arr.length){pieces.push(`[ ${arr.join(' ')} ] TJ`);arr.length=0;}};
    for (const item of show.items) {
      if (typeof item==='number') {arr.push(String(item));continue;}
      if (!selected.has(item)) {arr.push(`<${bytesToHex(item.bytes)}>`);continue;}
      if (item===first.glyph) {
        flush();
        pieces.push(`${name} ${show.size} Tf 0 Tw ${replacementScale!==100 ? replacementScale+' Tz ' : ''}${encoded} Tj ${replacementScale!==100 ? '100 Tz ' : ''}/${show.font} ${show.size} Tf ${show.wordSpacing} Tw`);
        arr.push(fmtNum(units*replacementScale/100-item.width));
      } else arr.push(fmtNum(-item.width));
    }
    flush();
    out=out.slice(0,show.start)+pieces.join('\n')+out.slice(show.end);
  }
  return {content:out,start:first.glyph.x,advance,originalAdvance};
}

// Some previous edits use a compatible standard font followed by a CID
// suffix. A positive TJ compensation can swallow an already encoded space,
// making PDF.js extract the two words as one. Restore the already encoded
// separator while preserving the cursor after the pair. If the second word
// also changes, retain the precise repaired run bounds for a safe rewrite.
function repairJoinedSpace(content:string,runs:TextRun[],encoders:Record<string,FontEncoder>,edit:PdfEdit):{content:string;right:string;newRight:string;start:number;end:number}[]{
  const candidates:{content:string;right:string;newRight:string;start:number;end:number}[]=[];
  // PDF.js can report the same boundary either with a synthetic space or
  // without one. Match the actual adjacent runs first, rather than assuming
  // the first space in the replacement is the font boundary.
  const source=edit.find.normalize('NFC');
  const replacement=edit.replace.normalize('NFC');
  for(let i=0;i<runs.length-1;i++){
    const a=runs[i],b=runs[i+1];
    if(!a.font||!b.font||a.font===b.font||!a.simpleSpacing||!b.simpleSpacing||
      a.size<=0||a.size!==b.size)continue;
    const splits:{right:string;newRight:string;hadSeparator:boolean}[]=[];
    for(let split=1;split<source.length;split++){
      const left=source.slice(0,split);
      if(/\s$/.test(left)||!a.text.endsWith(left)||!replacement.startsWith(left+' '))continue;
      const rest=source.slice(split);
      const right=rest.replace(/^[ \u00a0\u202f]+/,'');
      const newRight=replacement.slice(left.length+1);
      if(!right||!newRight||/^\s/.test(newRight)||!b.text.startsWith(' '+right))continue;
      splits.push({right,newRight,hadSeparator:right!==rest});
    }
    if(splits.length!==1)continue;
    const {right,newRight,hadSeparator}=splits[0];
    const ea=encoders[a.font],eb=encoders[b.font];
    if(!ea||!eb||ea.codeWidth!==1||eb.codeWidth!==2||!eb.identityHorizontal)continue;
    const family=compatibleStandardFont(ea.base);
    if(!family||family!==compatibleStandardFont(eb.base))continue;
    const between=tokenizeContent(content.slice(a.revEnd,b.revStart));
    if(between.length!==3||between[0].t!=='name'||between[0].value!==b.font||
      between[1].t!=='num'||between[1].v!==b.size||between[2].value!=='Tf')continue;
    const ta=tokenizeContent(content.slice(a.revStart,a.revEnd));
    const tb=tokenizeContent(content.slice(b.revStart,b.revEnd));
    if(ta.length!==2||tb.length!==2||ta[1].value!=='TJ'||tb[1].value!=='TJ')continue;
    const aa=ta[0].items,bb=tb[0].items;
    if(aa?.length!==2||bb?.length!==2||!aa[0].bytes||!bb[0].bytes||
      aa[1].t!=='num'||bb[1].t!=='num')continue;
    const delta=aa[1].v!,tail=bb[1].v!;
    const spaceWidth=eb.widthUnits1000(' ');
    if(!Number.isFinite(delta)||!Number.isFinite(tail)||!Number.isFinite(spaceWidth))continue;
    const clipped=delta>=spaceWidth*0.4&&delta<=Math.min(1000,spaceWidth*2.5);
    // An already separated selection is valid too, if it explicitly contains
    // the space. Do not silently join distinct words or change their spacing.
    const alreadySeparated=hadSeparator&&Math.abs(delta)<0.01;
    if(!clipped&&!alreadySeparated)continue;
    if(alreadySeparated&&right===newRight)continue;
    if(eb.decode(bb[0].bytes.slice(0,2))!==' ')continue;
    // Keep the remaining line's advance exactly the same.
    const shift=clipped?delta:0;
    const first=`[ <${bytesToHex(aa[0].bytes)}> ${fmtNum(delta-shift)} ] TJ`;
    const second=`[ <${bytesToHex(bb[0].bytes)}> ${fmtNum(tail+shift)} ] TJ`;
    const prefix=content.slice(0,a.revStart)+first+content.slice(a.revEnd,b.revStart);
    candidates.push({content:prefix+second+content.slice(b.revEnd),right,newRight,start:prefix.length,end:prefix.length+second.length});
  }
  return candidates;
}

// Read the active fill color at the selected show. Only DeviceGray/RGB/CMYK
// and filled text are supported; patterns, named color spaces, stroke/clip
// rendering and inline image streams are deliberately rejected.
function originalFillBefore(content: string, start: number): string | null {
  const tokens = tokenizeContent(content);
  let fill: string | null = '0 g', mode = 0;
  const stack: { fill: string | null; mode: number }[] = [];
  if (tokens.some(t => t.t === 'op' && t.value === 'BI')) return null;
  for (let i = 0; i < tokens.length && tokens[i].start < start; i++) {
    const t = tokens[i];
    if (t.t !== 'op') continue;
    const op = t.value;
    if (op === 'q') stack.push({ fill, mode });
    else if (op === 'Q') {
      const state = stack.pop();
      if (!state) return null;
      ({ fill, mode } = state);
    } else if (op === 'Tr') {
      mode = tokens[i - 1]?.t === 'num' ? tokens[i - 1].v! : -1;
    } else if (op === 'g' || op === 'rg' || op === 'k') {
      const n = op === 'g' ? 1 : op === 'rg' ? 3 : 4;
      const args = tokens.slice(Math.max(0, i - n), i);
      fill = args.length === n && args.every(a => a.t === 'num' && Number.isFinite(a.v))
        ? content.slice(args[0].start, t.end) : null;
    } else if (op === 'cs' || op === 'sc' || op === 'scn') fill = null;
  }
  return mode === 0 ? fill : null;
}

// Recolor a contiguous native run without encoding text anew. Preserve every
// original glyph byte and every TJ numeric adjustment, including kerning.
// Restore the previous color before any unselected glyph or subsequent drawing.
function colorNativeRun(content: string, run: TextRun, enc: FontEncoder,
  start: number, length: number, color: string): string | null {
  const restore = originalFillBefore(content, run.revStart);
  if (!restore || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  const rgb = [1,3,5].map(i => String(Number((parseInt(color.slice(i,i+2),16) / 255).toFixed(6)))).join(' ') + ' rg';
  const tokens = tokenizeContent(content.slice(run.revStart, run.revEnd));
  const pieces: string[] = [];
  let decoded = '', active = false, selected = 0;
  const setActive = (next: boolean) => {
    if (next !== active) { pieces.push(next ? rgb : restore); active = next; }
  };
  const emit = (bytes: Uint8Array): boolean => {
    if (bytes.length % enc.codeWidth !== 0) return false;
    let group: number[] = [];
    let groupSelected = false;
    const flush = () => {
      if (!group.length) return;
      setActive(groupSelected);
      pieces.push('<' + bytesToHex(Uint8Array.from(group)) + '> Tj');
      group = [];
    };
    for (let i = 0; i < bytes.length; i += enc.codeWidth) {
      const glyph = bytes.slice(i,i+enc.codeWidth);
      const text = enc.decode(glyph);
      if (!text || text.includes('\uFFFD')) return false;
      const a = decoded.length, b = a + text.length;
      const inside = a >= start && b <= start + length;
      if (!inside && a < start + length && b > start) return false;
      if (group.length && inside !== groupSelected) flush();
      groupSelected = inside;
      group.push(...glyph);
      if (inside) selected += text.length;
      decoded += text;
    }
    flush();
    return true;
  };
  for (let i = 0; i < tokens.length; i += 2) {
    const operand = tokens[i], op = tokens[i+1];
    if (!op || op.t !== 'op') return null;
    if (op.value === 'Tj' && operand.bytes) {
      if (!emit(operand.bytes)) return null;
    } else if (op.value === 'TJ' && operand.t === 'arr') {
      for (const item of operand.items ?? []) {
        if (item.t === 'num' && Number.isFinite(item.v)) {
          const number = String(item.v);
          if (!/^-?\d+(?:\.\d+)?$/.test(number)) return null;
          pieces.push('[ ' + number + ' ] TJ');
        }
        else if (item.bytes) { if (!emit(item.bytes)) return null; }
        else return null;
      }
    } else return null;
  }
  if (decoded !== run.text || !selected || selected !== length) return null;
  setActive(false);
  return pieces.join('\n');
}

function applyColorOnce(content: string, edit: PdfEdit, encoders: Record<string, FontEncoder>,
  occState: OccState): {content:string; changed:boolean} {
  const runs = buildRuns(content, encoders);
  let result = content;
  for (const run of runs) {
    const enc = run.font ? encoders[run.font] : undefined;
    if (!enc) continue;
    const matches = indexAll(run.text, edit.find);
    occState.found += matches.length;
    const local = occState.target - occState.seen;
    occState.seen += matches.length;
    if (occState.rewrote || local < 0 || local >= matches.length) continue;
    occState.rewrote = true;
    const replacement = colorNativeRun(content, run, enc, matches[local], edit.find.length, edit.color!);
    if (!replacement) { occState.error = 'color original no compatible'; continue; }
    result = content.slice(0,run.revStart) + '\n' + replacement + '\n' + content.slice(run.revEnd);
  }
  return {content: result, changed: result !== content};
}

async function applyEditOnce(
  content: string,
  edit: PdfEdit,
  encoders: Record<string, FontEncoder>,
  occState: OccState,
  _log: (s: string) => void,
  pageWidth: number | null,
  rightMargin = DEFAULT_RIGHT_MARGIN,
  doc?: PDFDocument,
  page?: any,
): Promise<{ content: string; changed: boolean }> {
  if (edit.color !== undefined) {
    if (edit.find !== edit.replace) throw new Error('color original no compatible');
    return applyColorOnce(content, edit, encoders, occState);
  }
  const runs = buildRuns(content, encoders);
  let lineRightMax = 0;
  for (const run of runs) lineRightMax = Math.max(lineRightMax, run.startAbs + run.endOff);
  let out = content;
  const cross = crossFontMatches(content, runs, encoders, edit.find);
  for (const run of runs) {
    const enc = run.font ? encoders[run.font] : undefined;
    if (!enc) continue;
    const candidates: { index: number; spanning?: CrossFontMatch }[] = indexAll(run.text, edit.find).map(index => ({index}));
    for (const spanning of cross.get(run) ?? []) candidates.push({index: spanning.start, spanning});
    candidates.sort((a, b) => a.index - b.index);
    occState.found += candidates.length;
    if (occState.rewrote) continue;
    const local = occState.target - occState.seen;
    if (local < 0 || local >= candidates.length) { occState.seen += candidates.length; continue; }
    const {index: gIdx, spanning} = candidates[local];
    if (spanning) {
      try {
        if (!doc || !page) throw new Error('No hay acceso al contexto de la página');
        const r = replaceCrossFont(content, spanning, encoders, edit, doc, page);
        out = out.slice(0, run.revStart) + r.replacement + out.slice(spanning.last.revEnd);
        occState.fontFallback = true;
        if (pageWidth && pageWidth > 0) {
          occState.overflow = computeRunOverflow({...run, endOff: spanning.originalAdvance}, r.advance, lineRightMax, pageWidth, rightMargin);
          if (occState.overflow) occState.warning = 'el reemplazo podría superar el ancho disponible';
        }
      } catch (err) { occState.error = String((err as Error)?.message || err); }
      occState.rewrote = true;
      continue;
    }
    const newText = run.text.slice(0, gIdx) + edit.replace + run.text.slice(gIdx + edit.find.length);
    let replacement: string;
    let newAdv: number;
    try {
      const newBytes = enc.encode(newText);
      newAdv = (enc.widthUnits1000(newText) / 1000) * run.size;
      const adj = ((newAdv - run.endOff) * 1000) / run.size;
      const tok = enc.codeWidth === 2 ? `<${bytesToHex(newBytes)}>` : escapePdfString(newBytes);
      replacement = `[ ${tok} ${fmtNum(adj)} ] TJ`;
    } catch (err) {
      const message = String((err as Error)?.message || err);
      let fallback: Awaited<ReturnType<typeof fallbackTj>> = null;
      if (doc && page && message.includes('glifo no disponible')) {
        try { fallback = await fallbackTj(content, run, enc, gIdx, edit, doc, page); }
        catch { /* No se puede representar con la fuente alternativa; no tocar el original. */ }
      }
      // A native match may already be a TJ array (including the result of an
      // earlier edit). The single-Tj fallback cannot handle it. Reuse the
      // glyph-positioned rewrite, but identify the exact occurrence inside
      // this run; never fall back to another matching word on the page.
      if (!fallback && doc && page && message.includes('glifo no disponible')) {
        try {
          const nativeIndices=indexAll(run.text,edit.find);
          const matches=positionedMatches(content,encoders,edit.find,true).filter(m =>
            m.every(({show})=>show.start>=run.revStart && show.end<=run.revEnd && show.font===run.font));
          const selected=matches.length===nativeIndices.length ? matches[nativeIndices.indexOf(gIdx)] : undefined;
          if (selected) {
            const r=replacePositioned(content,selected,edit,doc,page,true);
            out=r.content; occState.rewrote=true; occState.fontFallback=true;
            if (pageWidth && pageWidth>0) {
              occState.overflow=computeRunOverflow({startAbs:r.start,endOff:r.originalAdvance},r.advance,lineRightMax,pageWidth,rightMargin);
              if (occState.overflow) occState.warning='el reemplazo podría superar el ancho disponible';
            }
            continue;
          }
        } catch { /* No safe positioned rewrite: leave the original intact. */ }
      }
      if (!fallback && doc && page && message.includes('glifo no disponible')) {
        try { fallback = await fallbackSimpleFragments(content, run, enc, gIdx, edit, doc, page); }
        catch { /* No safe one-byte rewrite. */ }
      }
      if (!fallback) {
        occState.error = message;
        occState.rewrote = true;
        continue;
      }
      replacement = fallback.replacement;
      newAdv = fallback.advance;
      occState.fontFallback = true;
    }
    out = out.slice(0, run.revStart) + replacement + out.slice(run.revEnd);
    occState.rewrote = true;
    // Aviso de desbordamiento: solo si el reemplazo es M�S ancho que el original
    // y su final estimado supera el ancho de p�gina o la extensi�n de la l�nea.
    if (!occState.overflow && pageWidth && pageWidth > 0) {
      const overflow = computeRunOverflow(run, newAdv, lineRightMax, pageWidth, rightMargin);
      if (overflow) {
        occState.overflow = overflow;
        occState.warning =
          overflow.kind === 'page'
            ? `el reemplazo podr�a superar el ancho de la p�gina (final estimado ${fmtNum(overflow.estimatedNewEnd)} pt sobre ${fmtNum(pageWidth)} pt)`
            : 'el reemplazo es m�s ancho que la l�nea actual y podr�a empujar el texto adyacente hacia el margen';
      }
    }
  }
  // Only after the existing native and adjacent-subset matchers fail. Do
  // not silently choose another occurrence when the normal search found one.
  if (!occState.found && !occState.rewrote && doc && page) {
    const matches=positionedMatches(content,encoders,edit.find);
    occState.found=matches.length;
    if (matches[occState.target]) {
      try {
        const r=replacePositioned(content,matches[occState.target],edit,doc,page);
        out=r.content; occState.rewrote=true; occState.fontFallback=true;
        if (pageWidth && pageWidth>0) {
          occState.overflow=computeRunOverflow({startAbs:r.start,endOff:r.originalAdvance},r.advance,lineRightMax,pageWidth,rightMargin);
          if (occState.overflow) occState.warning='el reemplazo podría superar el ancho disponible';
        }
      } catch(err) {occState.error=String((err as Error)?.message||err);occState.rewrote=true;}
    }
  }
  if(!occState.found&&!occState.rewrote){
    const spacing=repairJoinedSpace(content,runs,encoders,edit);
    occState.found=spacing.length;
    if(spacing.length===1&&occState.target===0){
      const repaired=spacing[0];
      if(repaired.right===repaired.newRight){out=repaired.content;occState.rewrote=true;}
      else if(doc&&page){
        const matches=positionedMatches(repaired.content,encoders,repaired.right,true).filter(m=>
          m.every(({show})=>show.start>=repaired.start&&show.end<=repaired.end)&&
          m[0].show.glyphs.indexOf(m[0].glyph)===1);
        if(matches.length===1){
          try{
            const r=replacePositioned(repaired.content,matches[0],{...edit,find:repaired.right,replace:repaired.newRight},doc,page,true);
            out=r.content;occState.rewrote=true;occState.fontFallback=true;
            if(pageWidth&&pageWidth>0){
              occState.overflow=computeRunOverflow({startAbs:r.start,endOff:r.originalAdvance},r.advance,lineRightMax,pageWidth,rightMargin);
              if(occState.overflow)occState.warning='el reemplazo podría superar el ancho disponible';
            }
          }catch(err){occState.error=String((err as Error)?.message||err);occState.rewrote=true;}
        }
      }
    }
  }
  return { content: out, changed: out !== content };
}

// Estimaci�n de desbordamiento de una sustituci�n dentro de un run.
// `run.startAbs` es la posici�n X del run en el espacio del texto; para documentos
// t�picos coincide con la coordenada X real de la p�gina, as� que compararlo con el
// ancho de p�gina es una heur�stica v�lida para avisar al usuario en la Beta.
function computeRunOverflow(
  run: Pick<TextRun, 'startAbs' | 'endOff'>,
  newAdv: number,
  lineRightMax: number,
  pageWidth: number,
  rightMargin: number,
): OverflowInfo | null {
  const delta = newAdv - run.endOff;
  if (delta <= 0.5) return null; // igual o m�s corto: no hay riesgo
  const estimatedNewEnd = run.startAbs + newAdv;
  if (estimatedNewEnd > pageWidth - rightMargin) {
    return { kind: 'page', estimatedNewEnd, pageWidth, lineRightMax, margin: rightMargin };
  }
  if (estimatedNewEnd > lineRightMax + 2) {
    return { kind: 'line', estimatedNewEnd, pageWidth, lineRightMax, margin: rightMargin };
  }
  return null;
}

/* -------- Form XObject placement editing (conservative, position based) -------- */
type FormMatrix = [number, number, number, number, number, number];
type FormPoint = { x: number; y: number };
type FormClip = { matrix: FormMatrix; box: [number, number, number, number] };
const FORM_IDENTITY: FormMatrix = [1, 0, 0, 1, 0, 0];
const formName = (n: string) => PDFName.of(n);
function formMultiply(a: FormMatrix, b: FormMatrix): FormMatrix {
  return [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1],
    a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3],
    a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
}
function formPoint(m: FormMatrix, x: number, y: number): FormPoint {
  return {x:m[0]*x+m[2]*y+m[4], y:m[1]*x+m[3]*y+m[5]};
}
function formInversePoint(m: FormMatrix, p: FormPoint): FormPoint | null {
  const det=m[0]*m[3]-m[1]*m[2];
  if (!Number.isFinite(det) || Math.abs(det)<1e-10) return null;
  const x=p.x-m[4], y=p.y-m[5];
  return {x:(m[3]*x-m[2]*y)/det,y:(-m[1]*x+m[0]*y)/det};
}
function formInside(p: FormPoint, clips: FormClip[], tolerance=0): boolean {
  return clips.every(({matrix,box}) => {
    const local=formInversePoint(matrix,p);
    return !!local && local.x>=Math.min(box[0],box[2])-tolerance &&
      local.x<=Math.max(box[0],box[2])+tolerance && local.y>=Math.min(box[1],box[3])-tolerance &&
      local.y<=Math.max(box[1],box[3])+tolerance;
  });
}
function formNumbers(ctx:any, value:any, length:number): number[] | null {
  const arr=value ? ctx.lookup(value) : null;
  if (!(arr instanceof PDFArray) || arr.size()!==length) return null;
  const numbers=arr.asArray().map((v:any)=>ctx.lookup(v)?.asNumber?.());
  return numbers.every((v:any)=>typeof v==='number' && Number.isFinite(v)) ? numbers : null;
}
interface FormScope {
  content: string; resources: any; stream?: PDFRawStream;
  parent?: FormScope; call?: Tok;
}
interface FormMatch {
  scope: FormScope; run: TextRun; enc: FontEncoder; index: number;
  matrix: FormMatrix; clips: FormClip[];
}
interface FormSearch { matches: FormMatch[]; complete: boolean; }
interface FormTextProbe {
  index:number; str:string; transform:number[]; width:number; height:number;
  hidden:number; visible:number; uncertain:boolean;
}
function probeSameOrigin(a:FormTextProbe,b:FormTextProbe):boolean{
  return Math.abs(a.transform[4]-b.transform[4])<=0.75 &&
    Math.abs(a.transform[5]-b.transform[5])<=0.75 &&
    a.transform.slice(0,4).every((v,i)=>Math.abs(v-b.transform[i])<=Math.max(0.5,Math.abs(v)*0.035));
}
function inspectFormProbe(probe:FormTextProbe,run:TextRun,enc:FontEncoder,matrix:FormMatrix,clips:FormClip[]){
  const w=enc.width(run.text,run.size);
  const t=[matrix[0]*run.size,matrix[1]*run.size,matrix[2]*run.size,matrix[3]*run.size,matrix[4],matrix[5]];
  const transformedWidth=w*Math.hypot(matrix[0],matrix[1]);
  if(!t.every((v,i)=>Math.abs(v-probe.transform[i])<= (i>=4?0.75:Math.max(0.5,Math.abs(v)*0.035))))return;
  if(!Number.isFinite(w)||w<=0||Math.abs(transformedWidth-probe.width)>Math.max(1.5,probe.width*0.06)){probe.uncertain=true;return;}
  // Use an intentionally generous glyph envelope. Suppress only text whose
  // entire envelope is outside a proven rectangular clipping region.
  const pad=run.size*0.25;
  const corners=[formPoint(matrix,-pad,-run.size*0.65),formPoint(matrix,w+pad,-run.size*0.65),
    formPoint(matrix,-pad,run.size*1.35),formPoint(matrix,w+pad,run.size*1.35)];
  for(const clip of clips){
    const local=corners.map(p=>formInversePoint(clip.matrix,p));
    if(local.some(p=>!p)){probe.uncertain=true;return;}
    const points=local as FormPoint[];
    const [x0,y0,x1,y1]=clip.box;
    if(points.every(p=>p.x<Math.min(x0,x1))||points.every(p=>p.x>Math.max(x0,x1))||
       points.every(p=>p.y<Math.min(y0,y1))||points.every(p=>p.y>Math.max(y0,y1))){probe.hidden++;return;}
  }
  if(formInside(formPoint(matrix,w/2,run.size*0.35),clips))probe.visible++;
  else probe.uncertain=true;
}

// Inspect actual Do invocations, not just resource dictionary entries. The
// point is in PDF user space, independent of viewer zoom/scroll and page rotation.
// Reject unsupported clipping and ambiguous overlapping matches rather than
// editing a shared object or guessing an occurrence.
async function findFormMatches(doc:PDFDocument, page:any, edit:PdfEdit,
  scratch:PDFDocument, scratchFonts:Map<string,any>, log:(s:string)=>void, probes?:Map<string,FormTextProbe[]>):Promise<FormSearch> {
  const result:FormSearch={matches:[],complete:true};
  if (!probes && (!edit.position || !Number.isFinite(edit.position.x) || !Number.isFinite(edit.position.y))) return result;
  const point=edit.position??{x:0,y:0}, ctx=doc.context;
  const uncertain=(text:string)=>{if(probes)for(const probe of probes.get(text)??[])probe.uncertain=true;};
  const root:FormScope={content:pageContent(page),resources:page.node.Resources()};
  let visited=0;
  const encCache=new Map<any,Record<string,FontEncoder>>();
  const crop=page.getCropBox();
  const rootClip:FormClip={matrix:FORM_IDENTITY,box:[crop.x,crop.y,crop.x+crop.width,crop.y+crop.height]};
  async function visit(scope:FormScope, initial:FormMatrix, initialClips:FormClip[], ancestors:Set<PDFRawStream>, depth:number) {
    if (++visited>256 || depth>12 || scope.content.length>8_000_000) {result.complete=false;return;}
    // The existing tokenizer does not parse inline image binary data safely.
    if (/\bBI\s/.test(scope.content)) {result.complete=false;return;}
    const tokens=tokenizeContent(scope.content);
    let encoders=encCache.get(scope.resources);
    if (!encoders) {encoders=await buildResourceEncoders(ctx,scope.resources,scratch,scratchFonts,log);encCache.set(scope.resources,encoders);}
    const runsByStart=new Map<number,TextRun>();
    // Only one simple show, or a single string + compensation TJ generated
    // by this engine. Other types of text in a form remain unsupported.
    if (depth>0 || probes) for (const run of buildRuns(scope.content,encoders)) {
      if(probes && !probes.has(run.text)){
        // PDF.js can split a show into multiple items. Do not infer the
        // visibility of an item using an unsupported partial match.
        for(const text of probes.keys())if(run.text.includes(text))uncertain(text);
        continue;
      }
      if(!probes&&!run.text.includes(edit.find))continue;
      if (!run.simpleSpacing || !run.font) {uncertain(run.text);continue;}
      const show=tokenizeContent(scope.content.slice(run.revStart,run.revEnd));
      if (show.length!==2){uncertain(run.text);continue;}
      if (show[1].value==='Tj' && show[0].bytes ||
          show[1].value==='TJ' && show[0].items?.length===2 &&
          show[0].items[0].bytes && show[0].items[1].t==='num') {
        // Direct-page text is not part of this filter: keep ambiguous items.
        if(depth===0){uncertain(run.text);continue;}
        runsByStart.set(run.revStart,run);
      }else uncertain(run.text);
    }
    let ctm=initial, clips=initialClips, known=true;
    let inText=false, tm=FORM_IDENTITY, line=FORM_IDENTITY, textPositionKnown=false, leading=0, rise=0, renderMode=0;
    let rectangle:FormClip|null=null, pathParts=0;
    const stack:{ctm:FormMatrix;clips:FormClip[];known:boolean;leading:number;rise:number;renderMode:number}[]=[];
    const nums=(i:number,n:number):number[]|null=>{
      const a=tokens.slice(i-n,i);
      return a.length===n && a.every(t=>t.t==='num' && Number.isFinite(t.v)) ? a.map(t=>t.v!) : null;
    };
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i];if(token.t!=='op')continue;
      const op=token.value;
      if(op==='q'){stack.push({ctm,clips,known,leading,rise,renderMode});continue;}
      if(op==='Q'){const prev=stack.pop();if(!prev){result.complete=false;return;}({ctm,clips,known,leading,rise,renderMode}=prev);continue;}
      if(op==='cm'){const a=nums(i,6);if(a)ctm=formMultiply(ctm,a as FormMatrix);else known=false;continue;}
      if(op==='re'){const a=nums(i,4);pathParts++;rectangle=a?{matrix:ctm,box:[a[0],a[1],a[0]+a[2],a[1]+a[3]]}:null;continue;}
      if(op==='m'||op==='l'||op==='c'||op==='v'||op==='y'||op==='h'){pathParts++;continue;}
      if(op==='W'||op==='W*'){
        if(pathParts===1 && rectangle)clips=[...clips,rectangle];else known=false;
        continue;
      }
      if(op && /^(n|S|s|f|F|f\*|B|B\*|b|b\*)$/.test(op)){pathParts=0;rectangle=null;continue;}
      if(op==='Do'){
        const call=tokens[i-1];if(call?.t!=='name')continue;
        if(!probes&&!formInside(point,clips))continue;
        const xobjects=scope.resources?.get(formName('XObject'));
        const dict=xobjects?ctx.lookup(xobjects):null;
        if (!(dict instanceof PDFDict)) { if (xobjects) result.complete=false; continue; }
        const ref=dict.get(formName(call.value!));
        const stream=ref?ctx.lookup(ref):null;
        if(!(stream instanceof PDFRawStream)||nameOf(stream.dict.get(formName('Subtype')))!=='Form')continue;
        if(!known||ancestors.has(stream)){result.complete=false;continue;}
        const bbox=formNumbers(ctx,stream.dict.get(formName('BBox')),4);
        const matrixRef=stream.dict.get(formName('Matrix'));
        const matrix=matrixRef?formNumbers(ctx,matrixRef,6):FORM_IDENTITY;
        if(!bbox||!matrix){result.complete=false;continue;}
        const transform=formMultiply(ctm,matrix as FormMatrix);
        const childClips=[...clips,{matrix:transform,box:bbox as FormClip['box']}];
        if(!probes&&!formInside(point,childClips))continue;
        const res=stream.dict.get(formName('Resources'));
        try{
          await visit({content:latin1Decode(streamBytes(stream)),resources:res?ctx.lookup(res):scope.resources,stream,parent:scope,call},
            transform,childClips,new Set([...ancestors,stream]),depth+1);
        }catch{result.complete=false;}
        continue;
      }
      if(op==='BT'){inText=true;tm=line=FORM_IDENTITY;textPositionKnown=true;continue;}
      if(op==='ET'){inText=false;continue;}
      if(!inText)continue;
      if(op==='Tm'){const a=nums(i,6);textPositionKnown=!!a;if(a)tm=line=a as FormMatrix;continue;}
      if(op==='TL'){leading=nums(i,1)?.[0]??0;continue;}
      if(op==='Ts'){rise=nums(i,1)?.[0]??0;continue;}
      if(op==='Tr'){renderMode=nums(i,1)?.[0]??0;continue;}
      if(op==='Td'||op==='TD'||op==='T*'){
        const a=op==='T*'?[0,-leading]:nums(i,2);
        if(a){if(op==='TD')leading=-a[1];tm=line=formMultiply(line,[1,0,0,1,a[0],a[1]]);textPositionKnown=true;}
        else textPositionKnown=false;
        continue;
      }
      if(op==='Tj'||op==='TJ'){
        const run=runsByStart.get(tokens[i-1]?.start);
        if(run && known && textPositionKnown && rise===0 && (renderMode===0||renderMode===1||renderMode===2) && (probes||formInside(point,clips))){
          const enc=encoders[run.font!], matrix=formMultiply(ctm,tm);
          if(probes){
            if(enc&&run.size>0)for(const probe of probes.get(run.text)??[])inspectFormProbe(probe,run,enc,matrix,clips);
            else uncertain(run.text);
          }else{
            const local=formInversePoint(matrix,point);
            if(enc && local && local.y>=-run.size*0.45 && local.y<=run.size*1.15 && run.size>0){
              for(const index of indexAll(run.text,edit.find)){
                const x=enc.width(run.text.slice(0,index),run.size), w=enc.width(edit.find,run.size);
                if(local.x>=x-run.size*0.12 && local.x<=x+w+run.size*0.12)result.matches.push({scope,run,enc,index,matrix,clips});
              }
            }
          }
        }else if(run)uncertain(run.text);
        // Do not infer the cursor after arbitrary text-show operators. A
        // subsequent explicit positioning operator can establish it again.
        textPositionKnown=false;
      }
    }
  }
  await visit(root,FORM_IDENTITY,[rootClip],new Set(),0);
  return result;
}

// PDF.js may extract text from *outside* a Form's BBox. When a reused
// form is edited, such hidden text can sit exactly on top of the new text in
// the transparent selection layer. Filter only overlaps that we can prove
// are wholly clipped; do not alter the PDF, its render, or its other pages.
export async function filterClippedFormTextItems<T>(srcBytes:Uint8Array,pageIndex:number,items:readonly T[]):Promise<T[]>{
  if(items.length>3000)return [...items];
  const all:FormTextProbe[]=[];
  items.forEach((value,index)=>{
    const item=value as unknown as Partial<FormTextProbe>;
    if(typeof item.str==='string'&&item.str.trim()&&Array.isArray(item.transform)&&item.transform.length===6&&
      item.transform.every(Number.isFinite)&&typeof item.width==='number'&&item.width>0&&typeof item.height==='number'){
      all.push({index,str:item.str,transform:item.transform,width:item.width,height:item.height,hidden:0,visible:0,uncertain:false});
    }
  });
  const overlaps=new Set<FormTextProbe>();
  const ordered=[...all].sort((a,b)=>a.transform[4]-b.transform[4]);
  for(let i=0;i<ordered.length;i++){
    for(let j=i+1;j<ordered.length&&ordered[j].transform[4]-ordered[i].transform[4]<=0.75;j++){
      if(probeSameOrigin(ordered[i],ordered[j])){overlaps.add(ordered[i]);overlaps.add(ordered[j]);}
    }
  }
  if(!overlaps.size||overlaps.size>250)return [...items];
  const probes=new Map<string,FormTextProbe[]>();
  for(const probe of overlaps){const group=probes.get(probe.str)??[];group.push(probe);probes.set(probe.str,group);}
  try{
    const doc=await PDFDocument.load(srcBytes,{ignoreEncryption:true,updateMetadata:false});
    doc.registerFontkit(fontkit);
    const page=doc.getPages()[pageIndex];
    if(!page?.node.Resources()?.get(formName('XObject')))return [...items];
    const search=await findFormMatches(doc,page,{find:'',replace:''},await PDFDocument.create(),new Map(),()=>{},probes);
    if(!search.complete)return [...items];
    const hidden=new Set<number>();
    for(const group of probes.values()){
      const kept:FormTextProbe[]=[];
      for(const probe of group.sort((a,b)=>a.index-b.index)){
        if(probe.uncertain||!probe.hidden)continue;
        if(!probe.visible){hidden.add(probe.index);continue;}
        // One visible and one or more clipped identical copies at the same
        // position: keep one identical selection item, not two.
        if(probe.visible===1){
          if(kept.some(other=>probeSameOrigin(other,probe)&&other.visible===1))hidden.add(probe.index);
          else kept.push(probe);
        }
      }
    }
    return items.filter((_,index)=>!hidden.has(index));
  }catch{return [...items];}
}

function formCloneStream(ctx:any, original:PDFRawStream, content:string, resources:any):PDFRawStream{
  const dict=original.dict.clone(ctx);
  for(const key of ['Length','Filter','DecodeParms','DL'])dict.delete(formName(key));
  const compressed=ctx.flateStream(latin1Encode(content));
  dict.set(formName('Filter'),formName('FlateDecode'));
  dict.set(formName('Resources'),resources);
  return PDFRawStream.of(dict,compressed.getContents());
}

// Copy-on-write for the complete invocation path. A new resource name is
// inserted only at the selected Do token, so even repeated uses of one name
// in the same parent and references on other pages stay unchanged.
function commitFormMatch(doc:PDFDocument,page:any,match:FormMatch,edit:PdfEdit):{fontFallback:boolean} {
  const ctx=doc.context,{run,enc,index,matrix,clips}=match;
  let scope=match.scope;
  let resources=scope.resources.clone(ctx);
  const newText=run.text.slice(0,index)+edit.replace+run.text.slice(index+edit.find.length);
  let replacement:string, newAdvance:number, fontFallback=false;
  try{
    const bytes=enc.encode(newText);
    newAdvance=enc.width(newText,run.size);
    replacement=`[ <${bytesToHex(bytes)}> ${fmtNum((newAdvance-run.endOff)*1000/run.size)} ] TJ`;
  }catch(err){
    // Full-run substitution only, avoiding changes to neighbouring text
    // when the original font has no replacement glyph.
    const msg=String((err as Error)?.message||err);
    if(index!==0||edit.find!==run.text||!msg.includes('glifo no disponible'))throw err;
    const family=compatibleStandardFont(enc.base) ?? (/playfair/i.test(enc.base)
      ? (/italic|oblique/i.test(enc.base)?StandardFonts.TimesRomanItalic:StandardFonts.TimesRoman):null);
    if(!family)throw err;
    const font=doc.embedStandardFont(family),encoded=font.encodeText(edit.replace).toString();
    newAdvance=font.widthOfTextAtSize(edit.replace,run.size);
    const old=resources.get(formName('Font'));
    const fonts=old?ctx.lookup(old,PDFDict).clone(ctx):ctx.obj({});
    const key=fonts.uniqueKey('PdfStudioReplacement'); fonts.set(key,font.ref);
    resources.set(formName('Font'),fonts);
    replacement=`${key} ${run.size} Tf ${encoded} Tj /${run.font} ${run.size} Tf [ ${fmtNum((newAdvance-run.endOff)*1000/run.size)} ] TJ`;
    fontFallback=true;
  }
  // Reject clipping instead of claiming success with invisible/truncated
  // characters. Existing text location and all other graphics are preserved.
  if(newAdvance>run.endOff+0.5 && ![formPoint(matrix,newAdvance,0),formPoint(matrix,newAdvance,run.size*0.7)].every(p=>formInside(p,clips,0.2)))
    throw new Error('El nuevo texto supera el área visible del bloque; usa un texto más corto');
  let content=scope.content.slice(0,run.revStart)+replacement+scope.content.slice(run.revEnd);
  while(scope.stream && scope.parent && scope.call){
    const ref=ctx.register(formCloneStream(ctx,scope.stream,content,resources));
    const call=scope.call;
    scope=scope.parent;
    resources=scope.resources.clone(ctx);
    const old=resources.get(formName('XObject'));
    const xobjects=old?ctx.lookup(old,PDFDict).clone(ctx):ctx.obj({});
    const key=xobjects.uniqueKey('PdfStudioForm');
    xobjects.set(key,ref);resources.set(formName('XObject'),xobjects);
    content=scope.content.slice(0,call.start)+key.toString()+scope.content.slice(call.end);
  }
  page.node.set(formName('Resources'),resources);
  writePageContent(page,content);
  return {fontFallback};
}

/* -------- Export compatibility: incremental PDFs and reused object numbers -------- */
// pdf-lib parses earlier revisions of incrementally saved PDFs as well as
// the current revision. Its classic xref writer expects one indirect object
// per object number. Two generations of one number corrupt the xref offsets
// for all subsequent objects, even though a tolerant reader may recover.
function removeObsoleteGenerations(doc: PDFDocument): void {
  const ctx=doc.context;
  const byNumber=new Map<number, PDFRef[]>();
  for (const [ref] of ctx.enumerateIndirectObjects()) {
    const group=byNumber.get(ref.objectNumber)??[];
    group.push(ref);byNumber.set(ref.objectNumber,group);
  }
  const duplicates=[...byNumber.values()].filter(group=>group.length>1);
  if (!duplicates.length) return;

  // Determine which generations are actually live in the current revision,
  // starting from every current trailer entry (catalog, metadata, etc.).
  // Do not guess from the numerically largest generation; the current trailer
  // and reachable graph are the authority. Never delete a referenced object.
  const seen=new Set<PDFObject>(), reachable=new Set<string>();
  const pending: unknown[]=Object.values(ctx.trailerInfo);
  while (pending.length) {
    const item=pending.pop();
    if (!(item instanceof PDFObject) || seen.has(item)) continue;
    seen.add(item);
    if (item instanceof PDFRef) {
      reachable.add(item.tag);
      const target=ctx.lookup(item);
      if (target) pending.push(target);
    } else if (item instanceof PDFStream) {
      pending.push(item.dict);
    } else if (item instanceof PDFDict) {
      for (const [,value] of item.entries()) pending.push(value);
    } else if (item instanceof PDFArray) {
      for (const value of item.asArray()) pending.push(value);
    }
  }
  for(const group of duplicates){
    const live=group.filter(ref=>reachable.has(ref.tag));
    if(live.length>1) throw new Error('No se puede guardar el PDF: varias generaciones activas del mismo objeto');
    const keep=live[0]??group.reduce((a,b)=>a.generationNumber>b.generationNumber?a:b);
    for(const ref of group) if(ref!==keep) ctx.delete(ref);
  }
}

// We deliberately serialize with a classic xref table. Check every active
// entry against the exact object header, including the root generation;
// parsing alone is insufficient because PDF libraries silently repair xrefs.
function hasValidExportXref(bytes: Uint8Array): boolean {
  const tail=latin1Decode(bytes.subarray(Math.max(0,bytes.length-2048)));
  const match=tail.match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if(!match)return false;
  const offset=Number(match[1]);
  if(!Number.isSafeInteger(offset)||offset<=0||offset>=bytes.length)return false;
  const xref=latin1Decode(bytes.subarray(offset));
  if(!xref.startsWith('xref\n')&&!xref.startsWith('xref\r\n'))return false;
  const trailerIndex=xref.indexOf('trailer');
  if(trailerIndex<0)return false;
  const lines=xref.slice(0,trailerIndex).trimEnd().split(/\r?\n/);
  const entries=new Map<number,number>();
  const seenNumbers=new Set<number>();
  for(let i=1;i<lines.length;){
    const section=lines[i++].trim().match(/^(\d+)\s+(\d+)$/);
    if(!section)return false;
    const start=Number(section[1]),count=Number(section[2]);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(count)||count<=0||count>lines.length-i)return false;
    for(let n=0;n<count;n++){
      const objectNumber=start+n;
      if(seenNumbers.has(objectNumber))return false;
      seenNumbers.add(objectNumber);
      const entry=lines[i++].trim().match(/^(\d{10})\s+(\d{5})\s+([nf])$/);
      if(!entry)return false;
      if(entry[3]==='f')continue;
      const pos=Number(entry[1]),gen=Number(entry[2]);
      if(pos<=0||pos>=offset||objectNumber===0)return false;
      const header=latin1Decode(bytes.subarray(pos,Math.min(pos+80,offset)));
      const actual=header.match(/^(\d+)\s+(\d+)\s+obj(?:\s|$)/);
      if(!actual||Number(actual[1])!==objectNumber||Number(actual[2])!==gen)return false;
      entries.set(objectNumber,gen);
    }
  }
  const trailer=xref.slice(trailerIndex);
  const root=trailer.match(/\/Root\s+(\d+)\s+(\d+)\s+R\b/);
  const size=trailer.match(/\/Size\s+(\d+)\b/);
  if(!root||!size||Number(root[2])!==0||entries.get(Number(root[1]))!==0)return false;
  const declared=Number(size[1]);
  return Number.isSafeInteger(declared)&&declared>0&&[...seenNumbers].every(num=>num<declared);
}

// Acrobat may reject a fully rewritten classic-xref PDF whose catalog still
// has a nonzero generation inherited from an incremental revision. A fresh
// export can safely rebase that catalog to generation zero, provided every
// indirect reference to the old catalog is also updated.
function normalizeExportCatalog(doc: PDFDocument): void {
  const ctx=doc.context;
  const old=ctx.trailerInfo.Root;
  if (!(old instanceof PDFRef)) throw new Error('El catálogo raíz del PDF no es una referencia válida');
  if (old.generationNumber===0) return;
  const catalog=ctx.lookup(old);
  if (!(catalog instanceof PDFDict)) throw new Error('No se encuentra el catálogo raíz del PDF');
  const current=PDFRef.of(old.objectNumber,0);
  // removeObsoleteGenerations has already removed any superseded generation.
  if (ctx.lookup(current)) throw new Error('No se pudo normalizar el catálogo raíz sin sobrescribir otro objeto');
  const seen=new Set<PDFObject>();
  const pending: PDFObject[]=[];
  const rewrite=(object:PDFObject):PDFObject =>
    object instanceof PDFRef && object.tag===old.tag ? current : object;
  for(const [ref,object] of ctx.enumerateIndirectObjects()){
    const updated=rewrite(object);
    if(updated!==object) ctx.assign(ref,updated);
    else pending.push(object);
  }
  for(const key of ['Root','Info','Encrypt','ID'] as const){
    const value=ctx.trailerInfo[key];
    if(value){
      const updated=rewrite(value);
      ctx.trailerInfo[key]=updated;
      if(updated===value)pending.push(value);
    }
  }
  while(pending.length){
    const object=pending.pop()!;
    if(seen.has(object))continue;
    seen.add(object);
    if(object instanceof PDFStream)pending.push(object.dict);
    else if(object instanceof PDFDict){
      for(const [name,value] of object.entries()){
        const updated=rewrite(value);
        if(updated!==value)object.set(name,updated);
        else if(!(value instanceof PDFRef))pending.push(value);
      }
    }else if(object instanceof PDFArray){
      for(let i=0;i<object.size();i++){
        const value=object.get(i),updated=rewrite(value);
        if(updated!==value)object.set(i,updated);
        else if(!(value instanceof PDFRef))pending.push(value);
      }
    }
  }
  ctx.assign(current,catalog);
  ctx.delete(old);
  ctx.trailerInfo.Root=current;
}

async function saveEditedPdf(doc: PDFDocument): Promise<Uint8Array> {
  removeObsoleteGenerations(doc);
  normalizeExportCatalog(doc);
  const bytes=await doc.save({useObjectStreams:false,addDefaultPage:false});
  if(!hasValidExportXref(bytes))throw new Error('No se pudo verificar la tabla de referencias del PDF editado');
  return bytes;
}

/* ---------------- API ---------------- */
export async function editPdf(
  srcBytes: Uint8Array,
  edits: PdfEdit[],
  log: (s: string) => void = () => {},
): Promise<{ bytes: Uint8Array; applied: EditResult[] }> {
  const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  doc.registerFontkit(fontkit);
  const scratch = await PDFDocument.create();
  const scratchFonts = new Map<string, any>();
  const pages = doc.getPages();
  const encodersByPage = new Map<number, Record<string, FontEncoder>>();
  const applied: EditResult[] = [];

  for (const edit of edits) {
    const entry: EditResult = {
      page: edit.page ?? 0,
      find: edit.find,
      replace: edit.replace,
      count: 0,
      found: 0,
      error: null,
      warning: null,
      overflow: null,
    };
    applied.push(entry);
    try {
      const pageIdx = edit.page ?? 0;
      const page = pages[pageIdx];
      if (!page) throw new Error(`página ${pageIdx} inexistente`);
      if (!encodersByPage.has(pageIdx)) {
        log(`- página ${pageIdx + 1}: analizando fuentes del recurso…`);
        encodersByPage.set(pageIdx, await buildPageEncoders(doc, page, scratch, scratchFonts, log));
      }
      if (!edit.find) throw new Error('texto original vacío');
      const encoders = encodersByPage.get(pageIdx) ?? {};
      const occState: OccState = { target: edit.occ ?? 0, seen: 0, found: 0, rewrote: false, error: null, warning: null, overflow: null };
      const pageWidth = page.getSize().width;
      const content = pageContent(page);
      // Search the Form invocations before a direct rewrite can register
      // a replacement font in the page resources.
      const formSearch=edit.position && page.node.Resources()?.get(formName('XObject'))
        ? await findFormMatches(doc,page,edit,scratch,scratchFonts,log) : null;
      const originalResourceEntry=page.node.get(formName('Resources'));
      const res = await applyEditOnce(content, edit, encoders, occState, log, pageWidth, DEFAULT_RIGHT_MARGIN, doc, page);
      // A matched direct-page word and a matched Form placement are
      // ambiguous: never choose one merely because it was searched first.
      if(formSearch?.matches.length && occState.found){
        if(originalResourceEntry) page.node.set(formName('Resources'),originalResourceEntry);
        else page.node.delete(formName('Resources'));
        encodersByPage.delete(pageIdx);
        entry.error='no se pudo identificar de forma inequívoca el bloque seleccionado';
        continue;
      }
      if (edit.color !== undefined && !occState.found && !occState.error) {
        entry.error = 'color original no compatible';
        continue;
      }
      if (!occState.found && !occState.error && formSearch) {
        if(formSearch.complete && formSearch.matches.length===1){
          const changed=commitFormMatch(doc,page,formSearch.matches[0],edit);
          entry.count=1;entry.found=1;entry.positionMatched=true;entry.fontFallback=changed.fontFallback;
          encodersByPage.delete(pageIdx);
          continue;
        }
        if(formSearch.matches.length>1 || !formSearch.complete){
          entry.error='no se pudo identificar de forma inequívoca el bloque seleccionado';
          continue;
        }
      }
      if (res.changed && !occState.error) {
        writePageContent(page, res.content);
        encodersByPage.delete(pageIdx);
      }
      entry.fontFallback = occState.fontFallback;
      entry.found = occState.found;
      entry.warning = occState.warning;
      entry.overflow = occState.overflow;
      if (occState.error) {
        entry.error = occState.error;
      } else if (occState.rewrote) {
        entry.count = 1;
      } else {
        entry.error = occState.found
          ? 'no se pudo sustituir la aparición solicitada en esta página'
          : 'no se encontró el texto con la codificación esperada';
      }
    } catch (err) {
      entry.error = String((err && (err as Error).message) || err);
    }
  }

  const bytes = await saveEditedPdf(doc);
  return { bytes, applied };
}

/**
 * Comprueba si una sustitución supera el ancho disponible o podría invadir el
 * margen de la página, SIN modificar el documento. Se usa en la interfaz para
 * avisar al usuario ANTES de aplicar el cambio.
 */
export async function checkEditOverflow(
  srcBytes: Uint8Array,
  edit: PdfEdit,
  rightMargin = DEFAULT_RIGHT_MARGIN,
): Promise<OverflowInfo | null> {
  const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  doc.registerFontkit(fontkit);
  const scratch = await PDFDocument.create();
  const scratchFonts = new Map<string, any>();
  const pageIdx = edit.page ?? 0;
  const page = doc.getPages()[pageIdx];
  if (!page) return null;
  const log = () => {};
  const encoders = await buildPageEncoders(doc, page, scratch, scratchFonts, log);
  const pageWidth = page.getSize().width;
  const occState: OccState = { target: edit.occ ?? 0, seen: 0, found: 0, rewrote: false, error: null, warning: null, overflow: null };
  const content = pageContent(page);
  await applyEditOnce(content, edit, encoders, occState, log, pageWidth, rightMargin, doc, page);
  return occState.overflow;
}

/* ---------------- texto libre (añadir texto nuevo) ---------------- */
export type AddedTextFont =
  | 'helvetica'
  | 'helvetica-bold'
  | 'times-roman'
  | 'times-roman-bold'
  | 'courier'
  | 'courier-bold';

export interface AddedText {
  page: number; // 0-based
  text: string;
  x: number; // en puntos de usuario PDF, origen en esquina inferior-izquierda
  y: number; // ídem, eje vertical hacia arriba
  size: number;
  font?: AddedTextFont; // fuente estándar (por defecto Helvetica)
  color?: { r: number; g: number; b: number }; // canal RGB en 0..1
}

const ADDED_FONT_MAP: Record<AddedTextFont, StandardFonts> = {
  helvetica: StandardFonts.Helvetica,
  'helvetica-bold': StandardFonts.HelveticaBold,
  'times-roman': StandardFonts.TimesRoman,
  'times-roman-bold': StandardFonts.TimesRomanBold,
  courier: StandardFonts.Courier,
  'courier-bold': StandardFonts.CourierBold,
};

export async function addTextToPdf(
  srcBytes: Uint8Array,
  texts: AddedText[],
  log: (s: string) => void = () => {},
): Promise<{ bytes: Uint8Array; added: number }> {
  const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  doc.registerFontkit(fontkit);
  const pages = doc.getPages();
  let added = 0;
  for (const t of texts) {
    const page = pages[t.page];
    if (!page) throw new Error(`página ${t.page} inexistente`);
    const text = (t.text ?? '').trim();
    if (!text) continue;
    const fontKey: AddedTextFont = t.font ?? 'helvetica';
    const font = await doc.embedFont(ADDED_FONT_MAP[fontKey] ?? StandardFonts.Helvetica);
    const color = t.color ? rgb(t.color.r, t.color.g, t.color.b) : undefined;
    page.drawText(text, { x: t.x, y: t.y, size: t.size || 12, font, ...(color ? { color } : {}) });
    added++;
    log(`- texto añadido en página ${t.page + 1} (${fmtNum(t.x)}, ${fmtNum(t.y)})`); // sin contenido del PDF
  }
  const bytes = await saveEditedPdf(doc);
  return { bytes, added };
}

// A download must not omit pending added text. This helper is shared by
// explicit Save texts and Download. Failed or incomplete exports are rejected;
// the UI retains the pending text and must not download the previous bytes.
export async function preparePdfWithPendingText(
  srcBytes: Uint8Array, texts: AddedText[],
): Promise<{bytes:Uint8Array;added:number}> {
  const pending=texts.filter(t=>(t.text??'').trim()!=='');
  if(!pending.length)return {bytes:srcBytes,added:0};
  const result=await addTextToPdf(srcBytes,pending);
  if(result.added!==pending.length||!await verifyPdfBytes(result.bytes)) {
    throw new Error('exportación PDF no verificable');
  }
  return result;
}

export async function verifyPdfBytes(srcBytes: Uint8Array): Promise<boolean> {
  try {
    if (!hasValidExportXref(srcBytes)) return false;
    const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
    const root=doc.context.trailerInfo.Root;
    const catalog=root?doc.context.lookup(root):null;
    return catalog instanceof PDFDict && catalog.get(PDFName.of('Type'))===PDFName.of('Catalog') && !!catalog.get(PDFName.of('Pages'));
  } catch {
    return false;
  }
}





