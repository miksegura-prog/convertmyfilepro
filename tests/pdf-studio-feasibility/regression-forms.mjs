// Run from repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-forms.mjs
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { editPdf } from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N=PDFName.of;
const doc=await PDFDocument.create();
const ctx=doc.context, font=await doc.embedFont(StandardFonts.Helvetica);
const leaf=ctx.register(ctx.flateStream('q 0.1 0.3 0.2 rg 0 0 150 100 re f Q BT /F1 14 Tf 1 0 0 1 10 40 Tm (Original) Tj ET',{
  Type:'XObject',Subtype:'Form',BBox:[0,0,150,100],Resources:ctx.obj({Font:{F1:font.ref}})
}));
const wrapper=ctx.register(ctx.flateStream('/Shared Do',{
  Type:'XObject',Subtype:'Form',BBox:[0,0,150,100],Resources:ctx.obj({XObject:{Shared:leaf}})
}));
const addPage=content=>{
 const p=doc.addPage([600,800]);
 p.node.set(N('Resources'),ctx.obj({XObject:{Nested:wrapper},Font:{F1:font.ref}}));
 p.node.set(N('Contents'),ctx.register(ctx.flateStream(content)));return p;
};
// Same object name used twice on one page, different placement; shared
// again by a different page. Fourth page intentionally overlaps instances.
addPage('q 1 0 0 1 10 500 cm /Nested Do Q q 2 0 0 2 100 200 cm /Nested Do Q');
addPage('q 1 0 0 1 20 100 cm /Nested Do Q');
addPage('q 1 0 0 1 10 500 cm /Nested Do Q q 1 0 0 1 10 500 cm /Nested Do Q');
addPage('q 1 0 0 1 10 500 cm /Nested Do Q BT /F1 14 Tf 1 0 0 1 10 600 Tm (Original) Tj ET');
const bytes=await doc.save({useObjectStreams:false});
const change=(input,page,position,replace='Replacement',find='Original')=>editPdf(input,[{page,position,find,replace}]);
const read=async input=>{
 const d=await PDFDocument.load(input);const c=d.context;
 const streamText=v=>Buffer.from(decodePDFRawStream(c.lookup(v)).decode()).toString('latin1');
 const collect=(res,content)=>{
  const dict=c.lookup(res.get(N('XObject')));const results=[];
  for(const [,name] of content.matchAll(/\/([A-Za-z0-9-]+) Do/g)){
   const raw=c.lookup(dict.get(N(name)));const body=streamText(raw);
   const childResources=c.lookup(raw.dict.get(N('Resources')));
   if(body.includes(' Do'))results.push(...collect(childResources,body));
   else results.push(body);
  }
  return results;
 };
 return d.getPages().map(p=>collect(p.node.Resources(),streamText(p.node.get(N('Contents')))));
};
const original=await read(bytes);
const result=await change(bytes,0,{x:160,y:293});
assert.equal(result.applied[0].count,1,JSON.stringify(result.applied));assert.equal(result.applied[0].positionMatched,true);
const edited=await read(result.bytes);
assert.equal(edited[0][0],original[0][0]);
assert.match(edited[0][1],/5265706C6163656D656E74/i);
assert.deepEqual(edited.slice(1),original.slice(1));
const again=await change(result.bytes,0,{x:160,y:293},'Again','Replacement');
assert.equal(again.applied[0].count,1,JSON.stringify(again.applied));
const twice=await read(again.bytes);assert.match(twice[0][1],/416761696E/i);
assert.equal(twice[0][0],original[0][0]);
for(const [page,point,replacement] of [[0,{x:500,y:700},'No'],[2,{x:45,y:545},'No'],[0,{x:160,y:293},'A'.repeat(100)],[3,{x:45,y:545},'No']]){
 const rejected=await change(bytes,page,point,replacement);
 assert.equal(rejected.applied[0].count,0,JSON.stringify(rejected.applied));
 assert.deepEqual(await read(rejected.bytes),original);
}
const noPosition=await editPdf(bytes,[{page:0,find:'Original',replace:'No'}]);
assert.equal(noPosition.applied[0].count,0);
console.log('Form XObject regression: nested, scaled, repeated, isolated, second edit, ambiguous/wrong position, clipping and direct conflict OK');
