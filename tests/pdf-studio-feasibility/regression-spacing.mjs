// Run from the repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-spacing.mjs
import assert from 'node:assert/strict';
import {PDFDocument,PDFName,StandardFonts,decodePDFRawStream} from 'pdf-lib';
import {editPdf,verifyPdfBytes} from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N=PDFName.of,doc=await PDFDocument.create(),ctx=doc.context;
const simple=await doc.embedFont(StandardFonts.Helvetica);
const cmap=ctx.register(ctx.flateStream('begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n3 beginbfchar\n<0001> <0020>\n<0002> <0042>\n<0003> <0043>\nendbfchar\nendcmap'));
const descendant=ctx.register(ctx.obj({Type:'Font',Subtype:'CIDFontType2',BaseFont:'ArialMT',CIDSystemInfo:{Registry:'Adobe',Ordering:'Identity',Supplement:0},DW:500,W:[1,[330]],CIDToGIDMap:'Identity'}));
const cid=ctx.register(ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:'ArialMT',Encoding:'Identity-H',DescendantFonts:[descendant],ToUnicode:cmap}));
const fixture='BT /F1 12 Tf 40 700 Td [ (Address 123) 335 ] TJ /CID 12 Tf [ <000100020003> 4112 ] TJ /F1 12 Tf 140 0 Td (Control) Tj ET';
const add=body=>{
 const p=doc.addPage([600,800]);
 p.node.set(N('Resources'),ctx.obj({Font:{F1:simple.ref,CID:cid}}));
 p.node.set(N('Contents'),ctx.register(ctx.flateStream(body)));
};
add(fixture);
add(fixture+'\n'+fixture); // ambiguous
add(fixture.replace('335','0')); // already separated
add(fixture.replace('/CID 12 Tf','0 -20 Td /CID 12 Tf')); // different line
const original=await doc.save({useObjectStreams:false});
const read=async(bytes,page)=>{
 const d=await PDFDocument.load(bytes);return Buffer.from(decodePDFRawStream(d.getPage(page).node.Contents()).decode()).toString('latin1');
};
const result=await editPdf(original,[{page:0,find:'123BC',replace:'123 BC'}]);
assert.equal(result.applied[0].count,1,JSON.stringify(result.applied));
assert.ok(await verifyPdfBytes(result.bytes));
const text=await read(result.bytes,0);
assert.match(text,/\[ <4164647265737320313233> 0 \] TJ \/CID 12 Tf \[ <000100020003> 4447 \] TJ/);
assert.match(text,/140 0 Td \(Control\) Tj/);
for(let page=1;page<4;page++){
 const rejected=await editPdf(original,[{page,find:'123BC',replace:'123 BC'}]);assert.equal(rejected.applied[0].count,0);
 assert.equal(await read(rejected.bytes,page),await read(original,page));
}
const combined=await editPdf(original,[{page:0,find:'123BC',replace:'123 Bí'}]);
assert.equal(combined.applied[0].count,1,JSON.stringify(combined.applied));
assert.equal(combined.applied[0].fontFallback,true);
assert.ok(await verifyPdfBytes(combined.bytes));
const combinedText=await read(combined.bytes,0);
assert.match(combinedText,/\[ <4164647265737320313233> 0 \] TJ/);
assert.match(combinedText,/<42ED> Tj/);
assert.match(combinedText,/140 0 Td \(Control\) Tj/);
// The DOM selection can include an inferred or non-breaking separator,
// or include the prefix of the same line. A second edit after exporting
// the repaired PDF must also work.
for (const find of ['123 BC','123\u00a0BC','123  BC','Address 123BC','Address 123 BC']) {
 const replace=find.startsWith('Address')?'Address 123 Bí':'123 Bí';
 const edited=await editPdf(original,[{page:0,find,replace,occ:0,position:{x:80,y:700}}]);
 assert.equal(edited.applied[0].count,1,JSON.stringify(edited.applied));
 assert.equal(edited.applied[0].fontFallback,true);
 assert.match(await read(edited.bytes,0),/<42ED> Tj/);
 assert.ok(await verifyPdfBytes(edited.bytes));
}
const reedited=await editPdf(result.bytes,[{page:0,find:'123 BC',replace:'123 Bí'}]);
assert.equal(reedited.applied[0].count,1,JSON.stringify(reedited.applied));
assert.ok(await verifyPdfBytes(reedited.bytes));
assert.match(await read(reedited.bytes,0),/<42ED> Tj/);
const alreadySeparated=await editPdf(original,[{page:2,find:'123 BC',replace:'123 Bí'}]);
assert.equal(alreadySeparated.applied[0].count,1);
assert.ok(await verifyPdfBytes(alreadySeparated.bytes));
const acrossLines=await editPdf(original,[{page:3,find:'123 BC',replace:'123 Bí'}]);
assert.equal(acrossLines.applied[0].count,0);
assert.equal(await read(acrossLines.bytes,3),await read(original,3));
const ambiguousCombined=await editPdf(original,[{page:1,find:'123BC',replace:'123 Bí'}]);
assert.equal(ambiguousCombined.applied[0].count,0);
assert.equal(await read(ambiguousCombined.bytes,1),await read(original,1));
const other=await editPdf(original,[{page:0,find:'123BC',replace:'124 BC'}]);
assert.equal(other.applied[0].count,0);
console.log('PASS: clipped and visible separators, selection whitespace variants, full-line prefix, new accents, repeated edits, and ambiguity protection.');
