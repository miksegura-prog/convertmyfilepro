// Run from the repository root with Node 22.13+ (or Node 24).
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const [major,minor]=process.versions.node.split('.').map(Number);
if(major<22||(major===22&&minor<13)){
  console.error('PDF Studio regression tests require Node 22.13 or newer. The existing build is unchanged.');
  process.exit(1);
}
const tests=[
  'regression-streams.mjs',
  'regression-spacing.mjs',
  'regression-forms.mjs',
  'regression-selection-layer.mjs',
  'regression-export.mjs',
  'regression-download.mjs',
  'regression-dejavu.mjs',
  'regression-color.mjs',
];
for(const filename of tests){
  console.log('\n[PDF Studio] '+filename);
  const result=spawnSync(process.execPath,['--experimental-strip-types',join(root,'tests','pdf-studio-feasibility',filename)],{cwd:root,stdio:'inherit'});
  if(result.error||result.status!==0){
    console.error('PDF Studio regression failed:',filename,result.error?.message??'');
    process.exit(result.status||1);
  }
}
console.log('\nPDF Studio regression suite passed ('+tests.length+' scripts).');
