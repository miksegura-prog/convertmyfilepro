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
// Positioned CID text: distinct subsets, horizontal offsets, word spacing and kerning.
const positioned = stream('BT /CID 12 Tf 10 350 Td <00010002> Tj /Alt 12 Tf 0.2 Tw 12 0 Td [<0011> -10 <0012>] TJ /CID 12 Tf 0 Tw 12.12 0 Td <00030001> Tj ET');
page.node.set(N('Contents'),ctx.register(ctx.obj([a,b,c,positioned])));
const positionedPdf=await doc.save({useObjectStreams:false});
const editedPositioned=await editPdf(positionedPdf,[{page:0,find:'BDEC',replace:'XY'}]);
assert.equal(editedPositioned.applied[0].count,1);
assert.equal(editedPositioned.applied[0].fontFallback,true);
const positionedContent=(await textStream(editedPositioned.bytes,0)).split('10 350 Td')[1];
assert.match(positionedContent,/<0001>/);
assert.match(positionedContent,/<5859> Tj/);
assert.match(positionedContent,/0.2 Tw 12 0 Td/);
assert.match(positionedContent,/12.12 0 Td/);
assert.doesNotMatch(positionedContent,/<0011>|<0012>|<0003>/);
assert.match(positionedContent,/<0001> \] TJ ET/);
assert.equal(await textStream(positionedPdf,1),await textStream(editedPositioned.bytes,1));
const tooLong=await editPdf(positionedPdf,[{page:0,find:'BDEC',replace:'ABCDEFGHIJK'}]);
assert.equal(tooLong.applied[0].count,0,'must not overwrite the unselected suffix');
console.log('PASS: positioned CID replacement, spacing/kerning, unchanged suffix and other page, overlap rejected.');

// Mixed bfrange entries. The destination values inside the array must never
// be reinterpreted as source ranges; some deliberately overlap source CIDs.
const rangeCmap = ctx.register(ctx.flateStream(`begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n3 beginbfrange\n<0000> <0000> <0000>\n<0041> <0046> [<0042> <0043> <0058> <0044> <002D> <0046>]\n<0050> <0052> <0061>\nendbfrange\nendcmap`));
const rangeFont = ctx.register(ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:'ArialMT',Encoding:'Identity-H',DescendantFonts:[descendant],ToUnicode:rangeCmap}));
page.node.Resources().lookup(N('Font')).set(N('Range'),rangeFont);
const ranged = stream('BT /Range 12 Tf 10 300 Td <004100420043004400450046> Tj ET');
page.node.set(N('Contents'),ctx.register(ctx.obj([a,b,c,ranged])));
const rangePdf=await doc.save({useObjectStreams:false});
const rangeEdit=await editPdf(rangePdf,[{page:0,find:'BCXD-F',replace:'abc'}]);
assert.equal(rangeEdit.applied[0].count,1);
assert.equal(rangeEdit.applied[0].fontFallback,undefined,'scalar destination range should provide native glyphs');
const rangeContent=await textStream(rangeEdit.bytes,0);
assert.match(rangeContent,/<005000510052>/);
assert.doesNotMatch(rangeContent,/<004100420043004400450046>/);
assert.equal(await textStream(rangePdf,1),await textStream(rangeEdit.bytes,1));
const phantom=await editPdf(rangePdf,[{page:0,find:'BXYD-F',replace:'abc'}]);
assert.equal(phantom.applied[0].count,0,'must not match bogus mappings from the array');
console.log('PASS: mixed bfrange syntax, exact array mappings, native scalar mapping and no false match.');

// A missing glyph in a positioned TJ array, including a previously edited
// text run, must use a compatible font and not change another occurrence.
const kerned = stream('BT /CID 12 Tf 10 220 Td [<0001> -10 <00020003000100020003>] TJ ET');
page.node.set(N('Contents'),ctx.register(ctx.obj([kerned])));
const kernedPdf=await doc.save({useObjectStreams:false});
const second=await editPdf(kernedPdf,[{page:0,find:'AB',replace:'X',occ:1}]);
assert.equal(second.applied[0].count,1);
assert.equal(second.applied[0].found,2);
assert.equal(second.applied[0].fontFallback,true);
const secondContent=await textStream(second.bytes,0);
assert.match(secondContent,/<0001> -10 <0002> <0003>/,'first occurrence and original kerning remain');
assert.match(secondContent,/<58> Tj/);
assert.match(secondContent,/\/CID 12 Tf 0 Tw/);
assert.match(secondContent,/<0003> \] TJ ET/,'unselected suffix remains');
assert.equal(await textStream(kernedPdf,1),await textStream(second.bytes,1));
const nativeFirst=await editPdf(kernedPdf,[{page:0,find:'AB',replace:'BA',occ:0}]);
assert.equal(nativeFirst.applied[0].count,1);
const afterNative=await editPdf(nativeFirst.bytes,[{page:0,find:'BA',replace:'X'}]);
assert.equal(afterNative.applied[0].count,1);
assert.equal(afterNative.applied[0].fontFallback,true);
assert.match(await textStream(afterNative.bytes,0),/<58> Tj/);
const tooWide=await editPdf(kernedPdf,[{page:0,find:'AB',replace:'XXXXXXXX',occ:1}]);
assert.equal(tooWide.applied[0].count,0,'do not cover an unselected suffix');
console.log('PASS: missing glyph in TJ, exact repeated occurrence, kerning, repeat edit and overlap protection.');
