// Run from the repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-streams.mjs
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { editPdf } from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N = PDFName.of;
const doc = await PDFDocument.create();
const page = doc.addPage([600, 800]);
const control = doc.addPage([600, 800]);
const ctx = doc.context;
const regular = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
// Synthetic CID font with an intentionally restricted ToUnicode map.
// No real documents or private data are used. The CMap contains only A, B and C.
const cmap = ctx.register(ctx.flateStream(`begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n3 beginbfchar\n<0001> <0041>\n<0002> <0042>\n<0003> <0043>\nendbfchar\nendcmap`));
const descendant = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'ArialMT', CIDSystemInfo: { Registry: 'Adobe', Ordering: 'Identity', Supplement: 0 }, DW: 500, CIDToGIDMap: 'Identity' }));
const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'ArialMT', Encoding: 'Identity-H', DescendantFonts: [descendant], ToUnicode: cmap }));
page.node.set(N('Resources'), ctx.obj({ Font: { F1: regular.ref, F2: bold.ref, CID: cid } }));
const stream = s => ctx.register(ctx.flateStream(s));
// BT and Tf are in different streams than their operands. The selected text is
// split between two streams in the standard-font case.
const a = stream('BT /F1 12 Tf 10 700 Td (Hel) Tj');
const b = stream('(lo) Tj ET\nBT /CID 12 Tf 10 650 Td');
const c = stream('<000100020003> Tj ET\nBT /F2 12 Tf 10 600 Td (Control) Tj ET');
page.node.set(N('Contents'), ctx.register(ctx.obj([a,b,c])));
control.node.set(N('Resources'), ctx.obj({Font: {F1: regular.ref}}));
control.node.set(N('Contents'), stream('BT /F1 12 Tf 10 700 Td (Other page) Tj ET'));
const original = await doc.save({useObjectStreams:false});
const textStream = async (bytes, i) => {
  const d = await PDFDocument.load(bytes);
  return Buffer.from(decodePDFRawStream(d.getPage(i).node.Contents()).decode()).toString('latin1');
};
const result = await editPdf(original,[{page:0,find:'Hello',replace:'Hi'},{page:0,find:'AB',replace:'Zß'}]);
assert.equal(result.applied[0].count,1);
assert.equal(result.applied[1].count,1);
assert.equal(result.applied[1].fontFallback,true);
const content = await textStream(result.bytes,0);
assert.match(content,/\(Hi\)/);
assert.match(content,/<5ADF> Tj/);
assert.match(content,/<0003>/);
assert.doesNotMatch(content,/<000100020003>/);
assert.match(content,/\(Control\) Tj/);
assert.equal(await textStream(original,1),await textStream(result.bytes,1));
const unsupported = await editPdf(original,[{page:0,find:'AB',replace:'中文'}]);
assert.equal(unsupported.applied[0].count,0);
assert.ok(unsupported.applied[0].error);
console.log('PASS: cross-stream search, subset fallback, original suffix, other page unchanged, unsupported glyph rejected.');

// Cross-font regression: the two fonts have disjoint CMaps and the same family.
const otherCmap = ctx.register(ctx.flateStream(`begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n3 beginbfchar\n<0011> <0044>\n<0012> <0045>\n<0013> <0046>\nendbfchar\nendcmap`));
const otherCid = ctx.register(ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:'ArialMT',Encoding:'Identity-H',DescendantFonts:[descendant],ToUnicode:otherCmap}));
const fonts = page.node.Resources().lookup(N('Font'));
fonts.set(N('Alt'), otherCid);
const fragment = stream('BT /CID 12 Tf 10 500 Td <00010002> Tj /Alt 12 Tf <001100120013> Tj /CID 12 Tf <0003> Tj ET\nBT /CID 12 Tf 10 400 Td <0001> Tj ET\nBT /Alt 12 Tf 10 380 Td <0011> Tj ET');
page.node.set(N('Contents'), ctx.register(ctx.obj([a,b,c,fragment])));
const mixed = await doc.save({useObjectStreams:false});
const combined = await editPdf(mixed,[{page:0,find:'BDE',replace:'XY'}]);
assert.equal(combined.applied[0].count,1);
assert.equal(combined.applied[0].found,1);
assert.equal(combined.applied[0].fontFallback,true);
const combinedContent = await textStream(combined.bytes,0);
assert.match(combinedContent,/<0001> Tj\s+\/PdfStudioReplacement[^\s]+ 12 Tf <5859> Tj\s+\/Alt 12 Tf\s+\[ <0013> [^\]]+\] TJ/);
assert.match(combinedContent,/\/CID 12 Tf <0003> Tj ET/);
assert.doesNotMatch(combinedContent,/<001100120013>/);
assert.equal(await textStream(mixed,1),await textStream(combined.bytes,1));
const rejected = await editPdf(mixed,[{page:0,find:'AD',replace:'XY'}]);
assert.equal(rejected.applied[0].count,0,'must not join separate BT/ET objects');
const unavailable = await editPdf(mixed,[{page:0,find:'BDE',replace:'中文'}]);
assert.equal(unavailable.applied[0].count,0,'unsupported replacement must not edit page');
console.log('PASS: cross-font selection, prefix/suffix, font restored, separate text objects not joined, unsupported replacement rejected.');
