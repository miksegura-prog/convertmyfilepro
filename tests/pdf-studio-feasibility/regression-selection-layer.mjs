// Run from repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-selection-layer.mjs
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { editPdf, filterClippedFormTextItems, verifyPdfBytes } from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N=PDFName.of,doc=await PDFDocument.create(),ctx=doc.context;
const font=await doc.embedFont(StandardFonts.Helvetica);
const leaf=ctx.register(ctx.flateStream('BT /F1 14 Tf 1 0 0 1 20 240 Tm (Original) Tj ET BT /F1 14 Tf 1 0 0 1 20 40 Tm (Lower label) Tj ET',{
 Type:'XObject',Subtype:'Form',BBox:[0,0,300,300],Resources:ctx.obj({Font:{F1:font.ref}})
}));
const wrap=bbox=>ctx.register(ctx.flateStream('/Shared Do',{
 Type:'XObject',Subtype:'Form',BBox:bbox,Resources:ctx.obj({XObject:{Shared:leaf}})
}));
const upper=wrap([0,150,300,300]),lower=wrap([0,0,300,150]);
const pageWith=content=>{
 const p=doc.addPage([600,800]);
 p.node.set(N('Resources'),ctx.obj({XObject:{Upper:upper,Lower:lower},Font:{F1:font.ref}}));
 p.node.set(N('Contents'),ctx.register(ctx.flateStream(content)));return p;
};
pageWith('/Upper Do /Lower Do');
pageWith('/Upper Do /Upper Do'); // actually overlapping visible text must stay ambiguous
pageWith('/Upper Do /Lower Do BT /F1 14 Tf 1 0 0 1 20 240 Tm (Original) Tj ET');
const bytes=await doc.save({useObjectStreams:false});
const item=(str,y)=>({str,transform:[14,0,0,14,20,y],width:font.widthOfTextAtSize(str,14),height:14});
const first=item('Original',240),duplicate=item('Original',240),bottom=item('Lower label',40);
const originalItems=[first,bottom,duplicate,bottom];
let filtered=await filterClippedFormTextItems(bytes,0,originalItems);
assert.deepEqual(filtered.map(i=>i.str),['Original','Lower label']);
const ambiguous=await filterClippedFormTextItems(bytes,1,[first,duplicate]);
assert.equal(ambiguous.length,2);
const direct=await filterClippedFormTextItems(bytes,2,[first,duplicate]);
assert.equal(direct.length,2);
const changed=await editPdf(bytes,[{page:0,find:'Original',replace:'well6',position:{x:40,y:244}}]);
assert.equal(changed.applied[0].count,1,JSON.stringify(changed.applied));
assert.equal(await verifyPdfBytes(changed.bytes),true);
const changedItems=[item('well6',240),bottom,duplicate,bottom];
filtered=await filterClippedFormTextItems(changed.bytes,0,changedItems);
assert.deepEqual(filtered.map(i=>i.str),['well6','Lower label']);
const again=await editPdf(changed.bytes,[{page:0,find:filtered[0].str,replace:'BIEN BIEN',position:{x:40,y:244}}]);
assert.equal(again.applied[0].count,1,JSON.stringify(again.applied));
assert.equal(await verifyPdfBytes(again.bytes),true);
filtered=await filterClippedFormTextItems(again.bytes,0,[item('BIEN BIEN',240),bottom,duplicate,bottom]);
assert.deepEqual(filtered.map(i=>i.str),['BIEN BIEN','Lower label']);
console.log('PASS: clipped duplicate selection, real overlapping text preserved, repeated saved edit and uppercase replacement.');
