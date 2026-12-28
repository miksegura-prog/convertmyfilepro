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

// A CID subset with individually positioned glyphs, like many generated PDFs.
// Recoloring splits the source TJ array into Tj + numeric-only TJ operators.
// A subsequent missing-glyph replacement must still identify the same word,
// not a different occurrence, and retain the applied color.
const cidDoc=await PDFDocument.create(), cc=cidDoc.context;
const map=cc.register(cc.flateStream('begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n5 beginbfchar\n<0001> <0053>\n<0002> <0070>\n<0003> <0061>\n<0004> <0069>\n<0005> <006E>\nendbfchar\nendcmap'));
const descendant=cc.register(cc.obj({Type:'Font',Subtype:'CIDFontType2',BaseFont:'ArialMT',CIDSystemInfo:{Registry:'Adobe',Ordering:'Identity',Supplement:0},DW:500,CIDToGIDMap:'Identity'}));
const cid=cc.register(cc.obj({Type:'Font',Subtype:'Type0',BaseFont:'ArialMT',Encoding:'Identity-H',DescendantFonts:[descendant],ToUnicode:map}));
const cp=cidDoc.addPage([600,800]);
cp.node.set(N('Resources'),cc.obj({Font:{CID:cid}}));
const word='[<0001> -10 <0002> -8 <0003> -8 <0004> -4 <0005>] TJ';
cp.node.set(N('Contents'),cc.register(cc.flateStream('BT /CID 12 Tf 40 700 Td '+word+' ET\nBT /CID 12 Tf 40 650 Td '+word+' ET')));
const raw=await cidDoc.save({useObjectStreams:false});
for(const occ of [0,1]){
  const recolored=await editPdf(raw,[{page:0,find:'Spain',replace:'Spain',occ,color:'#a58f94'}]);
  assert.equal(recolored.applied[0].count,1,JSON.stringify(recolored.applied));
  assert.equal(recolored.applied[0].found,2);
  assert.match(await read(recolored.bytes,0),/0\.647059 0\.560784 0\.580392 rg/);
  const accented=await editPdf(recolored.bytes,[{page:0,find:'Spain',replace:'España',occ}]);
  assert.equal(accented.applied[0].count,1,JSON.stringify(accented.applied));
  assert.equal(accented.applied[0].found,2);
  assert.equal(accented.applied[0].fontFallback,true);
  assert.ok(await verifyPdfBytes(accented.bytes));
  const content=await read(accented.bytes,0);
  assert.match(content,/<45737061F161> Tj/i);
  assert.match(content,/0\.647059 0\.560784 0\.580392 rg/);
  // The unselected original Spain retains its original array.
  assert.ok(content.includes(word));
  // Save/reopen, change the color again and make another accented edit.
  const again=await editPdf(accented.bytes,[{page:0,find:'España',replace:'España',color:'#0066ff'}]);
  assert.equal(again.applied[0].count,1,JSON.stringify(again.applied));
  const third=await editPdf(again.bytes,[{page:0,find:'España',replace:'Españá'}]);
  assert.equal(third.applied[0].count,1,JSON.stringify(third.applied));
  assert.ok(await verifyPdfBytes(third.bytes));
}
console.log('PASS: CID subset with numeric-only TJ after recolor, either occurrence, ñ, second color, accented repeat edit and precise RGB.');

// A one-byte font can also expose a restricted ToUnicode map even though
// the family has a compatible replacement. Exercise the common Latin glyphs
// independently, not only those present in the original PDF.
const simpleDoc=await PDFDocument.create(), sc=simpleDoc.context;
const simpleMap=sc.register(sc.flateStream('begincmap\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n5 beginbfchar\n<53> <0053>\n<70> <0070>\n<61> <0061>\n<69> <0069>\n<6E> <006E>\nendbfchar\nendcmap'));
const simpleRef=sc.register(sc.obj({Type:'Font',Subtype:'Type1',BaseFont:'Helvetica',Encoding:'WinAnsiEncoding',ToUnicode:simpleMap}));
const simplePage=simpleDoc.addPage([600,800]);
simplePage.node.set(N('Resources'),sc.obj({Font:{F1:simpleRef}}));
simplePage.node.set(N('Contents'),sc.register(sc.flateStream('BT /F1 14 Tf 40 700 Td (Spain) Tj ET')));
const simpleInput=await simpleDoc.save({useObjectStreams:false});
for(const replace of ['España','ESPAÑA','áéíóú','Français','München','Straße','€']){
  const result=await editPdf(simpleInput,[{page:0,find:'Spain',replace}]);
  assert.equal(result.applied[0].count,1,JSON.stringify(result.applied));
  assert.equal(result.applied[0].fontFallback,true);
  assert.ok(await verifyPdfBytes(result.bytes));
  const content=await read(result.bytes,0);
  assert.match(content,/\/PdfStudioReplacement[^\s]+ 14 Tf/);
}
console.log('PASS: simple restricted-font fallback for ñ Ñ, vowels, ç, ü, ß and euro.');

// A fragmented one-byte run with explicit widths needs the same treatment.
const fragmentDoc=await PDFDocument.load(simpleInput), fc=fragmentDoc.context;
const fpage=fragmentDoc.getPage(0);
const fdict=fc.lookup(fpage.node.Resources().lookup(N('Font')).get(N('F1')));
fdict.set(N('FirstChar'),fc.obj(83));
fdict.set(N('LastChar'),fc.obj(112));
fdict.set(N('Widths'),fc.obj(Array(30).fill(500)));
fpage.node.set(N('Contents'),fc.register(fc.flateStream('BT /F1 14 Tf 40 700 Td [(S) -10 (p) -8 (a) -8 (i) -4 (n)] TJ ET')));
const fragment=await fragmentDoc.save({useObjectStreams:false});
const colored=await editPdf(fragment,[{find:'Spain',replace:'Spain',color:'#a58f94'}]);
assert.equal(colored.applied[0].count,1,JSON.stringify(colored.applied));
const reworded=await editPdf(colored.bytes,[{find:'Spain',replace:'España'}]);
assert.equal(reworded.applied[0].count,1,JSON.stringify(reworded.applied));
assert.ok(await verifyPdfBytes(reworded.bytes));
assert.match(await read(reworded.bytes,0),/<45737061F161> Tj/i);
console.log('PASS: fragmented one-byte font with explicit widths, color then accented replacement.');
