// Download and explicit Save texts use preparePdfWithPendingText; test the
// exported bytes themselves, not the temporary annotation overlay.
import assert from 'node:assert/strict';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {editPdf,preparePdfWithPendingText,verifyPdfBytes} from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const doc=await PDFDocument.create();
const font=await doc.embedFont(StandardFonts.Helvetica);
doc.addPage([600,800]).drawText('Original',{x:40,y:700,font,size:14});
doc.addPage([600,800]).drawText('Second page',{x:40,y:700,font,size:14});
const input=await doc.save({useObjectStreams:false});
const edited=await editPdf(input,[{page:0,find:'Original',replace:'Updated'}]);
assert.equal(edited.applied[0].count,1);
const unicode='áéíóú ñ Ñ ü ç ß €';
const pending=[
 {page:0,text:unicode,x:50,y:600,size:19,font:'helvetica-bold',color:{r:0.2,g:0.4,b:0.6}},
 {page:1,text:'Added on page two',x:60,y:500,size:11,font:'times-roman',color:{r:0.8,g:0.1,b:0.3}},
 {page:1,text:'   ',x:60,y:450,size:11},
];
const exported=await preparePdfWithPendingText(edited.bytes,pending);
assert.equal(exported.added,2);
assert.ok(await verifyPdfBytes(exported.bytes));
assert.equal((await PDFDocument.load(exported.bytes)).getPageCount(),2);
// The exported annotations are actual selectable and editable PDF content.
for(const [page,find,replace] of [[0,'Updated','Updated again'],[0,unicode,'Español'],[1,'Added on page two','Reopened']]){
 const result=await editPdf(exported.bytes,[{page,find,replace}]);
 assert.equal(result.applied[0].count,1,JSON.stringify(result.applied));
 assert.equal(result.applied[0].found,1);
 assert.ok(await verifyPdfBytes(result.bytes));
}
// A second download with no pending texts uses the same committed bytes and
// cannot duplicate the already saved annotations.
const second=await preparePdfWithPendingText(exported.bytes,[]);
assert.equal(second.added,0);
assert.deepEqual(second.bytes,exported.bytes);
assert.equal((await preparePdfWithPendingText(input,[pending[2]])).bytes,input);
// Invalid pages/unsupported characters must fail rather than report success
// with missing text; the previous input remains valid and does not change.
await assert.rejects(preparePdfWithPendingText(edited.bytes,[pending[0],{...pending[1],page:99}]));
await assert.rejects(preparePdfWithPendingText(edited.bytes,[{...pending[0],text:'漢字'}]));
assert.ok(await verifyPdfBytes(edited.bytes));
console.log('PASS: pending text exported automatically, accents, prior edit, multi-page, repeat download without duplicates, invalid input rejected.');
