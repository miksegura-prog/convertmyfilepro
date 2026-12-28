// Run from the repository root with Node 22.13+:
// node --experimental-strip-types tests/pdf-studio-feasibility/regression-dejavu.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {editPdf,verifyPdfBytes,checkEditOverflow} from '../../src/lib/pdf-studio/pdfEditEngine.ts';
const input=await fs.readFile(new URL('./dejavu-simple-subsets.pdf',import.meta.url));
const fetched=[];
globalThis.fetch=async url=>{
  assert.match(String(url),/^\/fonts\/pdf-studio\/DejaVuSans(?:-Bold|-Oblique|-BoldOblique)?\.ttf$/);
  fetched.push(url);
  return new Response(await fs.readFile(new URL('../../public'+url,import.meta.url)));
};
for(let page=0;page<4;page++){
  const first=await editPdf(input,[{page,find:'Backline',replace:'Báckline',occ:0}]);
  assert.equal(first.applied[0].count,1,JSON.stringify(first.applied));
  assert.equal(first.applied[0].fontFallback,true);
  assert.ok(await verifyPdfBytes(first.bytes));
  const next=await editPdf(first.bytes,[{page,find:'Báckline',replace:'Bäckliné'}]);
  assert.equal(next.applied[0].count,1,JSON.stringify(next.applied));
  assert.ok(await verifyPdfBytes(next.bytes));
  // The other occurrence remains independently editable.
  const control=await editPdf(next.bytes,[{page,find:'Backline: control',replace:'Backline: sample'}]);
  assert.equal(control.applied[0].count,1,JSON.stringify(control.applied));
  const rejected=await editPdf(input,[{page,find:'Backline',replace:'漢字'}]);
  assert.equal(rejected.applied[0].count,0);
  assert.ok(await verifyPdfBytes(rejected.bytes));
  await checkEditOverflow(input,{page,find:'Backline',replace:'Báckline'});
}
assert.equal(fetched.length,4,'each font loaded only once');
console.log('PASS: DejaVu simple subsets, four styles, accented text, repeat edit, independent occurrence, unsupported glyph, lazy cache.');
