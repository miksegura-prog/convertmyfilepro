// Run from the repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-color.mjs
import assert from 'node:assert/strict';
import {PDFDocument,PDFName,StandardFonts,decodePDFRawStream} from 'pdf-lib';
import {editPdf,verifyPdfBytes} from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N=PDFName.of,doc=await PDFDocument.create(),ctx=doc.context;
const font=await doc.embedFont(StandardFonts.Helvetica);
const bodies=[
  'q .1 .2 .3 rg BT /F1 14 Tf 40 700 Td (Before Backline after) Tj ET Q BT /F1 14 Tf 40 650 Td (Control Backline) Tj ET',
  'BT /F1 14 Tf 40 700 Td [ (Before Back) -32 (line after) 12 ] TJ ET',
  'BT /F1 14 Tf 40 700 Td 1 Tr (Backline) Tj ET',
  '/DeviceRGB cs .2 .3 .4 sc BT /F1 14 Tf 40 700 Td (Backline) Tj ET',
  '.2 .3 .4 .5 k BT /F1 14 Tf 40 700 Td (Before Backline after) Tj ET',
];
for(const body of bodies){
  const page=doc.addPage([600,800]);
  page.node.set(N('Resources'),ctx.obj({Font:{F1:font.ref}}));
  page.node.set(N('Contents'),ctx.register(ctx.flateStream(body)));
}
const input=await doc.save({useObjectStreams:false});
const read=async(bytes,page)=>{
  const d=await PDFDocument.load(bytes);
  return Buffer.from(decodePDFRawStream(d.getPage(page).node.Contents()).decode()).toString('latin1');
};
const edit=(bytes,page=0,occ=0,color='#ff0000')=>editPdf(bytes,[{page,find:'Backline',replace:'Backline',occ,color}]);
const first=await edit(input);
assert.equal(first.applied[0].count,1,JSON.stringify(first.applied));
assert.equal(first.applied[0].found,2);
assert.ok(await verifyPdfBytes(first.bytes));
assert.match(await read(first.bytes,0),/<4265666F726520> Tj\s+1 0 0 rg\s+<4261636B6C696E65> Tj\s+\.1 \.2 \.3 rg\s+<206166746572> Tj/i);
assert.match(await read(first.bytes,0),/\(Control Backline\) Tj/);
for(let page=1;page<bodies.length;page++)assert.equal(await read(first.bytes,page),bodies[page]);
const second=await edit(first.bytes,0,0,'#00ff00');
assert.equal(second.applied[0].count,1,JSON.stringify(second.applied));
assert.match(await read(second.bytes,0),/0 1 0 rg\s+<4261636B6C696E65> Tj/i);
const textEdit=await editPdf(second.bytes,[{page:0,find:'Backline',replace:'New name',occ:0}]);
assert.equal(textEdit.applied[0].count,1,JSON.stringify(textEdit.applied));
assert.match(await read(textEdit.bytes,0),/0 1 0 rg/);
const other=await edit(input,0,1,'#00ff00');
assert.equal(other.applied[0].count,1);
assert.match(await read(other.bytes,0),/0 1 0 rg\s+<4261636B6C696E65> Tj\s+0 g/);
const tj=await edit(input,1);
assert.equal(tj.applied[0].count,1,JSON.stringify(tj.applied));
assert.match(await read(tj.bytes,1),/1 0 0 rg\s+<4261636B> Tj\s+\[ -32 \] TJ\s+<6C696E65> Tj\s+0 g\s+<206166746572> Tj\s+\[ 12 \] TJ/i);
const cmyk=await edit(input,4);
assert.equal(cmyk.applied[0].count,1);
assert.match(await read(cmyk.bytes,4),/1 0 0 rg\s+<4261636B6C696E65> Tj\s+\.2 \.3 \.4 \.5 k/i);
for(const page of [2,3]){
  const rejected=await edit(input,page);
  assert.equal(rejected.applied[0].count,0);
  assert.equal(await read(rejected.bytes,page),bodies[page]);
}
console.log('PASS: native original color, exact occurrence, RGB/gray/CMYK restoration, TJ kerning, repeat color and text edit, other pages unchanged, unsafe modes rejected.');
