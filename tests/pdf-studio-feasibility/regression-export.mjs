// Run from the repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-export.mjs
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFRef, StandardFonts } from 'pdf-lib';
import { editPdf, addTextToPdf, verifyPdfBytes } from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const N=PDFName.of;
const base=await PDFDocument.create();
const font=await base.embedFont(StandardFonts.Helvetica);
const page=base.addPage([600,800]);
page.drawText('Original',{x:40,y:700,font,size:14});
const first=Buffer.from(await base.save({useObjectStreams:false}));
const root=base.context.trailerInfo.Root;
assert.ok(root instanceof PDFRef);
const prev=Number(first.toString('latin1').match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1]);
const pages=base.catalog.get(N('Pages'));
const generation=root.generationNumber+1;
const offset=first.length+1;
const current=Buffer.from(`\n${root.objectNumber} ${generation} obj\n<< /Type /Catalog /Pages ${pages} /CurrentRevision (current) >>\nendobj\n`,'ascii');
const xrefOffset=first.length+current.length;
const revision=Buffer.from(`xref\n${root.objectNumber} 1\n${String(offset).padStart(10,'0')} ${String(generation).padStart(5,'0')} n \ntrailer\n<< /Size ${base.context.largestObjectNumber+1} /Root ${root.objectNumber} ${generation} R /Prev ${prev} >>\nstartxref\n${xrefOffset}\n%%EOF\n`,'ascii');
const incremental=Buffer.concat([first,current,revision]);
const loaded=await PDFDocument.load(incremental);
assert.equal(loaded.context.enumerateIndirectObjects().filter(([ref])=>ref.objectNumber===root.objectNumber).length,2,'fixture must contain two generations');
const result=await editPdf(incremental,[{page:0,find:'Original',replace:'Changed'}]);
assert.equal(result.applied[0].count,1,JSON.stringify(result.applied));
assert.equal(await verifyPdfBytes(result.bytes),true);
const output=await PDFDocument.load(result.bytes);
assert.equal(output.context.trailerInfo.Root.generationNumber,0); // Acrobat-compatible full export
assert.equal(output.catalog.get(N('CurrentRevision')).decodeText(),'current');
assert.equal(output.context.enumerateIndirectObjects().filter(([ref])=>ref.objectNumber===root.objectNumber).length,1);
assert.equal(output.getPageCount(),1);
const added=await addTextToPdf(incremental,[{page:0,text:'Added',x:50,y:600,size:12}]);
assert.equal(added.added,1);
assert.equal(await verifyPdfBytes(added.bytes),true);
const again=await editPdf(result.bytes,[{page:0,find:'Changed',replace:'Again'}]);
assert.equal(again.applied[0].count,1);
assert.equal(await verifyPdfBytes(again.bytes),true);
// A bad xref can still be recovered by tolerant PDF parsers. Validation
// must reject a root entry with an incorrect offset.
const broken=Buffer.from(result.bytes);
const tableOffset=Number(broken.toString('latin1').match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1]);
const lines=broken.subarray(tableOffset).toString('latin1').split('\n');
let lineOffset=tableOffset+lines[0].length+1;
let corrupted=false;
for(let i=1;i<lines.length&&!corrupted;){
 const m=lines[i].match(/^(\d+) (\d+)$/);if(!m)break;
 const start=Number(m[1]),count=Number(m[2]);
 lineOffset+=lines[i++].length+1;
 for(let n=0;n<count;n++,i++){
  if(start+n===root.objectNumber){broken.write('0000000001',lineOffset,10,'ascii');corrupted=true;break;}
  lineOffset+=lines[i].length+1;
 }
}
assert.equal(corrupted,true);
assert.equal(await verifyPdfBytes(broken),false);
// A nonzero root can also be referenced from nested dictionaries/arrays.
// The compatibility rewrite must update those references, not just the trailer.
const linked=await PDFDocument.load(result.bytes);
const zero=linked.context.trailerInfo.Root;
const nonzero=PDFRef.of(zero.objectNumber,3);
linked.context.assign(nonzero,linked.catalog);
linked.context.delete(zero);
linked.context.trailerInfo.Root=nonzero;
linked.getPage(0).node.set(N('TestCatalogReference'),linked.context.obj({Nested:[nonzero]}));
const linkedInput=await linked.save({useObjectStreams:false});
const linkedResult=await editPdf(linkedInput,[{page:0,find:'Changed',replace:'Linked'}]);
assert.equal(linkedResult.applied[0].count,1,JSON.stringify(linkedResult.applied));
assert.equal(await verifyPdfBytes(linkedResult.bytes),true);
const linkedOutput=await PDFDocument.load(linkedResult.bytes);
const linkedRoot=linkedOutput.context.trailerInfo.Root;
assert.equal(linkedRoot.generationNumber,0);
const custom=linkedOutput.getPage(0).node.get(N('TestCatalogReference'));
assert.equal(custom.get(N('Nested')).get(0).tag,linkedRoot.tag);
assert.equal(linkedOutput.context.lookup(nonzero),undefined);
console.log('PASS: incremental catalog, generation-zero export, linked references, metadata, added text, repeated edit, invalid xref rejection.');
